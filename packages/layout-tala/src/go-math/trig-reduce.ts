// Copyright 2018 The Go Authors. All rights reserved.
// Use of this source code is governed by a BSD-style license that can be found in the NOTICE file.

// Ported from Go 1.27.4 src/math/trig_reduce.go: Payne-Hanek reduction for |x| >= 2^29.
// cspell:ignore bitshift frombits Hanek

import { M_PI4 } from './mpi4.ts';
import { float64bits, float64frombits } from './bits.ts';
import { PI_4 } from './consts.ts';

/** Arguments from this size on take the Payne-Hanek path. */
export const REDUCE_THRESHOLD = 2 ** 29;

const MASK64 = 0xffffffffffffffffn;

/** `(digit[i] << bitshift) | (digit[i+1] >> (64 - bitshift))` on uint64, as Go computes it. */
function window(digit: number, bitshift: bigint): bigint {
  const a = M_PI4[digit] ?? 0n;
  const b = M_PI4[digit + 1] ?? 0n;
  return ((a << bitshift) & MASK64) | (b >> (64n - bitshift));
}

function leadingZeros64(v: bigint): number {
  return v === 0n ? 64 : 64 - v.toString(2).length;
}

/** Go's `trigReduce`: the octant `j` and the remainder `z` of `x` modulo pi/4. */
export function trigReduce(x: number): { j: number; z: number } {
  if (x < PI_4) {
    return { j: 0, z: x };
  }
  let ix = float64bits(x);
  const exp = Number((ix >> 52n) & 0x7ffn) - 1023 - 52;
  ix &= ~(0x7ffn << 52n);
  ix |= 1n << 52n;
  const digit = Math.floor((exp + 61) / 64);
  const bitshift = BigInt((exp + 61) % 64);
  const z0 = window(digit, bitshift);
  const z1 = window(digit + 1, bitshift);
  const z2 = window(digit + 2, bitshift);
  const z2hi = (z2 * ix) >> 64n;
  const z1p = z1 * ix;
  const z1hi = z1p >> 64n;
  const z1lo = z1p & MASK64;
  const z0lo = (z0 * ix) & MASK64;
  const loSum = z1lo + z2hi;
  const lo = loSum & MASK64;
  const carry = loSum >> 64n;
  let hi = (z0lo + z1hi + carry) & MASK64;
  let j = Number(hi >> 61n);
  hi = ((hi << 3n) | (lo >> 61n)) & MASK64;
  const lz = BigInt(leadingZeros64(hi));
  const e = 1023n - (lz + 1n);
  hi = ((hi << (lz + 1n)) | (lo >> (64n - (lz + 1n)))) & MASK64;
  hi >>= 64n - 52n;
  hi |= e << 52n;
  let z = float64frombits(hi);
  if (j & 1) {
    j = (j + 1) & 7;
    z--;
  }
  return { j, z: z * PI_4 };
}
