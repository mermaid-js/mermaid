/**
 * From the model to what is drawn (D793): boxes of rows. A box is an object or an array; a row
 * is a key (or an index) and a value. A non-empty nested value is a summary in its row, with a
 * port. An object, and an array of scalars or of mixed items, is a box of its own (#1522, #1523).
 * An array whose items are all non-empty objects or arrays has no box: its row fans out to one
 * box per item (#1523).
 */
import { codePointEnd } from '@mermaid-js/core/parser-kit';
import type { JsonModel, JsonValue } from '../model.ts';
import { ROOT_PATH } from '../parser/path.ts';

/** What a row's value is drawn as: a scalar by its type, a summary of a nested value, or an empty one. */
export type RowKind = 'string' | 'number' | 'boolean' | 'null' | 'summary' | 'empty';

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
  readonly kind: RowKind;
  /**
   * The AST ids of the boxes that draw the value, when it has any: the row has a port. One box,
   * or one per item of an array that fans out.
   */
  readonly children?: readonly string[];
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

/** A value as its row draws it. */
function cell(value: JsonValue): Pick<JsonRow, 'text' | 'kind'> {
  switch (value.type) {
    case 'string':
      return { text: drawn(value.value), kind: 'string' };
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

const row = (value: JsonValue, key?: string, index?: boolean): JsonRow => ({
  path: value.path,
  ast: value.ast,
  ...(key === undefined ? {} : { key: index ? key : drawn(key) }),
  ...(index ? { index } : {}),
  ...cell(value),
});

/** Whether `value` is a non-empty object or array: a summary row with a port. */
const nested = (value: JsonValue): boolean =>
  (value.type === 'object' && value.members.length > 0) ||
  (value.type === 'array' && value.items.length > 0);

/** Whether an array fans out from its row: every item is a non-empty object or array. */
const fansOut = (value: JsonValue): boolean =>
  value.type === 'array' && value.items.length > 0 && value.items.every(nested);

/**
 * A box still to add. `name` is how its items are headed, `name[i]`: its key, its index in an
 * array, or `$` for the root.
 */
interface Pending {
  readonly value: JsonValue;
  readonly depth: number;
  readonly name: string;
  readonly header?: string;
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

/** The rows of the box `box`, and the boxes its rows lead to, in row order. */
function rows(box: Pending): { rows: JsonRow[]; next: Pending[] } {
  const { value, depth, name } = box;
  const next: Pending[] = [];
  const joined = (r: JsonRow, children: Pending[]): JsonRow => {
    next.push(...children);
    return children.length === 0 ? r : { ...r, children: children.map((c) => c.value.ast) };
  };
  if (value.type === 'object') {
    const out = value.members.map((m) => {
      const key = drawn(m.key);
      return joined(row(m.value, m.key), boxesOf(m.value, depth + 1, key, key));
    });
    return { rows: out, next };
  }
  if (value.type === 'array') {
    const out = value.items.map((item, i) =>
      joined(row(item, String(i), true), boxesOf(item, depth + 1, String(i), `${name}[${i}]`))
    );
    return { rows: out, next };
  }
  return { rows: [row(value)], next };
}

/** The boxes of the document in document order: the root first, each box before its children. */
export function jsonBoxes(model: JsonModel): JsonBox[] {
  const { root, title } = model;
  if (!root) return [];
  const out: JsonBox[] = [];
  // Boxes still to add; the next one is the last.
  const todo: Pending[] = [
    {
      value: root,
      depth: 0,
      name: ROOT_PATH,
      ...(title === undefined || title === '' ? {} : { header: title }),
    },
  ];
  while (todo.length > 0) {
    const box = todo.pop()!;
    const { value, depth, header } = box;
    const drawnRows = rows(box);
    out.push({
      path: value.path,
      ast: value.ast,
      depth,
      ...(header === undefined ? {} : { header }),
      rows: drawnRows.rows,
    });
    // Pushed last first, so the first child is the next box.
    todo.push(...drawnRows.next.reverse());
  }
  return out;
}
