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
