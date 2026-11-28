/**
 * Go's sorts (`slices.SortFunc`, `sort.Slice`, `slices.Sort`), which d2's `lib/xsort` calls,
 * against the oracle's vectors (`generated/vectors/sort.json`, #1474). The sorts are not
 * stable, so records that tie on their keys come out in the order of the algorithm's swaps:
 * the ids after each sort check `pdqsort` comparison for comparison. Floats with NaN and both
 * zeros check `slices.Sort`, bit for bit.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sortFunc, sortOrdered, sortSlice } from '@mermaid-js/layout-tala/xsort';

interface SortVectors {
  readonly cases: readonly { readonly name: string; keys: number[]; ids: number[] }[];
  readonly floats: readonly { readonly name: string; input: string[]; output: string[] }[];
}

const vectors = JSON.parse(
  readFileSync(join(import.meta.dirname, 'generated', 'vectors', 'sort.json'), 'utf8')
) as SortVectors;

const scratch = new DataView(new ArrayBuffer(8));
const fromHex = (hex: string): number => {
  scratch.setBigUint64(0, BigInt(`0x${hex}`));
  return scratch.getFloat64(0);
};
const toHex = (x: number): string => {
  if (Number.isNaN(x)) return 'NaN';
  scratch.setFloat64(0, x);
  return scratch.getBigUint64(0).toString(16).padStart(16, '0');
};

describe('Go sorts', () => {
  it.each(vectors.cases)('slices.SortFunc and sort.Slice: $name', ({ keys, ids }) => {
    const records = keys.map((key, id) => ({ key, id }));
    const viaSlice = [...records];
    sortFunc(records, (a, b) => a.key - b.key);
    sortSlice(viaSlice, (a, b) => a.key < b.key);
    expect(records.map((r) => r.id)).toEqual(ids);
    expect(viaSlice.map((r) => r.id)).toEqual(ids);
  });

  it.each(vectors.floats)('slices.Sort: $name', ({ input, output }) => {
    const values = input.map(fromHex);
    sortOrdered(values);
    expect(values.map(toHex)).toEqual(output.map((hex) => toHex(fromHex(hex))));
  });
});
