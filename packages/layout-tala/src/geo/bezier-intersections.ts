// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/geo/bezier.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/geo/bezier.go (d2 411e9ce52): `(BezierCurve).Intersections` and what it
// runs, `ComputeIntersections`, `cubicRoots`, `sortSpecial`, `sgn` and `bezierCoeffs` (#1477,
// for d2's `shape.TraceToShapeBorder`). Go's own comments mark two loops of `cubicRoots` that
// return on their first iteration; the port keeps that.
// cspell:ignore Coeffs GTEQ

import { acos, cos, pow } from '../go-math/index.ts';
import type { Point } from './point.ts';
import { PRECISION, precisionCompare } from './precision.ts';
import type { Segment } from './segment.ts';

/** `t` outside [0, 1] (within `PRECISION`) becomes -1, as each loop of `cubicRoots` does. */
function clampRoot(t: number[], i: number): void {
  const ti = t[i] as number;
  if (precisionCompare(ti, 0, PRECISION) < 0 || precisionCompare(ti, 1, PRECISION) > 0) t[i] = -1;
}

/** Go's `sortSpecial`: a bubble sort that moves the -1 roots to the end. */
function sortSpecial(a: number[]): number[] {
  for (;;) {
    let flip = false;
    for (let i = 0; i < a.length - 1; i++) {
      const ai = a[i] as number;
      const ai1 = a[i + 1] as number;
      const ai1GTEQ0 = precisionCompare(ai1, 0, PRECISION) >= 0;
      const aiGTai1 = precisionCompare(ai, ai1, PRECISION) > 0;
      const aiLT0 = precisionCompare(ai, 0, PRECISION) < 0;
      if ((ai1GTEQ0 && aiGTai1) || (aiLT0 && ai1GTEQ0)) {
        flip = true;
        a[i] = ai1;
        a[i + 1] = ai;
      }
    }
    if (!flip) break;
  }
  return a;
}

function sgn(x: number): number {
  return x < 0.0 ? -1 : 1;
}

function bezierCoeffs(p0: number, p1: number, p2: number, p3: number): number[] {
  return [-p0 + 3 * p1 + -3 * p2 + p3, 3 * p0 - 6 * p1 + 3 * p2, -3 * p0 + 3 * p1, p0];
}

/**
 * The linear and quadratic cases of `cubicRoots`, or `undefined` to go on with the cubic. Go's
 * quadratic case clamps only the first root before it returns, inside its loop.
 */
function lowerDegreeRoots(p: readonly number[]): number[] | undefined {
  const [, p1, p2, p3] = p as [number, number, number, number];
  if (precisionCompare(p1, 0, PRECISION) === 0) {
    const t = [-1 * (p3 / p2), -1, -1];
    clampRoot(t, 0);
    return sortSpecial(t);
  }
  let dq = pow(p2, 2) - 4 * p1 * p3;
  if (precisionCompare(dq, 0, PRECISION) >= 0) {
    dq = Math.sqrt(dq);
    const t = [-1 * ((dq + p2) / (2 * p1)), (dq - p2) / (2 * p1), -1];
    clampRoot(t, 0);
    return sortSpecial(t);
  }
  return undefined;
}

/** Go's `cubicRoots`: the roots in [0, 1] of the cubic with coefficients `p`, -1 for none. */
function cubicRoots(p: readonly number[]): number[] {
  if (precisionCompare(p[0] as number, 0, PRECISION) === 0) {
    const roots = lowerDegreeRoots(p);
    if (roots !== undefined) return roots;
  }
  const [a, b, c, d] = p as [number, number, number, number];
  const A = b / a;
  const B = c / a;
  const C = d / a;
  const Q = (3 * B - pow(A, 2)) / 9;
  const R = (9 * A * B - 27 * C - 2 * pow(A, 3)) / 54;
  const D = pow(Q, 3) + pow(R, 2);
  const t = [0, 0, 0];
  if (precisionCompare(D, 0, PRECISION) >= 0) {
    const S = sgn(R + Math.sqrt(D)) * pow(Math.abs(R + Math.sqrt(D)), 1 / 3.0);
    const T = sgn(R - Math.sqrt(D)) * pow(Math.abs(R - Math.sqrt(D)), 1 / 3.0);
    t[0] = -A / 3 + (S + T);
    t[1] = -A / 3 - (S + T) / 2;
    t[2] = -A / 3 - (S + T) / 2;
    const im = Math.abs((Math.sqrt(3) * (S - T)) / 2);
    if (precisionCompare(im, 0, PRECISION) !== 0) {
      t[1] = -1;
      t[2] = -1;
    }
  } else {
    const th = acos(R / Math.sqrt(-pow(Q, 3)));
    t[0] = 2 * Math.sqrt(-Q) * cos(th / 3) - A / 3;
    t[1] = 2 * Math.sqrt(-Q) * cos((th + 2 * Math.PI) / 3) - A / 3;
    t[2] = 2 * Math.sqrt(-Q) * cos((th + 4 * Math.PI) / 3) - A / 3;
  }
  for (let i = 0; i < 3; i++) clampRoot(t, i);
  return sortSpecial(t);
}

/**
 * Go's `geo.ComputeIntersections`: where the cubic Bezier with control points `px`, `py`
 * meets the segment from (`lx[0]`, `ly[0]`) to (`lx[1]`, `ly[1]`). New points.
 */
export function computeIntersections(
  px: readonly number[],
  py: readonly number[],
  lx: readonly number[],
  ly: readonly number[]
): Point[] {
  const [lx0, lx1] = lx as [number, number];
  const [ly0, ly1] = ly as [number, number];
  const out: Point[] = [];
  const A = ly1 - ly0;
  const B = lx0 - lx1;
  const C = lx0 * (ly0 - ly1) + ly0 * (lx1 - lx0);
  const bx = bezierCoeffs(px[0] as number, px[1] as number, px[2] as number, px[3] as number);
  const by = bezierCoeffs(py[0] as number, py[1] as number, py[2] as number, py[3] as number);
  const [bx0, bx1, bx2, bx3] = bx as [number, number, number, number];
  const [by0, by1, by2, by3] = by as [number, number, number, number];
  const r = cubicRoots([
    A * bx0 + B * by0,
    A * bx1 + B * by1,
    A * bx2 + B * by2,
    A * bx3 + B * by3 + C,
  ]);
  for (let i = 0; i < 3; i++) {
    const t = r[i] as number;
    const point = {
      x: bx0 * t * t * t + bx1 * t * t + bx2 * t + bx3,
      y: by0 * t * t * t + by1 * t * t + by2 * t + by3,
    };
    const s = lx1 - lx0 !== 0 ? (point.x - lx0) / (lx1 - lx0) : (point.y - ly0) / (ly1 - ly0);
    const tLT0 = precisionCompare(t, 0, PRECISION) < 0;
    const tGT1 = precisionCompare(t, 1, PRECISION) > 0;
    const sLT0 = precisionCompare(s, 0, PRECISION) < 0;
    const sGT1 = precisionCompare(s, 1, PRECISION) > 0;
    if (!(tLT0 || tGT1 || sLT0 || sGT1)) out.push(point);
  }
  return out;
}

/** Go's `(BezierCurve).Intersections` of a cubic curve through its four points. */
export function bezierIntersections(points: readonly Point[], segment: Segment): Point[] {
  const [p0, p1, p2, p3] = points as [Point, Point, Point, Point];
  return computeIntersections(
    [p0.x, p1.x, p2.x, p3.x],
    [p0.y, p1.y, p2.y, p3.y],
    [segment.start.x, segment.end.x],
    [segment.start.y, segment.end.y]
  );
}
