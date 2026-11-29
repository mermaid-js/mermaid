// Copyright 2010 The Go Authors. All rights reserved.
// Use of this source code is governed by a BSD-style license that can be found in the NOTICE file.

// Ported from Go 1.27.4 src/math/hypot.go (the pure-Go `hypot`, D774).

/** Go's `math.Hypot`: `sqrt(p*p + q*q)` that overflows only if the result does. */
export function hypot(pIn: number, qIn: number): number {
  let p = Math.abs(pIn);
  let q = Math.abs(qIn);
  if (p === Infinity || q === Infinity) {
    return Infinity;
  }
  if (Number.isNaN(p) || Number.isNaN(q)) {
    return NaN;
  }
  if (p < q) {
    [p, q] = [q, p];
  }
  if (p === 0) {
    return 0;
  }
  q = q / p;
  return p * Math.sqrt(1 + q * q);
}
