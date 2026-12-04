// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/geo/math.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/geo/math.go and lib/geo/bezier.go (d2 411e9ce52): `PRECISION`,
// `PrecisionCompare` and `TruncateDecimals`.

/** Go's `geo.PRECISION`. */
export const PRECISION = 0.0001;

/** Go's `geo.PrecisionCompare`: -1, 0 or 1, with values closer than `e` equal. */
export function precisionCompare(a: number, b: number, e: number): number {
  if (Math.abs(a - b) < e) return 0;
  if (a < b) return -1;
  return 1;
}

/**
 * Go's `geo.TruncateDecimals`: keeps three digits after the point, `float64(int(v*1000))/1000`.
 * An integer has no sign of zero, so a value just below 0 gives +0 (`+ 0` turns `Math.trunc`'s
 * -0).
 */
export function truncateDecimals(v: number): number {
  return (Math.trunc(v * 1000) + 0) / 1000;
}
