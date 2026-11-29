// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/shape/shape_step.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/shape/shape_step.go (d2 411e9ce52): `STEP_WEDGE_WIDTH` and
// `StepWedgeWidth`. Its outline (`stepPath`) is in
// outline-paths.ts (#1477).

/** Go's `shape.STEP_WEDGE_WIDTH`: the depth of a step's arrow-shaped side. */
export const STEP_WEDGE_WIDTH = 35.0;

/** Go's `shape.StepWedgeWidth`: the wedge of a step `width` wide, at most half its width. */
export function stepWedgeWidth(width: number): number {
  if (width <= STEP_WEDGE_WIDTH) return width / 2;
  return STEP_WEDGE_WIDTH;
}
