// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/geo/bezier.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/geo/bezier.go (d2 411e9ce52): `NewBezierCurve` and `(BezierCurve).At`,
// with the Graphics Gems curve (`newBezierCurveImpl`, `pointAt`) they run. Intersections are
// not ported: no ported code calls them yet.

import { newPoint } from './point.ts';
import type { Point } from './point.ts';

export interface ControlPoint {
  point: { x: number; y: number };
  control: { x: number; y: number };
}

/** Go's `geo.BezierCurve`. */
export interface BezierCurve {
  readonly curve: ControlPoint[];
}

/** Go's `geo.NewBezierCurve`, with `newBezierCurveImpl`'s binomial weights. */
export function newBezierCurve(points: readonly Point[]): BezierCurve {
  const curve: ControlPoint[] = points.map((p) => ({
    point: { x: p.x, y: p.y },
    control: { x: 0, y: 0 },
  }));
  let w = 0;
  for (let i = 0; i < curve.length; i++) {
    if (i === 0) w = 1;
    else if (i === 1) w = curve.length - 1;
    else w *= (curve.length - i) / i;
    const c = curve[i] as ControlPoint;
    c.control.x = c.point.x * w;
    c.control.y = c.point.y * w;
  }
  return { curve };
}

/** Go's `(BezierCurve).At` (`pointAt`): the point at `t`, from 0 to 1. */
export function bezierAt(bc: BezierCurve, t: number): Point {
  const c = bc.curve;
  const first = c[0] as ControlPoint;
  first.point = { x: first.control.x, y: first.control.y };
  let u = t;
  for (let i = 1; i < c.length; i++) {
    const p = c[i] as ControlPoint;
    p.point = { x: p.control.x * u, y: p.control.y * u };
    u *= t;
  }
  const t1 = 1 - t;
  let tt = t1;
  const last = (c[c.length - 1] as ControlPoint).point;
  const p = { x: last.x, y: last.y };
  for (let i = c.length - 2; i >= 0; i--) {
    const ci = (c[i] as ControlPoint).point;
    p.x += ci.x * tt;
    p.y += ci.y * tt;
    tt *= t1;
  }
  return newPoint(p.x, p.y);
}
