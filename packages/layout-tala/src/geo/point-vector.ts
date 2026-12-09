// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/geo/point.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/geo/point.go and lib/geo/vector.go (d2 411e9ce52): what d2's
// `shape.TraceToShapeBorder` asks of points and vectors (#1477): `VectorTo`, `AddVector`,
// `DistanceToLine` and `TruncateFloat32` of point.go; `Length`, `Unit`, `Multiply` and
// `AddLength` of vector.go. Go's `Vector` is a slice of any length; the shapes only make
// two-dimensional ones, so a vector is a pair here, with Go's order of operations.

import { newPoint } from './point.ts';
import type { Point } from './point.ts';

/** Go's `geo.Vector` of two components. */
export type Vector = readonly [number, number];

/** Go's `(*Point).VectorTo`: from `start` to `end`. */
export function vectorTo(start: Point, end: Point): Vector {
  return [end.x - start.x, end.y - start.y];
}

/** Go's `(*Point).AddVector`: a new point. */
export function addVector(start: Point, v: Vector): Point {
  return newPoint(start.x + v[0], start.y + v[1]);
}

/** Go's `(Vector).Length`: the sum of squares starts from 0, as Go's loop does. */
export function vectorLength(v: Vector): number {
  let sum = 0;
  for (const component of v) sum += component * component;
  return Math.sqrt(sum);
}

/** Go's `(Vector).Multiply`. */
export function multiplyVector(v: Vector, factor: number): Vector {
  return [v[0] * factor, v[1] * factor];
}

/** Go's `(Vector).Unit`: multiplied by the inverse of its length, not divided by it. */
export function unitVector(v: Vector): Vector {
  return multiplyVector(v, 1 / vectorLength(v));
}

/** Go's `(Vector).AddLength`: the same direction, `length` longer. */
export function addLength(v: Vector, length: number): Vector {
  return multiplyVector(unitVector(v), vectorLength(v) + length);
}

/** Go's `(*Point).DistanceToLine`: the distance from `p` to the segment from `p1` to `p2`. */
export function distanceToLine(p: Point, p1: Point, p2: Point): number {
  const a = p.x - p1.x;
  const b = p.y - p1.y;
  const c = p2.x - p1.x;
  const d = p2.y - p1.y;
  const dot = a * c + b * d;
  const lenSq = c * c + d * d;
  let param = -1.0;
  if (lenSq !== 0) param = dot / lenSq;
  let xx: number;
  let yy: number;
  if (param < 0.0) {
    xx = p1.x;
    yy = p1.y;
  } else if (param > 1.0) {
    xx = p2.x;
    yy = p2.y;
  } else {
    xx = p1.x + param * c;
    yy = p1.y + param * d;
  }
  const dx = p.x - xx;
  const dy = p.y - yy;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Go's `(*Point).TruncateFloat32`: both coordinates through float32, in place. */
export function truncateFloat32(p: Point): void {
  p.x = Math.fround(p.x);
  p.y = Math.fround(p.y);
}
