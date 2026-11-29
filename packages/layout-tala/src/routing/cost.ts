// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/cost.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/cost.go (d2 411e9ce52): the crossing
// test of route costs.

import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { turnOrientation } from './geometry.ts';

/** Go's `equalSigns`. */
export function equalSigns(first: number, second: number): boolean {
  return (first > 0 && second > 0) || (first === 0 && second === 0) || (first < 0 && second < 0);
}

/**
 * Go's `nonParallelIntersection`: segments ab and cd cross at an angle. Collinear overlap is
 * not a crossing.
 */
export function nonParallelIntersection(a: Point, b: Point, c: Point, d: Point): boolean {
  if (equalSigns(turnOrientation(a, b, c), turnOrientation(a, b, d))) return false;
  return !equalSigns(turnOrientation(c, d, a), turnOrientation(c, d, b));
}

/**
 * Go's `isNonSharedCrossing`: segment `edgeSegment` of `edge` crosses segment `otherSegment`
 * of `otherEdge`, other than where an axis-parallel segment starts on the other's end.
 */
export function isNonSharedCrossing(
  edge: Edge,
  otherEdge: Edge,
  edgeSegment: number,
  otherSegment: number
): boolean {
  const start = edge.points[edgeSegment] as Point;
  const end = edge.points[edgeSegment + 1] as Point;
  const otherStart = otherEdge.points[otherSegment] as Point;
  const otherEnd = otherEdge.points[otherSegment + 1] as Point;
  if (!nonParallelIntersection(start, end, otherStart, otherEnd)) return false;
  // Skip intersections at the exact end of the segment, which bends off shared edges make.
  if (start.x === end.x && (start.x === otherStart.x || start.x === otherEnd.x)) return false;
  if (start.y === end.y && (start.y === otherStart.y || start.y === otherEnd.y)) return false;
  return true;
}
