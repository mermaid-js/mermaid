// Copyright 2009 The Go Authors. All rights reserved.
// Use of this source code is governed by a BSD-style license that can be found in the NOTICE file.

// Ported from Go 1.27.4 src/math/pow.go (pure-Go `pow` and `isOddInt`, D774).
// cspell:ignore frexp ldexp modf signbit

import { frexp, isInf, ldexp, modf, signbit } from './bits.ts';
import { exp } from './exp.ts';
import { log } from './log.ts';

function isOddInt(x: number): boolean {
  if (Math.abs(x) >= 2 ** 53) {
    return false;
  }
  const { integer, fractional } = modf(x);
  return fractional === 0 && Math.abs(integer) % 2 === 1;
}

/** The result of `pow(x, y)` for the arguments Go answers without computing, or undefined. */
function powSpecial(x: number, y: number): number | undefined {
  if (y === 0 || x === 1) {
    return 1;
  }
  if (y === 1) {
    return x;
  }
  if (Number.isNaN(x) || Number.isNaN(y)) {
    return NaN;
  }
  if (x === 0) {
    return powZeroBase(x, y);
  }
  if (isInf(y, 0)) {
    return powInfExponent(x, y);
  }
  if (isInf(x, 0)) {
    return powInfBase(x, y);
  }
  if (y === 0.5) {
    return Math.sqrt(x);
  }
  if (y === -0.5) {
    return 1 / Math.sqrt(x);
  }
  return undefined;
}

function powZeroBase(x: number, y: number): number {
  if (y < 0) {
    return signbit(x) && isOddInt(y) ? -Infinity : Infinity;
  }
  return signbit(x) && isOddInt(y) ? x : 0;
}

function powInfExponent(x: number, y: number): number {
  if (x === -1) {
    return 1;
  }
  if (Math.abs(x) < 1 === isInf(y, 1)) {
    return 0;
  }
  return Infinity;
}

function powInfBase(x: number, y: number): number {
  if (isInf(x, -1)) {
    return pow(1 / x, -y); // Pow(-0, -y)
  }
  return y < 0 ? 0 : Infinity;
}

/** The `x**yi` part of `pow`: repeated squaring on the frexp parts, scaled into `a1 * 2**ae`. */
function powInteger(x: number, yi: number, a1In: number): { a1: number; ae: number } {
  let a1 = a1In;
  let ae = 0;
  const fr = frexp(x);
  let x1 = fr.frac;
  let xe = fr.exp;
  for (let i = BigInt(yi); i !== 0n; i >>= 1n) {
    if (xe < -(2 ** 12) || 2 ** 12 < xe) {
      // catastrophic overflow or underflow: let ldexp finish
      ae += xe;
      break;
    }
    if ((i & 1n) === 1n) {
      a1 *= x1;
      ae += xe;
    }
    x1 *= x1;
    xe *= 2;
    if (x1 < 0.5) {
      x1 += x1;
      xe--;
    }
  }
  return { a1, ae };
}

/** Go's `math.Pow`. */
export function pow(x: number, y: number): number {
  const special = powSpecial(x, y);
  if (special !== undefined) {
    return special;
  }
  let { integer: yi, fractional: yf } = modf(Math.abs(y));
  if (yf !== 0 && x < 0) {
    return NaN;
  }
  if (yi >= 2 ** 63) {
    if (x === -1) {
      return 1;
    }
    return Math.abs(x) < 1 === y > 0 ? 0 : Infinity;
  }

  // ans = a1 * 2**ae (= 1 for now).
  let a1 = 1.0;

  // ans *= x**yf
  if (yf !== 0) {
    if (yf > 0.5) {
      yf--;
      yi++;
    }
    a1 = exp(yf * log(x));
  }

  // ans *= x**yi
  const part = powInteger(x, yi, a1);
  a1 = part.a1;
  let ae = part.ae;

  if (y < 0) {
    a1 = 1 / a1;
    ae = -ae;
  }
  return ldexp(a1, ae);
}
