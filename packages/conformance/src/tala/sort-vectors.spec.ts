// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * Go's sorts (`slices.SortFunc`, `sort.Slice`, `slices.Sort`), which d2's `lib/xsort` calls,
 * against the oracle's vectors (`generated/vectors/sort.json`, #1474). The sorts are not
 * stable, so records that tie on their keys come out in the order of the algorithm's swaps:
 * the ids after each sort check `pdqsort` comparison for comparison, through its pivot
 * reversal, pattern breaking and heapsort fallback. The stable sorts (`slices.SortStableFunc`,
 * `sort.SliceStable`) are checked the same way, and both kinds again with a comparison that is
 * no order, which only the exact algorithm reproduces. Floats with NaN and both zeros check
 * `slices.Sort`, bit for bit.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sortFunc, sortOrdered, sortStableFunc } from '@mermaid-js/layout-tala/xsort';
import { sortSlice, sortSliceStable } from '@mermaid-js/layout-tala/go-sort';

interface SortCase {
  readonly name: string;
  readonly keys: number[];
  readonly ids: number[];
}

interface SortVectors {
  readonly cases: readonly SortCase[];
  readonly stable: readonly SortCase[];
  readonly inconsistent: readonly SortCase[];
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

  it.each(vectors.stable)('slices.SortStableFunc and sort.SliceStable: $name', ({ keys, ids }) => {
    const records = keys.map((key, id) => ({ key, id }));
    const viaSlice = [...records];
    sortStableFunc(records, (a, b) => a.key - b.key);
    sortSliceStable(viaSlice, (a, b) => a.key < b.key);
    expect(records.map((r) => r.id)).toEqual(ids);
    expect(viaSlice.map((r) => r.id)).toEqual(ids);
  });

  it.each(vectors.inconsistent)('a comparison that is no order: $name', ({ name, keys, ids }) => {
    // Go's `inconsistent` (vectors/sort.go): only Go's exact algorithm gives Go's order.
    const inconsistent = (a: { key: number; id: number }, b: { key: number; id: number }) =>
      (a.key * 7 + b.key * 3 + a.id) % 5 < 2 ? -1 : 1;
    const records = keys.map((key, id) => ({ key, id }));
    if (name.includes('Stable')) sortStableFunc(records, inconsistent);
    else sortFunc(records, inconsistent);
    expect(records.map((r) => r.id)).toEqual(ids);
  });

  it.each(vectors.floats)('slices.Sort: $name', ({ input, output }) => {
    const values = input.map(fromHex);
    sortOrdered(values);
    expect(values.map(toHex)).toEqual(output.map((hex) => toHex(fromHex(hex))));
  });
});
