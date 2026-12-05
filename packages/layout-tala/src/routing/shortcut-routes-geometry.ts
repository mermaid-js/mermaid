// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/shortcut_routes.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/shortcut_routes.go (d2 411e9ce52): the
// route geometry of the shortcut pass: its constants, `shortcutOrthogonal`, `shortcutLength`,
// `shortcutBends`, `shortcutCandidate`, `shortcutPointOnSegment` and `shortcutSegmentsMeet`.

import { newPoint, samePoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { sameRouteDirection } from './edge-simplify.ts';

/** Go's `maxShortcutInput`: more nodes, edges or route points make the pass a no-op. */
export const MAX_SHORTCUT_INPUT = 256;
/** Go's `maxShortcutRoute`: the longest route the pass shortens. */
export const MAX_SHORTCUT_ROUTE = 32;
/** Go's `shortcutEpsilon`. */
export const SHORTCUT_EPSILON = 1e-6;

function finitePoint(p: Point | undefined): p is Point {
  return p !== undefined && Number.isFinite(p.x) && Number.isFinite(p.y);
}

/**
 * Go's `shortcutOrthogonal`: two or more finite points, each leg axis-parallel and not empty,
 * and no U-turn.
 */
export function shortcutOrthogonal(points: readonly (Point | undefined)[]): boolean {
  for (const [i, p] of points.entries()) {
    if (!finitePoint(p)) return false;
    if (i > 0 && !orthogonalLeg(points, i, p)) return false;
  }
  return points.length >= 2;
}

/** The leg into point `i` is axis-parallel, not empty, and no U-turn after the leg before. */
function orthogonalLeg(points: readonly (Point | undefined)[], i: number, p: Point): boolean {
  const previous = points[i - 1] as Point;
  if (samePoint(p, previous) || (p.x !== previous.x && p.y !== previous.y)) return false;
  if (i === 1) return true;
  const first = points[i - 2] as Point;
  // A U-turn is not a harmless collinear vertex.
  return !(
    !sameRouteDirection(first, previous, previous, p) &&
    (first.x === p.x || first.y === p.y)
  );
}

/** Go's `shortcutLength`: the route's Manhattan length. */
export function shortcutLength(points: readonly Point[]): number {
  let length = 0.0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    length += Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
  }
  return length;
}

/** Go's `shortcutBends`: the vertices where the route turns. */
export function shortcutBends(points: readonly Point[]): number {
  let bends = 0;
  for (let i = 2; i < points.length; i++) {
    const a = points[i - 2] as Point;
    const b = points[i - 1] as Point;
    const c = points[i] as Point;
    if ((b.x - a.x) * (c.y - b.y) !== (b.y - a.y) * (c.x - b.x)) bends++;
  }
  return bends;
}

/**
 * Go's `shortcutCandidate`: the route with points start..end replaced by one elbow, the
 * horizontal leg first when `horizontal`, without repeated or collinear points. The kept
 * points are the route's own objects.
 */
export function shortcutCandidate(
  points: readonly Point[],
  start: number,
  end: number,
  horizontal: boolean
): Point[] {
  const from = points[start] as Point;
  const to = points[end] as Point;
  const elbow = horizontal ? newPoint(to.x, from.y) : newPoint(from.x, to.y);
  const raw = [...points.slice(0, start + 1), elbow, ...points.slice(end)];
  const result: Point[] = [];
  for (const p of raw) {
    if (result.length > 0 && samePoint(result[result.length - 1] as Point, p)) continue;
    while (
      result.length >= 2 &&
      sameRouteDirection(
        result[result.length - 2] as Point,
        result[result.length - 1] as Point,
        result[result.length - 1] as Point,
        p
      )
    ) {
      result.pop();
    }
    result.push(p);
  }
  return result;
}

/** Go's `shortcutPointOnSegment`: `p` lies on the axis segment a→b, within epsilon. */
export function shortcutPointOnSegment(p: Point, a: Point, b: Point): boolean {
  return (
    ((a.x === b.x && p.x === a.x) || (a.y === b.y && p.y === a.y)) &&
    p.x >= Math.min(a.x, b.x) - SHORTCUT_EPSILON &&
    p.x <= Math.max(a.x, b.x) + SHORTCUT_EPSILON &&
    p.y >= Math.min(a.y, b.y) - SHORTCUT_EPSILON &&
    p.y <= Math.max(a.y, b.y) + SHORTCUT_EPSILON
  );
}

/**
 * Go's `shortcutSegmentsMeet`: for axis segments, overlapping closed bounding boxes mean
 * contact, collinear overlaps included.
 */
export function shortcutSegmentsMeet(a: Point, b: Point, c: Point, d: Point): boolean {
  return (
    Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)) <=
      Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) &&
    Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y)) <=
      Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y))
  );
}
