// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/svg/path.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/svg/path.go (d2 411e9ce52): `SvgPathContext` as d2's shapes draw their
// outlines with it, `NewSVGPathContext`, `Relative`, `Absolute`, `StartAt`, `Z`, `L`, `C`, `H`
// and `V`, with `chopPrecision` (#1477). Only the perimeter (`Path`) is kept: TALA reads a
// shape's outline only through `Perimeter()`, in `shape.TraceToShapeBorder`. The SVG text
// (`Commands`, `PathData`) and the typed commands (`PathCommands`) are left out; nothing in the
// engine draws.
// cspell:ignore chop Intersectable intersectable

import type { Intersectable } from '../geo/intersectable.ts';
import { copyPoint, newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { round } from '../go-math/index.ts';
import { GoPanic } from '../go-runtime/panic.ts';

/** Go's `svg.SvgPathContext`, without its SVG text and typed commands. */
export interface SvgPathContext {
  readonly path: Intersectable[];
  start: Point | undefined;
  current: Point | undefined;
  readonly topLeft: Point;
  readonly scaleX: number;
  readonly scaleY: number;
}

/**
 * Go's `chopPrecision`: through float32 at four decimals, then rounded to a whole number, as
 * Go's expression does (`math.Round` takes the quotient). A zero result is +0.
 */
export function chopPrecision(f: number): number {
  const result = round(Math.fround(f * 10000) / 10000);
  return result === 0 ? 0 : result;
}

/** Go's `svg.NewSVGPathContext`: keeps a copy of the top left. */
export function newSVGPathContext(tl: Point, sx: number, sy: number): SvgPathContext {
  return {
    path: [],
    start: undefined,
    current: undefined,
    topLeft: copyPoint(tl),
    scaleX: sx,
    scaleY: sy,
  };
}

/** Go's `Relative`. */
export function relative(c: SvgPathContext, base: Point, dx: number, dy: number): Point {
  return newPoint(chopPrecision(base.x + c.scaleX * dx), chopPrecision(base.y + c.scaleY * dy));
}

/** Go's `Absolute`. */
export function absolute(c: SvgPathContext, x: number, y: number): Point {
  return relative(c, c.topLeft, x, y);
}

function currentOf(c: SvgPathContext): Point {
  if (c.current === undefined) throw new GoPanic('TALA SVG path drawn before StartAt');
  return c.current;
}

/** Go's `StartAt`. */
export function startAt(c: SvgPathContext, p: Point): void {
  c.start = p;
  c.current = copyPoint(p);
}

/** Go's `Z`: the segment back to the start. */
export function closePath(c: SvgPathContext): void {
  const start = c.start;
  if (start === undefined) throw new GoPanic('TALA SVG path closed before StartAt');
  c.path.push({
    kind: 'segment',
    segment: { start: copyPoint(currentOf(c)), end: copyPoint(start) },
  });
  c.current = copyPoint(start);
}

/** Go's `L`. */
export function lineTo(c: SvgPathContext, isLowerCase: boolean, x: number, y: number): void {
  const current = currentOf(c);
  const endPoint = isLowerCase ? relative(c, current, x, y) : absolute(c, x, y);
  c.path.push({ kind: 'segment', segment: { start: copyPoint(current), end: endPoint } });
  c.current = copyPoint(endPoint);
}

/** Go's `C`: a cubic Bezier piece. */
export function curveTo(
  c: SvgPathContext,
  isLowerCase: boolean,
  ...args: [number, number, number, number, number, number]
): void {
  const current = currentOf(c);
  const p = (x: number, y: number): Point =>
    isLowerCase ? relative(c, current, x, y) : absolute(c, x, y);
  const [x1, y1, x2, y2, x3, y3] = args;
  const points = [copyPoint(current), p(x1, y1), p(x2, y2), p(x3, y3)];
  c.path.push({ kind: 'bezier', points });
  c.current = copyPoint(points[3] as Point);
}

/** Go's `H`. */
export function horizontalTo(c: SvgPathContext, isLowerCase: boolean, x: number): void {
  const current = currentOf(c);
  let endPoint: Point;
  if (isLowerCase) endPoint = relative(c, current, x, 0);
  else {
    endPoint = absolute(c, x, 0);
    endPoint.y = current.y;
  }
  c.path.push({
    kind: 'segment',
    segment: { start: copyPoint(current), end: copyPoint(endPoint) },
  });
  c.current = copyPoint(endPoint);
}

/** Go's `V`. */
export function verticalTo(c: SvgPathContext, isLowerCase: boolean, y: number): void {
  const current = currentOf(c);
  let endPoint: Point;
  if (isLowerCase) endPoint = relative(c, current, 0, y);
  else {
    endPoint = absolute(c, 0, y);
    endPoint.x = current.x;
  }
  c.path.push({ kind: 'segment', segment: { start: copyPoint(current), end: endPoint } });
  c.current = copyPoint(endPoint);
}
