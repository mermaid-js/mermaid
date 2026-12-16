// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/loops/geometry.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/loops/geometry.go (d2 411e9ce52):
// `nonNilEquals`.

import type { Point } from '../geo/point.ts';

/** Go's `loops.nonNilEquals`: both points are set and equal. */
export function loopsNonNilEquals(first: Point | undefined, second: Point | undefined): boolean {
  return (
    first !== undefined && second !== undefined && first.x === second.x && first.y === second.y
  );
}
