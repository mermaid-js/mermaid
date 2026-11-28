// Ported from d2 lib/xsort/xsort.go (d2 411e9ce52): the sorter of D2's own code. `sortFunc` and
// `sortOrdered` are Go's `xsort.Func` (`slices.SortFunc`) and `xsort.Ordered` (`slices.Sort`);
// `sortSlice` is Go's `sort.Slice` and `sortFloat64s` is `sort.Float64s`. These four run Go's
// pattern-defeating quicksort (`pdqsort.ts`) and consult their comparison only as "less", so
// they leave Go's order, ties included. `sortStableFunc` (`xsort.StableFunc`,
// `slices.SortStableFunc`) and `sortSliceStable` (`sort.SliceStable`) run Go's stable sort
// (`stable.ts`).

import { pdqsort } from './pdqsort.ts';
import { stable } from './stable.ts';
import type { Less } from './pdqsort.ts';

/** Go's `cmp.Less` for floats: NaN sorts before every other value. */
function orderedLess(a: number, b: number): boolean {
  return a < b || (Number.isNaN(a) && !Number.isNaN(b));
}

/** Go's `xsort.Func` (`slices.SortFunc`): `compare` is consulted as `compare(a, b) < 0`. */
export function sortFunc<E>(s: E[], compare: (a: E, b: E) => number): void {
  pdqsort(s, (a, b) => compare(a, b) < 0);
}

/** Go's `xsort.Ordered` (`slices.Sort`) on numbers: ascending, NaN first. */
export function sortOrdered(s: number[]): void {
  pdqsort(s, orderedLess);
}

/** Go's `xsort.StableFunc` (`slices.SortStableFunc`): `compare(a, b) < 0` is "less". */
export function sortStableFunc<E>(s: E[], compare: (a: E, b: E) => number): void {
  stable(s, (a, b) => compare(a, b) < 0);
}

/** Go's `sort.SliceStable` with `less(s[i], s[j])`. */
export function sortSliceStable<E>(s: E[], less: Less<E>): void {
  stable(s, less);
}

/** Go's `sort.Slice` with `less(s[i], s[j])`. */
export function sortSlice<E>(s: E[], less: Less<E>): void {
  pdqsort(s, less);
}

/** Go's `sort.Float64s`: ascending, NaN first. */
export function sortFloat64s(s: number[]): void {
  pdqsort(s, orderedLess);
}

/** Go's `cmp.Compare` on numbers: -1, 0 or +1, with NaN below every other value. */
export function compareNumbers(a: number, b: number): number {
  const aNaN = Number.isNaN(a);
  const bNaN = Number.isNaN(b);
  if (aNaN) return bNaN ? 0 : -1;
  if (bNaN) return 1;
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}
