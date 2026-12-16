// Copyright 2010 The Go Authors. All rights reserved.
// Use of this source code is governed by a BSD-style license that can be found in the NOTICE file.

// Ported from Go 1.27.4 src/math/nextafter.go: `Nextafter`, which routing's proximity marks
// use for their range ends (#1475).
// cspell:ignore copysign frombits nextafter

import { copysign, float64bits, float64frombits } from './bits.ts';

/** Go's `math.Nextafter`: the next float64 after `x` towards `y`. */
export function nextafter(x: number, y: number): number {
  if (Number.isNaN(x) || Number.isNaN(y)) return NaN;
  if (x === y) return x;
  if (x === 0) return copysign(float64frombits(1n), y);
  if (y > x === x > 0) return float64frombits(float64bits(x) + 1n);
  return float64frombits(float64bits(x) - 1n);
}
