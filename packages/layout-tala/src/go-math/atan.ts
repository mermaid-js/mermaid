// Copyright 2009 The Go Authors. All rights reserved.
// Use of this source code is governed by a BSD-style license that can be found in the NOTICE file.
//
// Cephes Math Library Release 2.8:  June, 2000
// Copyright 1984, 1987, 1989, 1992, 2000 by Stephen L. Moshier
//
// The readme file at http://netlib.sandia.gov/cephes/ says:
//    Some software in this archive may be from the book _Methods and
// Programs for Mathematical Functions_ (Prentice-Hall or Simon & Schuster
// International, 1989) or from the Cephes Mathematical Library, a
// commercial product. In either event, it is copyrighted by the author.
// What you see here may be used freely but it comes with no support or
// guarantee.
//
//   The two known misprints in the book are repaired here in the
// source listings for the gamma function and the incomplete beta
// integral.
//
//   Stephen L. Moshier
//   moshier@na-net.ornl.gov

// Ported from Go 1.27.4 src/math/atan.go, atan2.go and asin.go (pure-Go paths, D774).
// cspell:ignore copysign MOREBITS signbit xatan

import { copysign, isInf, signbit } from './bits.ts';
import { PI, PI_2, PI_4, THREE_PI_4 } from './consts.ts';

const P0 = -0.8750608600031904;
const P1 = -16.157537187333652;
const P2 = -75.00855792314705;
const P3 = -122.88666844901361;
const P4 = -64.85021904942025;
const Q0 = 24.858464901423062;
const Q1 = 165.02700983169885;
const Q2 = 432.88106049129027;
const Q3 = 485.3903996359137;
const Q4 = 194.5506571482614;

const MOREBITS = 6.123233995736766e-17;
const TAN3PIO8 = 2.414213562373095;

function xatan(x: number): number {
  let z = x * x;
  z =
    (z * ((((P0 * z + P1) * z + P2) * z + P3) * z + P4)) /
    (((((z + Q0) * z + Q1) * z + Q2) * z + Q3) * z + Q4);
  return x * z + x;
}

/** Go's `satan`: the arctangent of a positive argument. */
export function satan(x: number): number {
  if (x <= 0.66) {
    return xatan(x);
  }
  if (x > TAN3PIO8) {
    return PI_2 - xatan(1 / x) + MOREBITS;
  }
  return PI_4 + xatan((x - 1) / (x + 1)) + 0.5 * MOREBITS;
}

/** Go's `math.Atan`. */
export function atan(x: number): number {
  if (x === 0) {
    return x;
  }
  if (x > 0) {
    return satan(x);
  }
  return -satan(-x);
}

/** `atan2` when `x` is infinite (and `y` is not NaN or zero). */
function atan2InfX(y: number, x: number): number {
  if (isInf(x, 1)) {
    return isInf(y, 0) ? copysign(PI_4, y) : copysign(0, y);
  }
  return isInf(y, 0) ? copysign(THREE_PI_4, y) : copysign(PI, y);
}

function atan2Special(y: number, x: number): number | undefined {
  if (Number.isNaN(y) || Number.isNaN(x)) {
    return NaN;
  }
  if (y === 0) {
    return x >= 0 && !signbit(x) ? copysign(0, y) : copysign(PI, y);
  }
  if (x === 0 || isInf(y, 0)) {
    // x === 0, or y infinite with x finite (an infinite x is answered below).
    return isInf(x, 0) ? atan2InfX(y, x) : copysign(PI_2, y);
  }
  return isInf(x, 0) ? atan2InfX(y, x) : undefined;
}

/** Go's `math.Atan2`. */
export function atan2(y: number, x: number): number {
  const special = atan2Special(y, x);
  if (special !== undefined) {
    return special;
  }
  const q = atan(y / x);
  if (x < 0) {
    return q <= 0 ? q + PI : q - PI;
  }
  return q;
}

/** Go's `math.Asin`. */
export function asin(xIn: number): number {
  let x = xIn;
  if (x === 0) {
    return x;
  }
  let sign = false;
  if (x < 0) {
    x = -x;
    sign = true;
  }
  if (x > 1) {
    return NaN;
  }
  let temp = Math.sqrt(1 - x * x);
  temp = x > 0.7 ? PI_2 - satan(temp / x) : satan(x / temp);
  return sign ? -temp : temp;
}

/** Go's `math.Acos`. */
export function acos(x: number): number {
  return PI_2 - asin(x);
}
