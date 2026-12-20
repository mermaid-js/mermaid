// Copyright 2009 The Go Authors. All rights reserved.
// Use of this source code is governed by a BSD-style license that can be found in the NOTICE file.

// Ported from Go 1.27.4 src/math/rand/rng.go: the additive lagged Fibonacci source
// (DP Mitchell and JA Reeds) behind `rand.NewSource`.
//
// The 607 int64 words of state are kept as pairs of uint32 words (high word first), so no
// step allocates. `nextWords` leaves the 64 bits of Go's `Uint64()` in `hi` and `lo`.
// cspell:ignore seedrand

import { RNG_COOKED } from './rng-cooked.ts';

const RNG_LEN = 607;
const RNG_TAP = 273;
const INT32_MAX = 2 ** 31 - 1;

/** Go's `seedrand`: `x[n+1] = 48271 * x[n] mod (2**31 - 1)`. */
function seedrand(x: number): number {
  const A = 48271;
  const Q = 44488;
  const R = 3399;
  const hi = Math.trunc(x / Q);
  const lo = x % Q;
  const next = A * lo - R * hi;
  return next < 0 ? next + INT32_MAX : next;
}

export class RngSource {
  /** The high 32 bits of the last value from `nextWords`. */
  hi = 0;
  /** The low 32 bits of the last value from `nextWords`. */
  lo = 0;
  /**
   * The steps taken since the source was made. Go's `Int63` and `Uint64` each take one, so
   * this is the count TALA's oracle records after each pipeline stage (`randomDraws`).
   */
  draws = 0;
  private readonly vec = new Uint32Array(2 * RNG_LEN);
  private tap = 0;
  private feed = RNG_LEN - RNG_TAP;

  /** Go's `rand.NewSource(seed)`; `seed` is an int64. */
  constructor(seed: bigint | number) {
    this.seed(seed);
  }

  /** Go's `rngSource.Seed`. */
  seed(seedIn: bigint | number): void {
    if (typeof seedIn === 'number' && !Number.isSafeInteger(seedIn)) {
      // A larger number was already rounded by JavaScript; only a bigint holds an int64 exactly.
      throw new RangeError('a number seed must be a safe integer; pass a bigint for larger seeds');
    }
    this.tap = 0;
    this.feed = RNG_LEN - RNG_TAP;

    // Go's `%` truncates toward zero, as bigint's does.
    let s = BigInt(seedIn) % BigInt(INT32_MAX);
    if (s < 0n) {
      s += BigInt(INT32_MAX);
    }
    if (s === 0n) {
      s = 89482311n;
    }

    let x = Number(s);
    for (let i = -20; i < RNG_LEN; i++) {
      x = seedrand(x);
      if (i < 0) {
        continue;
      }
      // u = (x1 << 40) ^ (x2 << 20) ^ x3 ^ rngCooked[i], on 64 bits.
      const x1 = x;
      x = seedrand(x);
      const x2 = x;
      x = seedrand(x);
      const x3 = x;
      this.vec[2 * i] = (x1 << 8) ^ (x2 >>> 12) ^ (RNG_COOKED[2 * i] as number);
      this.vec[2 * i + 1] = (x2 << 20) ^ x3 ^ (RNG_COOKED[2 * i + 1] as number);
    }
  }

  /** Go's `rngSource.Uint64`: the next 64 bits, left in `hi` and `lo`. */
  nextWords(): void {
    this.draws += 1;
    this.tap = this.tap === 0 ? RNG_LEN - 1 : this.tap - 1;
    this.feed = this.feed === 0 ? RNG_LEN - 1 : this.feed - 1;
    const f = 2 * this.feed;
    const t = 2 * this.tap;
    const lo = (this.vec[f + 1] as number) + (this.vec[t + 1] as number);
    const carry = lo > 0xffffffff ? 1 : 0;
    const hi = ((this.vec[f] as number) + (this.vec[t] as number) + carry) >>> 0;
    this.vec[f] = hi;
    this.vec[f + 1] = lo >>> 0;
    this.hi = hi;
    this.lo = lo >>> 0;
  }
}
