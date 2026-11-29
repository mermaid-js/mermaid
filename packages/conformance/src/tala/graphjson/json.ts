// Mermaid's own code, under the MIT License: see the repository's LICENSE.

// Reading and writing TALA's graph JSON as text. Entity ids are int64 and some are beyond
// 2^53, so plain `JSON.parse` and `JSON.stringify` would lose them.

import { entityId } from '@mermaid-js/layout-tala/layoutgraph';
import type { EntityId } from '@mermaid-js/layout-tala/layoutgraph';

/**
 * `JSON.parse` that keeps integers beyond 2^53 exact, as `bigint`. It reads the number's
 * source text, which Node 21 and later pass to the reviver. A float is exact as it is: Go
 * writes the shortest text that reads back to the same double.
 */
export function parseLossless(text: string): unknown {
  return JSON.parse(text, (_key: string, value: unknown, context?: { source?: string }) =>
    typeof value === 'number' &&
    !Number.isSafeInteger(value) &&
    /^-?\d+$/.test(context?.source ?? '')
      ? BigInt(context?.source ?? '0')
      : value
  );
}

type RawJson = (text: string) => unknown;

/**
 * `JSON.stringify` that writes a `bigint` as a JSON integer, so that Go reads the id back.
 * `indent` is as in `JSON.stringify`.
 */
export function stringifyLossless(value: unknown, indent?: number): string {
  const raw = (JSON as unknown as { rawJSON: RawJson }).rawJSON;
  return JSON.stringify(
    value,
    (_key: string, v: unknown) => (typeof v === 'bigint' ? raw(v.toString()) : v),
    indent
  );
}

/** The entity id a JSON object key stands for. */
export function idOfKey(key: string): EntityId {
  return entityId(BigInt(key));
}

/** Go's order of map keys: by the bytes of their text, which for digits is by code unit. */
const byText = (a: string, b: string): number => {
  if (a < b) return -1;
  return a > b ? 1 : 0;
};

const isIdMap = (keys: readonly string[]): boolean =>
  keys.length > 0 && keys.every((key) => /^-?\d+$/.test(key));

/** Go's `encoding/json` string: HTML characters and the two line separators are escaped. */
const goString = (text: string): string =>
  JSON.stringify(text).replaceAll(
    /[<>&\u2028\u2029]/g,
    (c) => `\\u${c.codePointAt(0)?.toString(16).padStart(4, '0')}`
  );

function goValue(value: unknown, indent: string, depth: string): string {
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'string') return goString(value);
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  const inner = depth + indent;
  const open = indent === '' ? '' : `\n${inner}`;
  const close = indent === '' ? '' : `\n${depth}`;
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    return `[${open}${value.map((v) => goValue(v, indent, inner)).join(`,${open}`)}${close}]`;
  }
  let keys = Object.keys(value).filter(
    (key) => (value as Record<string, unknown>)[key] !== undefined
  );
  if (keys.length === 0) return '{}';
  // Go writes a map's keys in byte order of their text; a JavaScript object keeps small
  // integer keys in numeric order.
  if (isIdMap(keys)) keys = keys.sort(byText);
  const colon = indent === '' ? ':' : ': ';
  const fields = keys.map(
    (key) =>
      `${goString(key)}${colon}${goValue((value as Record<string, unknown>)[key], indent, inner)}`
  );
  return `{${open}${fields.join(`,${open}`)}${close}}`;
}

/**
 * Graph JSON as Go's `json.MarshalIndent` writes it, byte for byte, so that a result can be
 * compared with a hash the oracle kept of Go's text: map keys in byte order of their text,
 * Go's string escapes, and `indent` spaces.
 */
export function stringifyAsGo(value: unknown, indent = 2): string {
  return goValue(value, ' '.repeat(indent), '');
}
