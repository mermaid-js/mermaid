// Copyright 2010 The Go Authors. All rights reserved.
// Use of this source code is governed by a BSD-style license that can be found in the NOTICE file.

// Ported from Go 1.27.4 src/sort/search.go: `sort.Search` and `sort.SearchFloat64s`.

/** Go's `sort.Search`: the smallest `i` in [0, n] for which `f(i)` is true. */
export function search(n: number, f: (i: number) => boolean): number {
  let i = 0;
  let j = n;
  while (i < j) {
    const h = (i + j) >>> 1;
    if (!f(h)) i = h + 1;
    else j = h;
  }
  return i;
}

/** Go's `sort.SearchFloat64s`: where `x` goes in the ascending `a`. */
export function searchFloat64s(a: readonly number[], x: number): number {
  return search(a.length, (i) => (a[i] as number) >= x);
}
