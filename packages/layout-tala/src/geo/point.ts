// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/geo/point.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/geo/point.go (d2 411e9ce52): the point record and the helpers the port
// uses so far. Later tickets add the functions their stages call, each from this Go file.

import { truncateDecimals } from './precision.ts';

/**
 * Go's `*geo.Point`. A point is a mutable object and Go shares pointers to it, so the port
 * shares the object where Go shares the pointer and copies where Go calls `Copy`.
 */
export interface Point {
  x: number;
  y: number;
}

/** Go's `geo.NewPoint`. */
export function newPoint(x: number, y: number): Point {
  return { x, y };
}

/** Go's `(*Point).Copy`. */
export function copyPoint(point: Point): Point {
  return { x: point.x, y: point.y };
}

/** Go's `(*Point).Transpose`: swaps `x` and `y` in place. */
export function transposePoint(point: Point | undefined): void {
  if (point === undefined) return;
  const { x } = point;
  point.x = point.y;
  point.y = x;
}

/** Go's `geo.RelativePoint`: a point as fractions of a box's width and height. */
export interface RelativePoint {
  readonly xPercentage: number;
  readonly yPercentage: number;
}

/**
 * Go's `geo.NewRelativePoint`: both fractions cut to three decimals, as D2 does so that
 * machines that round Bezier points differently agree.
 */
export function newRelativePoint(xPercentage: number, yPercentage: number): RelativePoint {
  return { xPercentage: truncateDecimals(xPercentage), yPercentage: truncateDecimals(yPercentage) };
}

/** Go's `==` on two `geo.Point` values (`*p == *q`): the same coordinates. */
export function samePoint(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}
