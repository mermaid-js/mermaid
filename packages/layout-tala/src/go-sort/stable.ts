// Copyright 2022 The Go Authors. All rights reserved.
// Use of this source code is governed by a BSD-style license that can be found in the NOTICE file.

// Ported from Go 1.27.4 src/slices/zsortanyfunc.go: `stableCmpFunc`, `symMergeCmpFunc`,
// `rotateCmpFunc` and `swapRangeCmpFunc`, the stable sort that Go's `slices.SortStableFunc`,
// `sort.SliceStable` and `sort.Stable` run (one template, sort/gen_sort_variants.go): insertion
// sort on blocks of 20, then SymMerge rounds. With a consistent comparison any stable sort
// gives this order; with an inconsistent one only Go's algorithm does.

import { insertionSort, swap } from './pdqsort.ts';
import type { Less } from './pdqsort.ts';

const BLOCK_SIZE = 20;

/** Go's `stableCmpFunc`: sorts `data` stably. */
export function stable<E>(data: E[], less: Less<E>): void {
  const n = data.length;
  let blockSize = BLOCK_SIZE;
  let a = 0;
  let b = blockSize;
  while (b <= n) {
    insertionSort(data, a, b, less);
    a = b;
    b += blockSize;
  }
  insertionSort(data, a, n, less);
  while (blockSize < n) {
    a = 0;
    b = 2 * blockSize;
    while (b <= n) {
      symMerge(data, a, a + blockSize, b, less);
      a = b;
      b += 2 * blockSize;
    }
    const m = a + blockSize;
    if (m < n) symMerge(data, a, m, n, less);
    blockSize *= 2;
  }
}

/** Go's `symMergeCmpFunc` with one element on the left: binary insertion into the right. */
function insertFirst<E>(data: E[], a: number, m: number, b: number, less: Less<E>): void {
  let i = m;
  let j = b;
  while (i < j) {
    const h = (i + j) >>> 1;
    if (less(data[h] as E, data[a] as E)) i = h + 1;
    else j = h;
  }
  for (let k = a; k < i - 1; k++) swap(data, k, k + 1);
}

/** Go's `symMergeCmpFunc` with one element on the right: binary insertion into the left. */
function insertLast<E>(data: E[], a: number, m: number, less: Less<E>): void {
  let i = a;
  let j = m;
  while (i < j) {
    const h = (i + j) >>> 1;
    if (!less(data[m] as E, data[h] as E)) i = h + 1;
    else j = h;
  }
  for (let k = m; k > i; k--) swap(data, k, k - 1);
}

/**
 * Go's `symMergeCmpFunc`: merges the sorted `data[a:m]` and `data[m:b]` (SymMerge, Kim and
 * Kutzner 2004). Assumes a, m and b ascend strictly.
 */
function symMerge<E>(data: E[], a: number, m: number, b: number, less: Less<E>): void {
  if (m - a === 1) {
    insertFirst(data, a, m, b, less);
    return;
  }
  if (b - m === 1) {
    insertLast(data, a, m, less);
    return;
  }
  const mid = (a + b) >>> 1;
  const n = mid + m;
  let start = m > mid ? n - b : a;
  let r = m > mid ? mid : m;
  const p = n - 1;
  while (start < r) {
    const c = (start + r) >>> 1;
    if (!less(data[p - c] as E, data[c] as E)) start = c + 1;
    else r = c;
  }
  const end = n - start;
  if (start < m && m < end) rotate(data, start, m, end);
  if (a < start && start < mid) symMerge(data, a, start, mid, less);
  if (mid < end && end < b) symMerge(data, mid, end, b, less);
}

/** Go's `rotateCmpFunc`: `x u v y` becomes `x v u y`, for u = data[a:m] and v = data[m:b]. */
function rotate(data: unknown[], a: number, m: number, b: number): void {
  let i = m - a;
  let j = b - m;
  while (i !== j) {
    if (i > j) {
      swapRange(data, m - i, m, j);
      i -= j;
    } else {
      swapRange(data, m - i, m + j - i, i);
      j -= i;
    }
  }
  swapRange(data, m - i, m, i);
}

/** Go's `swapRangeCmpFunc`. */
function swapRange(data: unknown[], a: number, b: number, n: number): void {
  for (let i = 0; i < n; i++) swap(data, a + i, b + i);
}
