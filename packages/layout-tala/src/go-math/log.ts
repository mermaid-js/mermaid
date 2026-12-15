// Copyright 2009 The Go Authors. All rights reserved.
// Use of this source code is governed by a BSD-style license that can be found in the NOTICE file.
//
// The original C code, the long comment, and the constants
// below are from FreeBSD's /usr/src/lib/msun/src/e_log.c
// and came with this notice. The go code is a simpler
// version of the original C.
//
// ====================================================
// Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.
//
// Developed at SunPro, a Sun Microsystems, Inc. business.
// Permission to use, copy, modify, and distribute this
// software is freely granted, provided that this notice
// is preserved.
// ====================================================

// Ported from Go 1.27.4 src/math/log.go and the Log2 function of log10.go (pure-Go paths, D774).
// cspell:ignore frexp hfsq

import { LOG2E } from './consts.ts';
import { frexp } from './bits.ts';

const LN2_HI = 0.6931471803691238;
const LN2_LO = 1.9082149292705877e-10;
const L1 = 0.6666666666666735;
const L2 = 0.3999999999940942;
const L3 = 0.2857142874366239;
const L4 = 0.22222198432149784;
const L5 = 0.1818357216161805;
const L6 = 0.15313837699209373;
const L7 = 0.14798198605116586;

/** Go's `math.Log`. */
export function log(x: number): number {
  if (Number.isNaN(x) || x === Infinity) {
    return x;
  }
  if (x < 0) {
    return NaN;
  }
  if (x === 0) {
    return -Infinity;
  }
  const fr = frexp(x);
  let f1 = fr.frac;
  let ki = fr.exp;
  if (f1 < Math.SQRT1_2) {
    f1 *= 2;
    ki--;
  }
  const f = f1 - 1;
  const k = ki;

  const s = f / (2 + f);
  const s2 = s * s;
  const s4 = s2 * s2;
  const t1 = s2 * (L1 + s4 * (L3 + s4 * (L5 + s4 * L7)));
  const t2 = s4 * (L2 + s4 * (L4 + s4 * L6));
  const r = t1 + t2;
  const hfsq = 0.5 * f * f;
  return k * LN2_HI - (hfsq - (s * (hfsq + r) + k * LN2_LO) - f);
}

/** Go's `math.Log2`. */
export function log2(x: number): number {
  const { frac, exp } = frexp(x);
  if (frac === 0.5) {
    return exp - 1;
  }
  return log(frac) * LOG2E + exp;
}
