// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/geo/point.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/geo/point.go and box.go (d2 411e9ce52): `IntersectionPoint` and
// `(*Box).Intersections`, which route search's straight-line fallback (#1475) uses to end a
// line at a node's border.
// cspell:ignore uvdx uvdy

import { round } from '../go-math/index.ts';
import type { Box } from './box.ts';
import { newPoint } from './point.ts';
import type { Point } from './point.ts';
import type { Segment } from './segment.ts';

/**
 * Go's `IntersectionPoint`: where segments u and v meet, rounded along u to whole units;
 * `undefined` for parallel lines or a meeting outside either segment.
 */
export function intersectionPoint(u0: Point, u1: Point, v0: Point, v1: Point): Point | undefined {
  const udx = u1.x - u0.x;
  const vdx = v1.x - v0.x;
  const uvdx = v0.x - u0.x;
  const udy = u1.y - u0.y;
  const vdy = v1.y - v0.y;
  const uvdy = v0.y - u0.y;
  const denom = udy * vdx - udx * vdy;
  if (denom === 0) return undefined;
  const s = (vdx * uvdy - vdy * uvdx) / denom;
  const t = (udx * uvdy - udy * uvdx) / denom;
  if (s < 0 || s > 1 || t < 0 || t > 1) return undefined;
  return newPoint(u0.x + round(s * udx), u0.y + round(s * udy));
}

/** Go's `(*Box).Intersections`: where the segment crosses the top, right, bottom and left side. */
export function boxIntersections(b: Box, s: Segment): Point[] {
  const tl = b.topLeft as Point;
  const tr = newPoint(tl.x + b.width, tl.y);
  const br = newPoint(tr.x, tr.y + b.height);
  const bl = newPoint(tl.x, br.y);
  const points: Point[] = [];
  for (const [from, to] of [
    [tl, tr],
    [tr, br],
    [br, bl],
    [bl, tl],
  ] as const) {
    const p = intersectionPoint(s.start, s.end, from, to);
    if (p !== undefined) points.push(p);
  }
  return points;
}
