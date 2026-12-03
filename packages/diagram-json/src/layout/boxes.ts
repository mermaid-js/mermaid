/**
 * From the model to what is drawn (D793): boxes of rows. A box is an object or an array; a row
 * is a key (or an index) and a value. A non-empty nested value is a summary in its row, with a
 * port. An object, and an array of scalars or of mixed items, is a box of its own (#1522, #1523).
 * An array whose items are all non-empty objects or arrays has no box: its row fans out to one
 * box per item (#1523).
 *
 * A folded box (#1527, D796) and everything under it are left out: the row that led to it keeps
 * its summary and is marked `folded` once none of its boxes is left. A box folds when a
 * `path@{ view: collapsed }` names its value (or an array that fans out to it), or when it is
 * deeper than `json.collapseDepth`. The document's box is never folded: it has no row to show the
 * marker.
 */
import { codePointEnd } from '@mermaid-js/core/parser-kit';
import type { JsonAlias, JsonModel, JsonValue } from '../model.ts';
import { ROOT_PATH } from '../parser/path.ts';

/** What a row's value is drawn as: a scalar by its type, a summary of a nested value, an empty one, or an alias. */
export type RowKind = 'string' | 'number' | 'boolean' | 'null' | 'summary' | 'empty' | 'alias';

export interface JsonRow {
  /** The path of the row's value (D793). */
  readonly path: string;
  /** Its AST id. */
  readonly ast: string;
  /** The key or the index; absent for a top-level scalar, which has no key column. */
  readonly key?: string;
  /** Whether `key` is an array index. */
  readonly index?: boolean;
  /** The value as drawn. */
  readonly text: string;
  /** Pre-split lines when the value keeps its line breaks (YAML literal block, D869). */
  readonly lines?: readonly string[];
  readonly kind: RowKind;
  /** Whether this row represents a YAML alias (`*name`). */
  readonly alias?: true;
  /** Original hex colour text when a scalar alias carries a colour swatch. */
  readonly swatchText?: string;
  /**
   * The AST ids of the boxes that draw the value, when it has any: the row has a port. One box,
   * or one per item of an array that fans out.
   */
  readonly children?: readonly string[];
  /**
   * The AST ids of the drawn boxes an alias row links to via dashed alias edges (D870).
   */
  readonly aliases?: readonly string[];
  /**
   * The value has boxes, and every one of them is folded (#1527): the row shows the collapsed
   * marker instead of a port.
   */
  readonly folded?: true;
}

export interface JsonBox {
  /** The path of the box's value. */
  readonly path: string;
  readonly ast: string;
  /** How deep the box nests; the root is 0. Its colours go by it (D795). */
  readonly depth: number;
  /** The header; the root has one only when the front matter has a `title`. */
  readonly header?: string;
  readonly rows: readonly JsonRow[];
  /**
   * A fan-out item that `path@{ view: collapsed }` folds (#1528, D834): a box that is just its
   * header and the collapsed marker, still joined by its edge. It has no rows.
   */
  readonly stub?: true;
}

const count = (n: number, one: string): string => `${n} ${n === 1 ? one : `${one}s`}`;

/** The last control character before the space, and DEL. */
const LAST_CONTROL = 0x1f;
const DEL = 0x7f;
const SURROGATE_FIRST = 0xd800;
const SURROGATE_LAST = 0xdfff;

/** Whether a line of text cannot hold `c`: a control character, or half a surrogate pair. */
const escaped = (c: number): boolean =>
  c <= LAST_CONTROL || c === DEL || (c >= SURROGATE_FIRST && c <= SURROGATE_LAST);

/**
 * A string as drawn: its text, with each character a line of text cannot hold (a tab, a line
 * break, another control character, half a surrogate pair) written as its JSON escape.
 */
function drawn(text: string): string {
  let out = '';
  let from = 0;
  let i = 0;
  while (i < text.length) {
    const end = codePointEnd(text, i);
    // A whole surrogate pair is two units; half of one is a single unit, and is escaped.
    if (end === i + 1 && escaped(text.charCodeAt(i))) {
      const c = text.charCodeAt(i);
      out += text.slice(from, i) + (c === DEL ? '\\u007f' : JSON.stringify(text[i]).slice(1, -1));
      from = end;
    }
    i = end;
  }
  return from === 0 ? text : out + text.slice(from);
}

/** Whether `value` is a non-empty object or array: a summary row with a port. */
const nested = (value: JsonValue): boolean =>
  (value.type === 'object' && value.members.length > 0) ||
  (value.type === 'array' && value.items.length > 0);

/** Whether an array fans out from its row: every item is a non-empty object or array. */
const fansOut = (value: JsonValue): boolean =>
  value.type === 'array' && value.items.length > 0 && value.items.every(nested);

/** All values in the model indexed by AST id (acyclic: aliases have no children). */
function valuesByAst(root: JsonValue): Map<string, JsonValue> {
  const out = new Map<string, JsonValue>();
  const visit = (value: JsonValue): void => {
    out.set(value.ast, value);
    if (value.type === 'object') for (const m of value.members) visit(m.value);
    else if (value.type === 'array') for (const item of value.items) visit(item);
  };
  visit(root);
  return out;
}

