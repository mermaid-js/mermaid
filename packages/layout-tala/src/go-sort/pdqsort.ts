// Copyright 2022, 2023 The Go Authors. All rights reserved.
// Use of this source code is governed by a BSD-style license that can be found in the NOTICE file.

// Ported from Go 1.27.4 src/slices/zsortanyfunc.go and the helpers of src/slices/sort.go
// (`sortedHint`, `xorshift`, `nextPowerOfTwo`): the pattern-defeating quicksort that Go's
// `slices.SortFunc`, `slices.Sort`, `sort.Slice` and `sort.Sort` all run. The four are
// generated from one template (sort/gen_sort_variants.go) and consult the comparison only as
// "less", so this one function leaves the order each of them leaves, ties included. The sort
// is not stable: where TALA sorts keys that tie, the order of the tied elements is Go's only
// if the algorithm is Go's, comparison for comparison and swap for swap.

import { bitsLen } from '../go-math/math-bits.ts';

/** Go's `sortedHint`. */
type SortedHint = 0 | 1 | 2;
const UNKNOWN_HINT: SortedHint = 0;
const INCREASING_HINT: SortedHint = 1;
const DECREASING_HINT: SortedHint = 2;

/** Go's `less`: whether `a` sorts before `b`. */
export type Less<E> = (a: E, b: E) => boolean;

/** Swaps two elements (Go's `data[i], data[j] = data[j], data[i]`). */
export function swap(data: unknown[], i: number, j: number): void {
  const t = data[i];
  data[i] = data[j];
  data[j] = t;
}

/** Sorts `data` in place as Go's `pdqsort` entry does: `pdqsort(data, 0, n, bits.Len(n))`. */
export function pdqsort<E>(data: E[], less: Less<E>): void {
  const n = data.length;
  pdqsortRange(data, 0, n, bitsLen(n), less);
}

/** Go's `insertionSortCmpFunc`: sorts `data[a:b]`. */
export function insertionSort<E>(data: E[], a: number, b: number, less: Less<E>): void {
  for (let i = a + 1; i < b; i++) {
    for (let j = i; j > a && less(data[j] as E, data[j - 1] as E); j--) swap(data, j, j - 1);
  }
}

function siftDown<E>(data: E[], lo: number, hi: number, first: number, less: Less<E>): void {
  let root = lo;
  for (;;) {
    let child = 2 * root + 1;
    if (child >= hi) return;
    if (child + 1 < hi && less(data[first + child] as E, data[first + child + 1] as E)) child++;
    if (!less(data[first + root] as E, data[first + child] as E)) return;
    swap(data, first + root, first + child);
    root = child;
  }
}

function heapSort<E>(data: E[], a: number, b: number, less: Less<E>): void {
  const first = a;
  const lo = 0;
  const hi = b - a;
  for (let i = Math.trunc((hi - 1) / 2); i >= 0; i--) siftDown(data, i, hi, first, less);
  for (let i = hi - 1; i >= 0; i--) {
    swap(data, first, first + i);
    siftDown(data, lo, i, first, less);
  }
}

const MAX_INSERTION = 12;

interface PdqState {
  a: number;
  b: number;
  limit: number;
  wasBalanced: boolean;
  wasPartitioned: boolean;
}

/** Go's `pdqsortCmpFunc`: sorts `data[a:b]`; `limit` bad pivots fall back to heapsort. */
function pdqsortRange<E>(data: E[], a: number, b: number, limit: number, less: Less<E>): void {
  const state: PdqState = { a, b, limit, wasBalanced: true, wasPartitioned: true };
  while (!pdqsortRound(data, state, less));
}

/** One turn of Go's `for` loop in `pdqsortCmpFunc`; true when the range is sorted. */
function pdqsortRound<E>(data: E[], state: PdqState, less: Less<E>): boolean {
  const { a, b } = state;
  const length = b - a;
  if (length <= MAX_INSERTION) {
    insertionSort(data, a, b, less);
    return true;
  }
  if (state.limit === 0) {
    heapSort(data, a, b, less);
    return true;
  }
  if (!state.wasBalanced) {
    breakPatterns(data, a, b);
    state.limit--;
  }
  let { pivot, hint } = choosePivot(data, a, b, less);
  if (hint === DECREASING_HINT) {
    reverseRange(data, a, b);
    pivot = b - 1 - (pivot - a);
    hint = INCREASING_HINT;
  }
  const likelySorted = state.wasBalanced && state.wasPartitioned && hint === INCREASING_HINT;
  if (likelySorted && partialInsertionSort(data, a, b, less)) return true;
  if (a > 0 && !less(data[a - 1] as E, data[pivot] as E)) {
    state.a = partitionEqual(data, a, b, pivot, less);
    return false;
  }
  const { mid, alreadyPartitioned } = partition(data, a, b, pivot, less);
  state.wasPartitioned = alreadyPartitioned;
  const leftLen = mid - a;
  const rightLen = b - mid;
  const balanceThreshold = Math.trunc(length / 8);
  if (leftLen < rightLen) {
    state.wasBalanced = leftLen >= balanceThreshold;
    pdqsortRange(data, a, mid, state.limit, less);
    state.a = mid + 1;
  } else {
    state.wasBalanced = rightLen >= balanceThreshold;
    pdqsortRange(data, mid + 1, b, state.limit, less);
    state.b = mid;
  }
  return false;
}

