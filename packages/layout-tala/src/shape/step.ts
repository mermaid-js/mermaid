// Ported from d2 lib/shape/shape_step.go (d2 411e9ce52): `STEP_WEDGE_WIDTH` and
// `StepWedgeWidth`. The rest of D2's step shape (its outline and perimeter) comes with the
// ticket that draws it.

/** Go's `shape.STEP_WEDGE_WIDTH`: the depth of a step's arrow-shaped side. */
export const STEP_WEDGE_WIDTH = 35.0;

/** Go's `shape.StepWedgeWidth`: the wedge of a step `width` wide, at most half its width. */
export function stepWedgeWidth(width: number): number {
  if (width <= STEP_WEDGE_WIDTH) return width / 2;
  return STEP_WEDGE_WIDTH;
}
