// Copyright 2009-2010 The Go Authors. All rights reserved.
// Use of this source code is governed by a BSD-style license that can be found in the NOTICE file.

// Ported from Go 1.27.4 src/math/mod.go (pure-Go `mod`) and the Round function of floor.go.
// cspell:ignore frexp ldexp rexp subnormals

import { frexp, ldexp } from './bits.ts';

/** Go's `math.Mod`: the floating-point remainder with the sign of `x`. */
export function mod(x: number, yIn: number): number {
  if (yIn === 0 || !Number.isFinite(x) || Number.isNaN(yIn)) {
    return NaN;
  }
  const y = Math.abs(yIn);
  const yf = frexp(y);
  let r = x < 0 ? -x : x;
  while (r >= y) {
    const rf = frexp(r);
    let rexp = rf.exp;
    if (rf.frac < yf.frac) {
      rexp = rexp - 1;
    }
    r = r - ldexp(y, rexp - yf.exp);
  }
  return x < 0 ? -r : r;
}

/**
 * Go's `math.Round`: nearest integer, half away from zero. Not `Math.round`, which rounds a
 * half up.
 *
 * Go's code adds a half to the bits and clears the fraction. This is the form Go's own
 * documentation gives as the reference: truncate, and step one away from zero when what was
 * cut off is a half or more. It is exact: below 2^52 the difference of `x` and its truncation
 * is the fraction, which a double holds exactly, and from 2^52 on the truncation is `x`. It
 * keeps the sign of a zero (`Math.trunc(-0.3)` is -0) and gives NaN and the infinities back.
 * The first port built three BigInts for each call, a quarter of a layout's time (review of
 * #1509); the vectors hold both against Go.
 */
export function round(x: number): number {
  const t = Math.trunc(x);
  if (Math.abs(x - t) >= 0.5) return t + (x < 0 ? -1 : 1);
  return t;
}
