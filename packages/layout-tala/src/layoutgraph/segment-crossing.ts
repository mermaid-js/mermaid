// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/segment_crossing.go),
// Copyright 2022 Terrastruct Inc.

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

/** The axis-aligned extent of a segment. */
interface Extent {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

function extentOf(segment: CrossingSegment): Extent {
  const { start, end } = segment;
  return {
    minX: end.x < start.x ? end.x : start.x,
    maxX: end.x < start.x ? start.x : end.x,
    minY: end.y < start.y ? end.y : start.y,
    maxY: end.y < start.y ? start.y : end.y,
  };
}

/** The range from `a` to `b`, in order as Go's comparisons read it, lies beyond `[min, max]`. */
function rangeOutside(a: number, b: number, min: number, max: number): boolean {
  const lo = a < b ? a : b;
  const hi = a < b ? b : a;
  return hi < min || max < lo;
}

/** The segment's extent does not meet `extent`, so the two cannot cross. */
function extentsApart(extent: Extent, segment: CrossingSegment): boolean {
  const { start, end } = segment;
  return (
    rangeOutside(start.x, end.x, extent.minX, extent.maxX) ||
    rangeOutside(start.y, end.y, extent.minY, extent.maxY)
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
    const extent = extentOf(a);
    for (let j = i + 1; j < segments.length; j++) {
      const b = segments[j] as CrossingSegment;
      if (extentsApart(extent, b)) continue;
      if (nonNilEquals(a.start, b.start) || nonNilEquals(a.end, b.end)) continue;
      if (segmentsCross(a.start, a.end, b.start, b.end)) crossings++;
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
