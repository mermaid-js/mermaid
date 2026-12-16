// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/geo/ellipse.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/geo/ellipse.go (d2 411e9ce52): `Ellipse`, `NewEllipse` and
// `(Ellipse).Intersections` (#1477, for the perimeters of d2's circle, oval and C4 person).

import { sortSlice } from '../go-sort/sort.ts';
import { copyPoint, newPoint } from './point.ts';
import type { Point } from './point.ts';
import { distanceToLine } from './point-vector.ts';
import { PRECISION, precisionCompare } from './precision.ts';
import type { Segment } from './segment.ts';

/** Go's `geo.Ellipse`. */
export interface Ellipse {
  readonly center: Point;
  readonly rx: number;
  readonly ry: number;
}

/** Go's `geo.NewEllipse`: keeps the center point. */
export function newEllipse(center: Point, rx: number, ry: number): Ellipse {
  return { center, rx, ry };
}

/** The vertical line x = x1, in the ellipse's own frame (Go's branch for `x1 == x2`). */
function verticalIntersections(a: number, b: number, x1: number, y1: number, y2: number): Point[] {
  const intersections: Point[] = [];
  const intersection1 = newPoint(x1, (+b * Math.sqrt(a * a - x1 * x1)) / a);
  const intersection2 = copyPoint(intersection1);
  intersection2.y *= -1;
  const isPointOnLine = (p: Point): boolean => {
    const ps = [p.y, y1, y2];
    sortSlice(ps, (i, j) => i < j);
    return ps[1] === p.y;
  };
  if (isPointOnLine(intersection1)) intersections.push(intersection1);
  // When y = 0, intersection2 duplicates intersection1.
  if (intersection2.y !== 0.0 && isPointOnLine(intersection2)) intersections.push(intersection2);
  return intersections;
}

/** Go's `(Ellipse).Intersections`: where the segment meets the ellipse. New points. */
export function ellipseIntersections(e: Ellipse, segment: Segment): Point[] {
  const a = e.rx;
  const b = e.ry;
  const a2 = a * a;
  const b2 = b * b;
  if (a <= 0 || b <= 0) return [];
  const x1 = segment.start.x - e.center.x;
  const y1 = segment.start.y - e.center.y;
  const x2 = segment.end.x - e.center.x;
  const y2 = segment.end.y - e.center.y;
  let intersections: Point[];
  if (x1 === x2) {
    intersections = verticalIntersections(a, b, x1, y1, y2);
  } else {
    const m = (y2 - y1) / (x2 - x1);
    const c = y1 - m * x1;
    const isPointOnLine = (p: Point): boolean =>
      precisionCompare(distanceToLine(p, newPoint(x1, y1), newPoint(x2, y2)), 0, PRECISION) === 0;
    const denom = a2 * m * m + b2;
    const root = Math.sqrt(a2 * b2 * (denom - c * c));
    const intersection1 = newPoint((-m * c * a2 + root) / denom, (c * b2 + m * root) / denom);
    const intersection2 = newPoint((-m * c * a2 - root) / denom, (c * b2 - m * root) / denom);
    intersections = [];
    if (isPointOnLine(intersection1)) intersections.push(intersection1);
    const same = intersection1.x === intersection2.x && intersection1.y === intersection2.y;
    if (!same && isPointOnLine(intersection2)) intersections.push(intersection2);
  }
  for (const p of intersections) {
    p.x += e.center.x;
    p.y += e.center.y;
  }
  return intersections;
}
