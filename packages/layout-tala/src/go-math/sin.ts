// Copyright 2011 The Go Authors. All rights reserved.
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

// Ported from Go 1.27.4 src/math/sin.go (pure-Go `sin` and `cos`, D774).

import { FOUR_OVER_PI } from './consts.ts';
import { REDUCE_THRESHOLD, trigReduce } from './trig-reduce.ts';

const S0 = 1.5896230157654656e-10;
const S1 = -2.5050747762857807e-8;
const S2 = 2.7557313621385722e-6;
const S3 = -0.0001984126982958954;
const S4 = 0.008333333333322118;
const S5 = -0.1666666666666663;
const C0 = -1.1358536521387682e-11;
const C1 = 2.087570084197473e-9;
const C2 = -2.755731417929674e-7;
const C3 = 2.4801587288851704e-5;
const C4 = -0.0013888888888873056;
const C5 = 0.041666666666666595;
// Pi/4 split into three parts.
const PI4A = 0.7853981256484985;
const PI4B = 3.774894707930798e-8;
const PI4C = 2.6951514290790595e-15;

function sinPoly(z: number, zz: number): number {
  return z + z * zz * (((((S0 * zz + S1) * zz + S2) * zz + S3) * zz + S4) * zz + S5);
}

function cosPoly(zz: number): number {
  return 1.0 - 0.5 * zz + zz * zz * (((((C0 * zz + C1) * zz + C2) * zz + C3) * zz + C4) * zz + C5);
}

/** The octant `j` (0..7) and the reduced argument `z` of `x >= 0`. */
function octant(x: number): { j: number; z: number } {
  if (x >= REDUCE_THRESHOLD) {
    return trigReduce(x);
  }
  let j = Math.trunc(x * FOUR_OVER_PI);
  let y = j;
  if (j & 1) {
    j++;
    y++;
  }
  j &= 7;
  return { j, z: x - y * PI4A - y * PI4B - y * PI4C };
}

/** Go's `math.Cos`. */
export function cos(xIn: number): number {
  if (Number.isNaN(xIn) || !Number.isFinite(xIn)) {
    return NaN;
  }
  let sign = false;
  const o = octant(Math.abs(xIn));
  let j = o.j;
  if (j > 3) {
    j -= 4;
    sign = !sign;
  }
  if (j > 1) {
    sign = !sign;
  }
  const zz = o.z * o.z;
  const y = j === 1 || j === 2 ? sinPoly(o.z, zz) : cosPoly(zz);
  return sign ? -y : y;
}

/** Go's `math.Sin`. */
export function sin(xIn: number): number {
  if (xIn === 0 || Number.isNaN(xIn)) {
    return xIn;
  }
  if (!Number.isFinite(xIn)) {
    return NaN;
  }
  let x = xIn;
  let sign = false;
  if (x < 0) {
    x = -x;
    sign = true;
  }
  const o = octant(x);
  let j = o.j;
  if (j > 3) {
    sign = !sign;
    j -= 4;
  }
  const zz = o.z * o.z;
  const y = j === 1 || j === 2 ? cosPoly(zz) : sinPoly(o.z, zz);
  return sign ? -y : y;
}
