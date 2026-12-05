// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/geo/orientation.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/geo/orientation.go (d2 411e9ce52): `(Orientation).SameSide`, for the
// placement refinement (#1472). The other methods are in `orientation-methods.ts`.

import { Orientation } from './orientation.ts';

/** The four sides of Go's `SameSide`, each with its two corners. */
const SIDES: readonly (readonly Orientation[])[] = [
  [Orientation.TopLeft, Orientation.Top, Orientation.TopRight],
  [Orientation.BottomLeft, Orientation.Bottom, Orientation.BottomRight],
  [Orientation.Left, Orientation.TopLeft, Orientation.BottomLeft],
  [Orientation.Right, Orientation.TopRight, Orientation.BottomRight],
];

/** Go's `(Orientation).SameSide`: both orientations lie on one of the four sides. */
export function sameSide(o1: Orientation, o2: Orientation): boolean {
  return SIDES.some((side) => side.includes(o1) && side.includes(o2));
}
