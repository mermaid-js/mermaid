// Copyright 2009, 2017, 2023 The Go Authors. All rights reserved.
// Use of this source code is governed by a BSD-style license that can be found in the NOTICE file.

// Ported from Go 1.27.4 src/sort/slice.go (`sort.Slice`, `sort.SliceStable`), src/sort/sort.go
// (`sort.Float64s`) and src/cmp/cmp.go (`cmp.Less`, `cmp.Compare`). `sortSlice` and
// `sortFloat64s` run Go's pattern-defeating quicksort (`pdqsort.ts`) and consult their
// comparison only as "less", so they leave Go's order, ties included. `sortSliceStable` runs
// Go's stable sort (`stable.ts`).

import { pdqsort } from './pdqsort.ts';
import type { Less } from './pdqsort.ts';
import { stable } from './stable.ts';

/** Go's `cmp.Less` for floats: NaN sorts before every other value. */
export function cmpLess(a: number, b: number): boolean {
  return a < b || (Number.isNaN(a) && !Number.isNaN(b));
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
  pdqsort(s, cmpLess);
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