/** Go's `partitionCmpFunc`: one quicksort partition around `data[pivot]`. */
function partition<E>(
  data: E[],
  a: number,
  b: number,
  pivot: number,
  less: Less<E>
): { mid: number; alreadyPartitioned: boolean } {
  swap(data, a, pivot);
  let i = a + 1;
  let j = b - 1;
  while (i <= j && less(data[i] as E, data[a] as E)) i++;
  while (i <= j && !less(data[j] as E, data[a] as E)) j--;
  if (i > j) {
    swap(data, j, a);
    return { mid: j, alreadyPartitioned: true };
  }
  swap(data, i, j);
  i++;
  j--;
  for (;;) {
    while (i <= j && less(data[i] as E, data[a] as E)) i++;
    while (i <= j && !less(data[j] as E, data[a] as E)) j--;
    if (i > j) break;
    swap(data, i, j);
    i++;
    j--;
  }
  swap(data, j, a);
  return { mid: j, alreadyPartitioned: false };
}

/** Go's `partitionEqualCmpFunc`: elements equal to the pivot, then the greater ones. */
function partitionEqual<E>(data: E[], a: number, b: number, pivot: number, less: Less<E>): number {
  swap(data, a, pivot);
  let i = a + 1;
  let j = b - 1;
  for (;;) {
    while (i <= j && !less(data[a] as E, data[i] as E)) i++;
    while (i <= j && less(data[a] as E, data[j] as E)) j--;
    if (i > j) break;
    swap(data, i, j);
    i++;
    j--;
  }
  return i;
}

const MAX_STEPS = 5;
const SHORTEST_SHIFTING = 50;

/** Go's `partialInsertionSortCmpFunc`: true when `data[a:b]` ends sorted. */
function partialInsertionSort<E>(data: E[], a: number, b: number, less: Less<E>): boolean {
  let i = a + 1;
  for (let step = 0; step < MAX_STEPS; step++) {
    while (i < b && !less(data[i] as E, data[i - 1] as E)) i++;
    if (i === b) return true;
    if (b - a < SHORTEST_SHIFTING) return false;
    swap(data, i, i - 1);
    // Shift the smaller one to the left (Go walks down to index 1, not to a).
    if (i - a >= 2) shiftLeft(data, i - 1, less);
    // Shift the greater one to the right.
    if (b - i >= 2) shiftRight(data, i + 1, b, less);
  }
  return false;
}

function shiftLeft<E>(data: E[], from: number, less: Less<E>): void {
  for (let j = from; j >= 1; j--) {
    if (!less(data[j] as E, data[j - 1] as E)) return;
    swap(data, j, j - 1);
  }
}

function shiftRight<E>(data: E[], from: number, b: number, less: Less<E>): void {
  for (let j = from; j < b; j++) {
    if (!less(data[j] as E, data[j - 1] as E)) return;
    swap(data, j, j - 1);
  }
}

const UINT64_MASK = (1n << 64n) - 1n;

/** Go's `breakPatternsCmpFunc`, with its `xorshift` generator seeded by the length. */
function breakPatterns(data: unknown[], a: number, b: number): void {
  const length = b - a;
  if (length < 8) return;
  let random = BigInt(length);
  const modulus = BigInt(2 ** bitsLen(length));
  const middle = a + Math.trunc(length / 4) * 2;
  for (let idx = middle - 1; idx <= middle + 1; idx++) {
    random ^= (random << 13n) & UINT64_MASK;
    random ^= random >> 7n;
    random ^= (random << 17n) & UINT64_MASK;
    let other = Number(random & (modulus - 1n));
    if (other >= length) other -= length;
    swap(data, idx, a + other);
  }
}

const SHORTEST_NINTHER = 50;
const MAX_SWAPS = 4 * 3;

/** Go's `choosePivotCmpFunc`. */
function choosePivot<E>(
  data: E[],
  a: number,
  b: number,
  less: Less<E>
): { pivot: number; hint: SortedHint } {
  const l = b - a;
  const swaps = { count: 0 };
  let i = a + Math.trunc(l / 4) * 1;
  let j = a + Math.trunc(l / 4) * 2;
  let k = a + Math.trunc(l / 4) * 3;
  if (l >= 8) {
    if (l >= SHORTEST_NINTHER) {
      i = median(data, i - 1, i, i + 1, swaps, less);
      j = median(data, j - 1, j, j + 1, swaps, less);
      k = median(data, k - 1, k, k + 1, swaps, less);
    }
    j = median(data, i, j, k, swaps, less);
  }
  if (swaps.count === 0) return { pivot: j, hint: INCREASING_HINT };
  if (swaps.count === MAX_SWAPS) return { pivot: j, hint: DECREASING_HINT };
  return { pivot: j, hint: UNKNOWN_HINT };
}

/** Go's `medianCmpFunc` with its three `order2CmpFunc` calls. */
function median<E>(
  data: E[],
  a0: number,
  b0: number,
  c0: number,
  swaps: { count: number },
  less: Less<E>
): number {
  let a = a0;
  let b = b0;
  if (less(data[b] as E, data[a] as E)) {
    swaps.count++;
    [a, b] = [b, a];
  }
  if (less(data[c0] as E, data[b] as E)) {
    swaps.count++;
    b = c0;
  }
  if (less(data[b] as E, data[a] as E)) {
    swaps.count++;
    b = a;
  }
  return b;
}

/** Go's `reverseRangeCmpFunc`. */
function reverseRange(data: unknown[], a: number, b: number): void {
  let i = a;
  let j = b - 1;
  while (i < j) {
    swap(data, i, j);
    i++;
    j--;
  }
}
