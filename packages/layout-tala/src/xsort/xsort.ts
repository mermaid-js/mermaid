// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/xsort/xsort.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/xsort/xsort.go (d2 411e9ce52): the sorter of D2's own code. `sortFunc` and
// `sortOrdered` are Go's `xsort.Func` (`slices.SortFunc`) and `xsort.Ordered` (`slices.Sort`),
// and `sortStableFunc` is `xsort.StableFunc` (`slices.SortStableFunc`). They run Go's own sorts
// (`go-sort/`) and consult their comparison only as "less", so they leave Go's order, ties
// included.

import { cmpLess, pdqsort, stable } from '../go-sort/index.ts';

/** Go's `xsort.Func` (`slices.SortFunc`): `compare` is consulted as `compare(a, b) < 0`. */
export function sortFunc<E>(s: E[], compare: (a: E, b: E) => number): void {
  pdqsort(s, (a, b) => compare(a, b) < 0);
}

/** Go's `xsort.Ordered` (`slices.Sort`) on numbers: ascending, NaN first. */
export function sortOrdered(s: number[]): void {
  pdqsort(s, cmpLess);
}

/** Go's `xsort.StableFunc` (`slices.SortStableFunc`): `compare(a, b) < 0` is "less". */
export function sortStableFunc<E>(s: E[], compare: (a: E, b: E) => number): void {
  stable(s, (a, b) => compare(a, b) < 0);
}
