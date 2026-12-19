// Copyright 2009 The Go Authors. All rights reserved.
// Use of this source code is governed by a BSD-style license that can be found in the NOTICE file.

// A BigInt version of the rngSource of Go 1.27.4 src/math/rand/rng.go, kept only so that a
// spec can check the paired-word source against it and measure the two (see the README).

import { RNG_COOKED } from './rng-cooked.ts';

const LEN = 607;
const TAP = 273;
const MASK = 0xffffffffffffffffn;

export class BigIntSource {
  private readonly vec = new BigUint64Array(LEN);
  private tap = 0;
  private feed = LEN - TAP;

  constructor(seed: bigint) {
    let s = seed % 2147483647n;
    if (s < 0n) {
      s += 2147483647n;
    }
    if (s === 0n) {
      s = 89482311n;
    }
    let x = s;
    const next = (): bigint => {
      x = 48271n * (x % 44488n) - 3399n * (x / 44488n);
      if (x < 0n) {
        x += 2147483647n;
      }
      return x;
    };
    for (let i = -20; i < LEN; i++) {
      next();
      if (i >= 0) {
        let u = x << 40n;
        u ^= next() << 20n;
        u ^= next();
        u ^= (BigInt(RNG_COOKED[2 * i] as number) << 32n) | BigInt(RNG_COOKED[2 * i + 1] as number);
        this.vec[i] = u & MASK;
      }
    }
  }

  uint64(): bigint {
    this.tap = this.tap === 0 ? LEN - 1 : this.tap - 1;
    this.feed = this.feed === 0 ? LEN - 1 : this.feed - 1;
    const x = ((this.vec[this.feed] as bigint) + (this.vec[this.tap] as bigint)) & MASK;
    this.vec[this.feed] = x;
    return x;
  }

  int63(): bigint {
    return this.uint64() & 0x7fffffffffffffffn;
  }
}
