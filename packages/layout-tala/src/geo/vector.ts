// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/geo/vector.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/geo/vector.go (d2 411e9ce52): `GetUnitNormalVector`.

import { euclideanDistance } from './route.ts';

/**
 * Go's `geo.GetUnitNormalVector`: the line from (x1, y1) to (x2, y2) turned 90 degrees
 * counter-clockwise, as a unit vector.
 */
export function getUnitNormalVector(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): { x: number; y: number } {
  const length = euclideanDistance(x1, y1, x2, y2);
  return { x: (y1 - y2) / length, y: (x2 - x1) / length };
}
