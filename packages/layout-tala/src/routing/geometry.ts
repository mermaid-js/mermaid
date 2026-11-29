// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/geometry.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/geometry.go (d2 411e9ce52): routing's
// own segment tests. `segmentIntersectsBox` here is routing's, with the `math.Min`/`math.Max`
// broad phase; layoutgraph has another one (node-routing.ts) that nodes use.

import type { Box } from '../geo/box.ts';
import type { Point } from '../geo/point.ts';
import { clipsBox } from '../layoutgraph/node-geometry.ts';
import { segmentsIntersect } from '../quality/labels.ts';

/** Go's routing `segmentIntersectsBox`: the segment crosses the closed box. */
export function segmentIntersectsBox(
  first: Point | undefined,
  second: Point | undefined,
  box: Box | undefined
): boolean {
  if (first === undefined || second === undefined || box?.topLeft === undefined) return false;
  const t = box.topLeft;
  const left = Math.min(t.x, t.x + box.width);
  const right = Math.max(t.x, t.x + box.width);
  const top = Math.min(t.y, t.y + box.height);
  const bottom = Math.max(t.y, t.y + box.height);
  if (
    Math.max(first.x, second.x) < left ||
    right < Math.min(first.x, second.x) ||
    Math.max(first.y, second.y) < top ||
    bottom < Math.min(first.y, second.y)
  ) {
    return false;
  }
  const contains = (p: Point) => left <= p.x && p.x <= right && top <= p.y && p.y <= bottom;
  if (contains(first) || contains(second)) return true;
  return clipsBox(first, second, { left, right, top, bottom });
}

/**
 * Go's routing `orientation` (named apart from layoutgraph's node `orientation`): positive for
 * a clockwise turn, negative for counter-clockwise.
 */
export function turnOrientation(first: Point, second: Point, third: Point): number {
  const firstSecondX = second.x - first.x;
  const firstSecondY = second.y - first.y;
  const firstThirdX = third.x - first.x;
  const firstThirdY = third.y - first.y;
  return firstSecondY * firstThirdX - firstSecondX * firstThirdY;
}

/**
 * Go's `intersects`: the closed segments share a point. Go's quality package has the same test
 * as `segmentsIntersect`, on the same turn test; the port keeps one.
 */
export function intersects(
  firstStart: Point,
  firstEnd: Point,
  secondStart: Point,
  secondEnd: Point
): boolean {
  return segmentsIntersect(firstStart, firstEnd, secondStart, secondEnd);
}
