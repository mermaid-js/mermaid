// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/geo/route.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/geo/route.go, `EuclideanDistance` of lib/geo/math.go and
// `(*Point).Interpolate` of lib/geo/point.go (d2 411e9ce52).

import { newPoint } from './point.ts';
import type { Point } from './point.ts';

/** Go's `geo.EuclideanDistance`: exact for a horizontal or vertical pair. */
export function euclideanDistance(x1: number, y1: number, x2: number, y2: number): number {
  if (x1 === x2) return Math.abs(y1 - y2);
  if (y1 === y2) return Math.abs(x1 - x2);
  return Math.sqrt((x1 - x2) * (x1 - x2) + (y1 - y2) * (y1 - y2));
}

/** Go's `(*Point).Interpolate`: the point `t` of the way from `a` to `b`. */
export function interpolate(a: Point, b: Point, t: number): Point {
  return newPoint(a.x * (1.0 - t) + b.x * t, a.y * (1.0 - t) + b.y * t);
}

/** Go's `Route.Length`. */
export function routeLength(route: readonly Point[]): number {
  let length = 0;
  for (let i = 0; i < route.length - 1; i++) {
    const a = route[i] as Point;
    const b = route[i + 1] as Point;
    length += euclideanDistance(a.x, a.y, b.x, b.y);
  }
  return length;
}

/**
 * Go's `Route.GetPointAtDistance`: the point `distance` along the route and the index of the
 * segment it is on. A distance past the end continues along the last segment. The route has
 * two points or more.
 */
export function pointAtDistance(
  route: readonly Point[],
  distance: number
): { point: Point; index: number } {
  let remaining = distance;
  let curr = route[0] as Point;
  let next = route[1] as Point;
  let length = 0;
  for (let i = 0; i < route.length - 1; i++) {
    curr = route[i] as Point;
    next = route[i + 1] as Point;
    length = euclideanDistance(curr.x, curr.y, next.x, next.y);
    if (remaining <= length) {
      return { point: interpolate(curr, next, remaining / length), index: i };
    }
    remaining -= length;
  }
  return { point: interpolate(curr, next, 1 + remaining / length), index: route.length - 2 };
}