function aliasCell(
  value: JsonValue & { type: 'alias' },
  byAst: ReadonlyMap<string, JsonValue>
): Pick<JsonRow, 'text' | 'lines' | 'kind' | 'alias' | 'swatchText' | 'aliases'> {
  if (value.scalar) return markedCell(value.scalar, value.name);
  const target = byAst.get(value.target);
  if (!target || target.type === 'alias')
    return { text: `*${value.name}`, kind: 'alias', alias: true };
  if (!nested(target)) return markedCell(target, value.name);
  return { text: `*${value.name}`, kind: 'alias', alias: true, aliases: [target.ast] };
}

/** A scalar or empty collection drawn with its `*name` marker (D870). */
function markedCell(
  target: Exclude<JsonValue, JsonAlias>,
  name: string
): Pick<JsonRow, 'text' | 'lines' | 'kind' | 'alias' | 'swatchText'> {
  const base = cell(target);
  const marker = `(*${name})`;
  const append = (s: string): string => (s === '' ? marker : `${s} ${marker}`);
  const lines = base.lines
    ? [...base.lines.slice(0, -1), append(base.lines.at(-1) ?? '')]
    : undefined;
  const text = lines ? lines.join('\n') : append(base.text);
  const swatchText = target.type === 'string' && !target.multiline ? target.value : undefined;
  return {
    text,
    ...(lines ? { lines } : {}),
    kind: base.kind,
    alias: true,
    ...(swatchText === undefined ? {} : { swatchText }),
  };
}

/** A non-alias value as its row draws it. */
function cell(value: Exclude<JsonValue, JsonAlias>): Pick<JsonRow, 'text' | 'lines' | 'kind'> {
  switch (value.type) {
    case 'string': {
      if (value.multiline) {
        const raw = value.value.endsWith('\n') ? value.value.slice(0, -1) : value.value;
        const lines = raw.split('\n').map(drawn);
        return { text: lines.join('\n'), lines, kind: 'string' };
      }
      return { text: drawn(value.value), kind: 'string' };
    }
    case 'number':
      return { text: value.text, kind: 'number' };
    case 'boolean':
      return { text: String(value.value), kind: 'boolean' };
    case 'null':
      return { text: 'null', kind: 'null' };
    case 'object':
      return value.members.length === 0
        ? { text: '{ }', kind: 'empty' }
        : { text: `{${count(value.members.length, 'key')}}`, kind: 'summary' };
    case 'array':
      return value.items.length === 0
        ? { text: '[ ]', kind: 'empty' }
        : { text: `[${count(value.items.length, 'item')}]`, kind: 'summary' };
  }
}

/** Resolve alias target box ids against the actually drawn (non-folded) boxes (D870). */
function resolvedTargets(
  targetId: string,
  drawnIds: ReadonlySet<string>,
  byAst: ReadonlyMap<string, JsonValue>
): readonly string[] {
  if (drawnIds.has(targetId)) return [targetId];
  const target = byAst.get(targetId);
  if (target?.type === 'array' && fansOut(target)) {
    return target.items.map((item) => item.ast).filter((id) => drawnIds.has(id));
  }
  return [];
}

function resolveAliasRow(
  r: JsonRow,
  drawnIds: ReadonlySet<string>,
  byAst: ReadonlyMap<string, JsonValue>
): JsonRow {
  const targetId = r.aliases?.[0];
  if (targetId === undefined) return r;
  const kept = resolvedTargets(targetId, drawnIds, byAst);
  const { aliases: _drop, ...rest } = r;
  return kept.length > 0 ? { ...rest, aliases: kept } : rest;
}

function resolveAliases(
  boxes: readonly JsonBox[],
  byAst: ReadonlyMap<string, JsonValue>
): JsonBox[] {
  const drawnIds = new Set(boxes.map((b) => b.ast));
  return boxes.map((box) =>
    box.rows.some((r) => r.aliases !== undefined)
      ? { ...box, rows: box.rows.map((r) => resolveAliasRow(r, drawnIds, byAst)) }
      : box
  );
}

const row = (
  value: JsonValue,
  byAst: ReadonlyMap<string, JsonValue>,
  key?: string,
  index?: boolean
): JsonRow => ({
  path: value.path,
  ast: value.ast,
  ...(key === undefined ? {} : { key: index ? key : drawn(key) }),
  ...(index ? { index } : {}),
  ...(value.type === 'alias' ? aliasCell(value, byAst) : cell(value)),
});

/**
 * A box still to add. `name` is how its items are headed, `name[i]`: its key, its index in an
 * array, or `$` for the root.
 */
interface Pending {
  readonly value: JsonValue;
  readonly depth: number;
  readonly name: string;
  readonly header?: string;
  /** Under a `view: expanded` value (or one itself): `json.collapseDepth` does not fold it. */
  readonly open?: true;
  /** A folded fan-out item, drawn as a header-only stub (D834). */
  readonly stub?: true;
}

