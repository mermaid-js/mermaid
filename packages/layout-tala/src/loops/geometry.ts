// Ported from d2 d2layouts/d2talalayout/internal/loops/geometry.go (d2 411e9ce52):
// `nonNilEquals`.

import type { Point } from '../geo/point.ts';

/** Go's `loops.nonNilEquals`: both points are set and equal. */
export function loopsNonNilEquals(first: Point | undefined, second: Point | undefined): boolean {
  return (
    first !== undefined && second !== undefined && first.x === second.x && first.y === second.y
  );
}
