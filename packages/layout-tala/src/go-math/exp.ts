// Copyright 2009 The Go Authors. All rights reserved.
// Use of this source code is governed by a BSD-style license that can be found in the NOTICE file.
//
// The original C code, the long comment, and the constants
// below are from FreeBSD's /usr/src/lib/msun/src/e_exp.c
// and came with this notice. The go code is a simplified
// version of the original C.
//
// ====================================================
// Copyright (C) 2004 by Sun Microsystems, Inc. All rights reserved.
//
// Permission to use, copy, modify, and distribute this
// software is freely granted, provided that this notice
// is preserved.
// ====================================================

// Ported from Go 1.27.4 src/math/exp.go (the pure-Go `exp` and `expmulti`, D774).
// cspell:ignore expmulti ldexp

import { LOG2E } from './consts.ts';
import { ldexp } from './bits.ts';

const LN2_HI = 0.6931471803691238;
const LN2_LO = 1.9082149292705877e-10;
const OVERFLOW = 709.782712893384;
const UNDERFLOW = -745.1332191019411;
const NEAR_ZERO = 1 / 2 ** 28;

const P1 = 0.16666666666666666;
const P2 = -0.0027777777777015593;
const P3 = 6.613756321437934e-5;
const P4 = -1.6533902205465252e-6;
const P5 = 4.1381367970572385e-8;

function expmulti(hi: number, lo: number, k: number): number {
  const r = hi - lo;
  const t = r * r;
  const c = r - t * (P1 + t * (P2 + t * (P3 + t * (P4 + t * P5))));
  const y = 1 - (lo - (r * c) / (2 - c) - hi);
  return ldexp(y, k);
}

/** Go's `math.Exp`. */
export function exp(x: number): number {
  if (Number.isNaN(x)) {
    return x;
  }
  if (x > OVERFLOW) {
    return Infinity;
  }
  if (x < UNDERFLOW) {
    return 0;
  }
  if (-NEAR_ZERO < x && x < NEAR_ZERO) {
    return 1 + x;
  }
  let k = 0;
  if (x < 0) {
    k = Math.trunc(LOG2E * x - 0.5);
  } else if (x > 0) {
    k = Math.trunc(LOG2E * x + 0.5);
  }
  const hi = x - k * LN2_HI;
  const lo = k * LN2_LO;
  return expmulti(hi, lo, k);
}
