// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/segment_crossing.go and
// geometry.go (d2 411e9ce52). Go's `CountSegmentCrossingsContext` only adds cancellation
// polling to `CountSegmentCrossings`; the port has no cancellation (D775), so it is one
// function.

import type { Point } from '../geo/point.ts';

/** Go's `layoutgraph.CrossingSegment`: an oriented line segment used by crossing scoring. */
export interface CrossingSegment {
  start: Point;
  end: Point;
}

/** Go's `nonNilEquals`: two optional points are equal by value. */
function nonNilEquals(first: Point | undefined, second: Point | undefined): boolean {
  return (
    first !== undefined && second !== undefined && first.x === second.x && first.y === second.y
  );
}

/**
 * Go's `CountSegmentCrossings`: intersections between segments, ignoring pairs with equal
 * starts or equal ends.
 */
export function countSegmentCrossings(segments: readonly CrossingSegment[]): number {
  let crossings = 0;
  for (let i = 0; i < segments.length - 1; i++) {
    const a = segments[i] as CrossingSegment;
    const iStart = a.start;
    const iEnd = a.end;
    let minX = iStart.x;
    let maxX = iEnd.x;
    if (maxX < minX) [minX, maxX] = [maxX, minX];
    let minY = iStart.y;
    let maxY = iEnd.y;
    if (maxY < minY) [minY, maxY] = [maxY, minY];
    for (let j = i + 1; j < segments.length; j++) {
      const b = segments[j] as CrossingSegment;
      const jStart = b.start;
      const jEnd = b.end;
      if (jStart.x < jEnd.x) {
        if (jEnd.x < minX) continue;
        if (maxX < jStart.x) continue;
      } else {
        if (jStart.x < minX) continue;
        if (maxX < jEnd.x) continue;
      }
      if (jStart.y < jEnd.y) {
        if (jEnd.y < minY) continue;
        if (maxY < jStart.y) continue;
      } else {
        if (jStart.y < minY) continue;
        if (maxY < jEnd.y) continue;
      }
      if (nonNilEquals(iStart, jStart) || nonNilEquals(iEnd, jEnd)) continue;
      if (segmentsCross(iStart, iEnd, jStart, jEnd)) crossings++;
    }
  }
  return crossings;
}

/**
 * Go's `SegmentsCross`: whether two finite segments intersect. Parallel and overlapping
 * segments do not count as crossings.
 */
export function segmentsCross(u0: Point, u1: Point, v0: Point, v1: Point): boolean {
  const denom = (u1.y - u0.y) * (v1.x - v0.x) - (u1.x - u0.x) * (v1.y - v0.y);
  if (denom === 0) return false;
  const s = ((v1.x - v0.x) * (v0.y - u0.y) - (v1.y - v0.y) * (v0.x - u0.x)) / denom;
  if (s < 0 || s > 1) return false;
  const t = ((u1.x - u0.x) * (v0.y - u0.y) - (u1.y - u0.y) * (v0.x - u0.x)) / denom;
  return t >= 0 && t <= 1;
}
