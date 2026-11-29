// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/shortcut_routes.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/shortcut_routes.go (d2 411e9ce52): what
// makes a shortened route safe: `shortcutGeometrySafe` against walls, labels and other routes,
// and `shortcutContactsPreserved` with `shortcutThroughRays`, which keep every contact with
// another route one that the old route had.

import type { Box } from '../geo/box.ts';
import { newPoint, samePoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { orthogonalSegmentEntersNode } from './edge-simplify.ts';
import { channelCoordinate } from './nudge-channels.ts';
import { changedRouteIsClear } from './port-interior-balance.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';
import { shortcutParallelClearance, shortcutWallClearance } from './shortcut-routes-clearance.ts';
import {
  SHORTCUT_EPSILON,
  shortcutLength,
  shortcutPointOnSegment,
  shortcutSegmentsMeet,
} from './shortcut-routes-geometry.ts';
import { SEGMENT_SPACING_BUFFER } from './tuning.ts';

/** Go's `&layoutgraph.Node{Box: box}`: a bare node for the box test. */
function boxNode(box: Box): Node {
  const node = newNode(0, box.width, box.height);
  node.topLeft = box.topLeft;
  return node;
}

function legUnchanged(a: Point, b: Point, before: readonly Point[], guard: RouteWorkGuard) {
  let unchanged = false;
  for (let j = 1; j < before.length; j++) {
    guard.step();
    unchanged =
      unchanged || (samePoint(a, before[j - 1] as Point) && samePoint(b, before[j] as Point));
  }
  return unchanged;
}

/** The shortest a changed leg may be: 40, or the old port approach's length at an end. */
function minimumLegLength(before: readonly Point[], i: number, count: number): number {
  let minimum = SEGMENT_SPACING_BUFFER;
  if (i === 1) minimum = Math.min(minimum, shortcutLength(before.slice(0, 2)));
  if (i === count - 1) minimum = Math.min(minimum, shortcutLength(before.slice(-2)));
  return minimum;
}

function meetsLaterLeg(points: readonly Point[], i: number, guard: RouteWorkGuard): boolean {
  const a = points[i - 1] as Point;
  const b = points[i] as Point;
  for (let j = i + 2; j < points.length; j++) {
    guard.step();
    if (shortcutSegmentsMeet(a, b, points[j - 1] as Point, points[j] as Point)) return true;
  }
  return false;
}

function entersLabel(a: Point, b: Point, labels: readonly Box[], guard: RouteWorkGuard) {
  for (const box of labels) {
    guard.step();
    if (orthogonalSegmentEntersNode(boxNode(box), a, b)) return true;
  }
  return false;
}

/** One leg of the new route: long enough, not touching a later leg, clear of labels and walls. */
function legSafe(
  g: Graph,
  e: Edge,
  points: readonly Point[],
  labels: readonly Box[],
  i: number,
  guard: RouteWorkGuard
): boolean {
  const a = points[i - 1] as Point;
  const b = points[i] as Point;
  const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
  const unchanged = legUnchanged(a, b, e.points, guard);
  const minimum = minimumLegLength(e.points, i, points.length);
  if (!unchanged && length + SHORTCUT_EPSILON < minimum) return false;
  if (meetsLaterLeg(points, i, guard)) return false;
  if (unchanged) return true;
  if (entersLabel(a, b, labels, guard)) return false;
  if (!shortcutWallClearance(g, e.points, a, b, guard)) return false;
  return shortcutParallelClearance(g, e, a, b, guard);
}

/**
 * Go's `shortcutGeometrySafe`: the new route of `e` is checked against each wall, label and
 * other route. A caller that moves a port checks its face and marker itself.
 */
export function shortcutGeometrySafe(
  g: Graph,
  e: Edge,
  points: readonly Point[],
  labels: readonly Box[],
  fixedPorts: boolean,
  guard: RouteWorkGuard
): boolean {
  const candidate: Edge = { ...e, points: [...points] };
  if (!changedRouteIsClear(g, candidate, e.points, fixedPorts, guard)) return false;
  for (let i = 1; i < points.length; i++) {
    if (!legSafe(g, e, points, labels, i, guard)) return false;
  }
  for (const other of g.edges) {
    if (other === e) continue;
    if (!shortcutContactsPreserved(e.points, points, other.points, guard)) return false;
  }
  return true;
}

/**
 * A crossing contact of a new leg with another route's leg: the point must lie on the old
 * route, and may be a through-crossing only where the old route crossed there too.
 */
function crossingContactPreserved(
  routes: { before: readonly Point[]; after: readonly Point[]; other: readonly Point[] },
  a: Point,
  c: Point,
  horizontalLeg: boolean,
  guard: RouteWorkGuard
): boolean {
  const { before, after, other } = routes;
  const p = horizontalLeg ? newPoint(c.x, a.y) : newPoint(a.x, c.y);
  let covered = false;
  for (let k = 1; k < before.length; k++) {
    guard.step();
    covered = covered || shortcutPointOnSegment(p, before[k - 1] as Point, before[k] as Point);
  }
  const [oldH, oldV] = shortcutThroughRays(before, p, guard);
  const [newH, newV] = shortcutThroughRays(after, p, guard);
  const [otherH, otherV] = shortcutThroughRays(other, p, guard);
  const newCrossing = (newH && otherV) || (newV && otherH);
  const oldCrossing = (oldH && otherV) || (oldV && otherH);
  return covered && !(newCrossing && !oldCrossing);
}

/** How far from `cursor` the old route's legs at `position` cover the line, and whether any does. */
function coverFrom(
  before: readonly Point[],
  cursor: number,
  position: number,
  horizontal: boolean,
  guard: RouteWorkGuard
): [next: number, containsPoint: boolean] {
  let next = cursor;
  let containsPoint = false;
  for (let k = 1; k < before.length; k++) {
    guard.step();
    const u = before[k - 1] as Point;
    const v = before[k] as Point;
    if (
      (horizontal && (u.y !== position || v.y !== position)) ||
      (!horizontal && (u.x !== position || v.x !== position))
    ) {
      continue;
    }
    const left = Math.min(channelCoordinate(u, horizontal), channelCoordinate(v, horizontal));
    const right = Math.max(channelCoordinate(u, horizontal), channelCoordinate(v, horizontal));
    if (left <= cursor + SHORTCUT_EPSILON && right >= cursor - SHORTCUT_EPSILON) {
      containsPoint = true;
      next = Math.max(next, right);
    }
  }
  return [next, containsPoint];
}

/**
 * A collinear contact: the shared interval must be covered by old collinear geometry. Extends
 * the covered prefix without sorting or changing the old route.
 */
function sharedIntervalCovered(
  before: readonly Point[],
  a: Point,
  b: Point,
  c: Point,
  d: Point,
  guard: RouteWorkGuard
): boolean {
  const horizontal = a.y === b.y;
  const position = horizontal ? a.y : a.x;
  const ca = channelCoordinate(a, horizontal);
  const cb = channelCoordinate(b, horizontal);
  const cc = channelCoordinate(c, horizontal);
  const cd = channelCoordinate(d, horizontal);
  const lo = Math.max(Math.min(ca, cb), Math.min(cc, cd));
  const hi = Math.min(Math.max(ca, cb), Math.max(cc, cd));
  let cursor = lo;
  for (;;) {
    const [next, containsPoint] = coverFrom(before, cursor, position, horizontal, guard);
    if (containsPoint && next >= hi - SHORTCUT_EPSILON) return true;
    if (next <= cursor + SHORTCUT_EPSILON) return false;
    cursor = next;
  }
}

/**
 * Go's `shortcutContactsPreserved`: compares the contacts' geometry, not segment indices,
 * which fewer bends renumber. A new point contact lies on the old route; a new shared interval
 * is covered by old collinear geometry.
 */
export function shortcutContactsPreserved(
  before: readonly Point[],
  after: readonly Point[],
  other: readonly Point[],
  guard: RouteWorkGuard
): boolean {
  for (let i = 1; i < after.length; i++) {
    for (let j = 1; j < other.length; j++) {
      guard.step();
      if (!contactPreserved({ before, after, other }, i, j, guard)) return false;
    }
  }
  return true;
}

/** Leg `i` of the new route and leg `j` of the other keep any contact the old route had. */
function contactPreserved(
  routes: { before: readonly Point[]; after: readonly Point[]; other: readonly Point[] },
  i: number,
  j: number,
  guard: RouteWorkGuard
): boolean {
  const a = routes.after[i - 1] as Point;
  const b = routes.after[i] as Point;
  const c = routes.other[j - 1] as Point;
  const d = routes.other[j] as Point;
  if (!shortcutSegmentsMeet(a, b, c, d)) return true;
  if ((a.x === b.x) !== (c.x === d.x)) {
    return crossingContactPreserved(routes, a, c, a.y === b.y, guard);
  }
  return sharedIntervalCovered(routes.before, a, b, c, d, guard);
}

/**
 * Go's `shortcutThroughRays`: whether the whole route passes through `p` horizontally and
 * vertically. Joining the two rays at `p` ignores harmless collinear subdivisions.
 */
export function shortcutThroughRays(
  points: readonly Point[],
  p: Point,
  guard: RouteWorkGuard
): [horizontal: boolean, vertical: boolean] {
  let left = false;
  let right = false;
  let above = false;
  let below = false;
  for (let i = 1; i < points.length; i++) {
    guard.step();
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    if (!shortcutPointOnSegment(p, a, b)) continue;
    if (a.y === b.y) {
      left = left || Math.min(a.x, b.x) < p.x;
      right = right || Math.max(a.x, b.x) > p.x;
    } else {
      above = above || Math.min(a.y, b.y) < p.y;
      below = below || Math.max(a.y, b.y) > p.y;
    }
  }
  return [left && right, above && below];
}
