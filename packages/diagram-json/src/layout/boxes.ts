/**
 * From the model to what is drawn (D793): boxes of rows. A box is an object or an array; a row
 * is a key (or an index) and a value. This is the tracer (#1521): the document is one box, and
 * a nested object or array is a summary in its row, with no box of its own yet.
 */
import { codePointEnd } from '@mermaid-js/core/parser-kit';
import type { JsonModel, JsonValue } from '../model.ts';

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

/** The rows of the box of `value`: a row per key or index, or the one row of a scalar. */
function rows(value: JsonValue): JsonRow[] {
  if (value.type === 'object') return value.members.map((m) => row(m.value, m.key));
  if (value.type === 'array') return value.items.map((item, i) => row(item, String(i), true));
  return [row(value)];
}

/** The boxes of the document, the root first. */
export function jsonBoxes(model: JsonModel): JsonBox[] {
  const { root, title } = model;
  if (!root) return [];
  return [
    {
      path: root.path,
      ast: root.ast,
      depth: 0,
      ...(title === undefined || title === '' ? {} : { header: title }),
      rows: rows(root),
    },
  ];
}
