// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/route_directions.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/route_directions.go (d2 411e9ce52):
// whether a directed route runs against a segment on the same line (`hasOpposingSegment`,
// a method of the router in Go, here a function of the router's direction index).

import type { OVGNode } from './ovg-node.ts';
import type { Route } from './route.ts';
import type { WorkBudget } from './work.ts';

/** Go's `directedInterval`: a segment of a route along its line, in the route's direction. */
export interface DirectedInterval {
  readonly from: number;
  readonly to: number;
}

/**
 * Go's `routeDirectionIndex`: a route's segments by line. Go keys it by `routeAxis`
 * (coordinate, vertical); the port keeps horizontal and vertical lines in two maps.
 */
export interface RouteDirectionIndex {
  readonly horizontal: Map<number, DirectedInterval[]>;
  readonly vertical: Map<number, DirectedInterval[]>;
}

function push(lines: Map<number, DirectedInterval[]>, at: number, from: number, to: number): void {
  const line = lines.get(at);
  if (line === undefined) lines.set(at, [{ from, to }]);
  else line.push({ from, to });
}

/** The index of a route: every segment but the last, which enters the target's center. */
function indexRoute(route: Route, guard: WorkBudget): RouteDirectionIndex {
  const index: RouteDirectionIndex = { horizontal: new Map(), vertical: new Map() };
  for (let i = 0; i < route.ovgNodes.length - 2; i++) {
    guard.step();
    const a = (route.ovgNodes[i] as OVGNode).point;
    const b = (route.ovgNodes[i + 1] as OVGNode).point;
    if (a.y === b.y && a.x !== b.x) push(index.horizontal, a.y, a.x, b.x);
    else if (a.x === b.x && a.y !== b.y) push(index.vertical, a.x, a.y, b.y);
  }
  return index;
}

/**
 * Go's `(directedInterval).opposes`: whether the scan stops at this segment, and whether the
 * segment `from`-`to` runs against it. Leaving the segment at one of its ends stops the scan
 * without opposing it.
 */
export function opposes(
  segment: DirectedInterval,
  from: number,
  to: number
): { stop: boolean; opposing: boolean } {
  const lo = Math.min(segment.from, segment.to);
  const hi = Math.max(segment.from, segment.to);
  if (Math.max(from, to) < lo || hi < Math.min(from, to)) return { stop: false, opposing: false };
  if (
    ((from === lo || from === hi) && (to < lo || to > hi)) ||
    ((to === lo || to === hi) && (from < lo || from > hi))
  ) {
    return { stop: true, opposing: false };
  }
  const opposing =
    (segment.to > segment.from && to < from) || (segment.to < segment.from && to > from);
  return { stop: opposing, opposing };
}

/**
 * Go's `(*ovgEdgeRouter).hasOpposingSegment`: the directed `route` has a segment on the line
 * of `from`-`to` that runs the other way. `indexes` is the router's `routeDirections`.
 */
export function hasOpposingSegment(
  indexes: Map<Route, RouteDirectionIndex>,
  route: Route,
  from: OVGNode,
  to: OVGNode,
  guard: WorkBudget
): boolean {
  let index = indexes.get(route);
  if (index === undefined) {
    index = indexRoute(route, guard);
    indexes.set(route, index);
  }
  let segments = index.horizontal.get(from.point.y);
  let a = from.point.x;
  let b = to.point.x;
  if (from.point.y !== to.point.y) {
    if (from.point.x !== to.point.x) return false;
    segments = index.vertical.get(from.point.x);
    a = from.point.y;
    b = to.point.y;
  }
  for (const segment of segments ?? []) {
    guard.step();
    const { stop, opposing } = opposes(segment, a, b);
    if (stop) return opposing;
  }
  return false;
}
