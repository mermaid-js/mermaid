// Copyright 2017 The Go Authors. All rights reserved.
// Use of this source code is governed by a BSD-style license that can be found in the NOTICE file.

// Ported from Go 1.27.4 src/math/bits/bits.go: `bits.Len`, the one port of it. Go's sorts
// call `bits.Len` (`go-sort/pdqsort.ts`), and TALA charges its work guards by it (`AddSort` of
// d2 d2layouts/d2talalayout/internal/limits/optimization.go, d2 411e9ce52, and the sort
// charges of hierarchy, grouping and routing).

const TWO_32 = 2 ** 32;

/**
 * Go's `bits.Len(uint(n))`: the number of bits needed to write `n`, 0 for 0. `n` is a
 * non-negative safe integer, so values up to 2^53 - 1 are exact.
 */
export function bitsLen(n: number): number {
  if (!Number.isSafeInteger(n) || n < 0) {
    throw new RangeError(`bits.Len takes a non-negative safe integer, got ${n}`);
  }
  if (n < TWO_32) return 32 - Math.clz32(n);
  return 64 - Math.clz32(Math.floor(n / TWO_32));
}

/**
 * The high 32 bits of `a * b` for uint32 `a` and `b` (the product has up to 64 bits): the `hi`
 * of Go's `bits.Mul32`, which Go's `math/rand` and TALA's `limits.Shuffle` take of a 64-bit
 * product by shifting.
 */
export function mulHigh32(a: number, b: number): number {
  const t1 = (a & 0xffff) * b;
  const t2 = (a >>> 16) * b;
  return Math.floor((t2 + Math.floor(t1 / 65536)) / 65536);
}