/**
 * The boxes that draw the value of a row: none for a scalar or an empty value, one per item for
 * an array that fans out, else one. `name` is the row's key or index, `header` the header of a
 * box for the value itself.
 */
function boxesOf(value: JsonValue, depth: number, name: string, header: string): Pending[] {
  if (!nested(value)) return [];
  if (value.type === 'array' && fansOut(value)) {
    return value.items.map((item, i) => ({
      value: item,
      depth,
      name: String(i),
      header: `${name}[${i}]`,
    }));
  }
  return [{ value, depth, name, header }];
}

/** What folds (#1527): the values `path@{ view: collapsed }` names, and the deepest box drawn. */
export interface JsonFolds {
  /** The AST ids of the folded values (`JsonModel.folded`). */
  readonly folded: ReadonlySet<string>;
  /** The AST ids of the values `view: expanded` keeps open, with what is below (D831). */
  readonly expanded: ReadonlySet<string>;
  /** `json.collapseDepth`: boxes deeper than it fold; unset, none fold by depth. */
  readonly depth?: number;
}

/** Whether the box `box`, from the row whose value is `value`, folds. */
const folds = (box: Pending, value: JsonValue, f: JsonFolds): boolean =>
  f.folded.has(value.ast) ||
  f.folded.has(box.value.ast) ||
  (box.depth > (f.depth ?? Infinity) && box.open !== true);

/**
 * Whether `box`, an item of the fan-out array `value`, is folded on its own: only its own
 * statement folds it, so it stays as a header-only stub (D834).
 */
const stubs = (box: Pending, value: JsonValue, f: JsonFolds): boolean =>
  box.value !== value &&
  f.folded.has(box.value.ast) &&
  !f.folded.has(value.ast) &&
  !(box.depth > (f.depth ?? Infinity) && box.open !== true);

/** `box` with `open` set when it, its row's value or the box it leads from is expanded. */
const opened = (box: Pending, value: JsonValue, from: Pending, f: JsonFolds): Pending =>
  from.open === true || f.expanded.has(value.ast) || f.expanded.has(box.value.ast)
    ? { ...box, open: true }
    : box;

/** The rows of the box `box`, and the boxes its rows lead to, in row order. */
function rows(
  box: Pending,
  f: JsonFolds,
  byAst: ReadonlyMap<string, JsonValue>
): { rows: JsonRow[]; next: Pending[] } {
  const { value, depth, name } = box;
  const next: Pending[] = [];
  const joined = (r: JsonRow, of: JsonValue, all: Pending[]): JsonRow => {
    const children = all
      .map((c) => opened(c, of, box, f))
      .map((c) => (stubs(c, of, f) ? { ...c, stub: true as const } : c))
      .filter((c) => c.stub === true || !folds(c, of, f));
    next.push(...children);
    if (children.length > 0) return { ...r, children: children.map((c) => c.value.ast) };
    return all.length > 0 ? { ...r, folded: true } : r;
  };
  if (value.type === 'object') {
    const out = value.members.map((m) => {
      const key = drawn(m.key);
      return joined(row(m.value, byAst, m.key), m.value, boxesOf(m.value, depth + 1, key, key));
    });
    return { rows: out, next };
  }
  if (value.type === 'array') {
    const out = value.items.map((item, i) =>
      joined(
        row(item, byAst, String(i), true),
        item,
        boxesOf(item, depth + 1, String(i), `${name}[${i}]`)
      )
    );
    return { rows: out, next };
  }
  return { rows: [row(value, byAst)], next };
}

/**
 * The boxes of the document in document order, the root first, each box before its children;
 * the folded ones left out. `collapseDepth` is `json.collapseDepth`.
 */
export function jsonBoxes(model: JsonModel, collapseDepth?: number): JsonBox[] {
  const { root, title } = model;
  if (!root) return [];
  const byAst = valuesByAst(root);
  const f: JsonFolds = {
    folded: new Set(model.folded),
    expanded: new Set(model.expanded),
    ...(collapseDepth === undefined ? {} : { depth: collapseDepth }),
  };
  const out: JsonBox[] = [];
  // Boxes still to add; the next one is the last.
  const todo: Pending[] = [
    {
      value: root,
      depth: 0,
      name: ROOT_PATH,
      ...(f.expanded.has(root.ast) ? { open: true as const } : {}),
      ...(title === undefined || title === '' ? {} : { header: title }),
    },
  ];
  while (todo.length > 0) {
    const box = todo.pop()!;
    const { value, depth, header } = box;
    const drawnRows = box.stub ? { rows: [], next: [] } : rows(box, f, byAst);
    out.push({
      ...(box.stub ? { stub: true as const } : {}),
      path: value.path,
      ast: value.ast,
      depth,
      ...(header === undefined ? {} : { header }),
      rows: drawnRows.rows,
    });
    // Pushed last first, so the first child is the next box.
    todo.push(...drawnRows.next.reverse());
  }
  return resolveAliases(out, byAst);
}
