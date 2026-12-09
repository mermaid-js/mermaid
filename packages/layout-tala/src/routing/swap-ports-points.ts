// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/swap_ports.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/swap_ports.go (d2 411e9ce52): the
// point and route helpers of port swapping (`pointsAt`, `swapCoordinate`, `swapPoints`,
// `doesNotPassThroughNodesGuarded`, `canSwapPorts`, the route shape tests `isUShaped`,
// `isSShaped`, `isLShaped` and their edge forms, and the guarded route edits
// `copyEdgePointsGuarded`, `insertEdgePointGuarded`, `removeEdgePointsGuarded`). The stage is
// in swap-ports.ts.

import type { Box } from '../geo/box.ts';
import { isVertical } from '../geo/orientation-methods.ts';
import type { Orientation } from '../geo/orientation.ts';
import { copyPoint, newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { isDescendantOf } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import { arrowheadTo } from '../layoutgraph/node-placement-access.ts';
import { RoutingError } from './errors.ts';
import { segmentIntersectsBox } from './geometry.ts';
import type { PointMap } from './ovg.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';
import { PATH_NODE_PROXIMITY_FLOOR } from './tuning.ts';

/** Go's `map[geo.Point][]*layoutgraph.Edge` of port swapping: the edges at each port. */
export type PortToEdges = PointMap<Edge[]>;

/** Go's `pointsAt`: the points of the two segments that start at `n`, from `n` out. */
export function pointsAt(e: Edge, n: Node): [Point, Point, Point] {
  const ps = e.points;
  if (e.from === n) return [ps[0] as Point, ps[1] as Point, ps[2] as Point];
  const last = ps.length - 1;
  return [ps[last] as Point, ps[last - 1] as Point, ps[last - 2] as Point];
}

/** Go's `swapCoordinate`: swaps x when `o` is vertical, y otherwise. */
export function swapCoordinate(p: Point, q: Point, o: Orientation): void {
  if (isVertical(o)) [p.x, q.x] = [q.x, p.x];
  else [p.y, q.y] = [q.y, p.y];
}

/** Go's `swapPoints`: swaps both coordinates. */
export function swapPoints(p1: Point, p2: Point): void {
  [p1.x, p2.x] = [p2.x, p1.x];
  [p1.y, p2.y] = [p2.y, p1.y];
}

function isExcluded(node: Node, ns: readonly Node[], guard: RouteWorkGuard): boolean {
  for (const n of ns) {
    guard.step();
    if (node === n || isDescendantOf(n, node)) return true;
  }
  return false;
}

/**
 * Go's `doesNotPassThroughNodesGuarded`: neither segment `p` = (p1, p2) nor `q` = (q1, q2)
 * meets a node of `g`, padded by twice the proximity floor, other than `ns` and their
 * ancestors. Go's four point parameters are two pairs here.
 */
export function doesNotPassThroughNodesGuarded(
  g: Graph,
  ns: readonly Node[],
  [p1, p2]: readonly [Point, Point],
  [q1, q2]: readonly [Point, Point],
  guard: RouteWorkGuard
): boolean {
  for (const node of g.nodes) {
    guard.step();
    if (isExcluded(node, ns, guard)) continue;
    const pad = 2 * PATH_NODE_PROXIMITY_FLOOR;
    const topLeft = node.topLeft as Point;
    const paddedBox: Box = {
      topLeft: newPoint(topLeft.x - pad, topLeft.y - pad),
      width: node.width + pad * 2,
      height: node.height + pad * 2,
    };
    if (segmentIntersectsBox(p1, p2, paddedBox) || segmentIntersectsBox(q1, q2, paddedBox)) {
      return false;
    }
  }
  return true;
}

/**
 * Go's `canSwapPorts`: each port has one edge, or both edges have the same arrowhead at `n`.
 */
export function canSwapPorts(e1: Edge, e2: Edge, n: Node, portToEdges: PortToEdges): boolean {
  const [p1] = pointsAt(e1, n);
  const [p2] = pointsAt(e2, n);
  if (portToEdges.get(p1)?.length === 1 && portToEdges.get(p2)?.length === 1) return true;
  return arrowheadTo(e1, n) === arrowheadTo(e2, n);
}

/** Go's `geo.Sign`. */
function sign(i: number): number {
  if (i < 0) return -1;
  if (i > 0) return 1;
  return 0;
}

/** Go's `isUShaped`: four points whose end segments point the same way. */
export function isUShaped(ps: readonly Point[]): boolean {
  if (ps.length !== 4) return false;
  const [p0, p1, p2, p3] = ps as [Point, Point, Point, Point];
  if (p0.x === p1.x) {
    const sameDirection = sign(p0.y - p1.y) === sign(p3.y - p2.y);
    return sameDirection && p1.y === p2.y;
  }
  const sameDirection = sign(p0.x - p1.x) === sign(p3.x - p2.x);
  return sameDirection && p1.x === p2.x;
}

/** Go's `isSShaped`: four points that are not a U. */
export function isSShaped(ps: readonly Point[]): boolean {
  return ps.length === 4 && !isUShaped(ps);
}

/** Go's `isLShaped`: three points with one bend. */
export function isLShaped(ps: readonly Point[]): boolean {
  if (ps.length !== 3) return false;
  const [p0, p1, p2] = ps as [Point, Point, Point];
  const vertical = p0.x === p1.x;
  const horizontal = p1.y === p2.y;
  return (vertical && horizontal) || (!vertical && !horizontal);
}

/** Go's `isEdgeUShaped`. */
export function isEdgeUShaped(e: Edge): boolean {
  return isUShaped(e.points);
}

/** Go's `isEdgeSShaped`. */
export function isEdgeSShaped(e: Edge): boolean {
  return isSShaped(e.points);
}

/** Go's `isEdgeLShaped`. */
export function isEdgeLShaped(e: Edge): boolean {
  return isLShaped(e.points);
}

/** Go's `copyEdgePointsGuarded`: a copy of each point, one step each. */
export function copyEdgePointsGuarded(edge: Edge, guard: RouteWorkGuard): Point[] {
  const points: Point[] = [];
  for (const point of edge.points) {
    guard.step();
    points.push(copyPoint(point));
  }
  return points;
}

/** Go's `insertEdgePointGuarded`: a new route with `point` at `index`. */
export function insertEdgePointGuarded(
  edge: Edge,
  point: Point,
  index: number,
  guard: RouteWorkGuard
): void {
  if (index < 0 || index > edge.points.length) {
    throw new RoutingError(
      `TALA ${guard.location} route insertion index ${index} is out of bounds`
    );
  }
  const points: Point[] = [];
  edge.points.forEach((existing, pointIndex) => {
    guard.step();
    if (pointIndex === index) points.push(point);
    points.push(existing);
  });
  if (index === edge.points.length) points.push(point);
  edge.points = points;
}

/** Go's `removeEdgePointsGuarded`: a new route without the points at `indices`. */
export function removeEdgePointsGuarded(
  edge: Edge,
  guard: RouteWorkGuard,
  ...indices: number[]
): void {
  if (edge.points.length - indices.length < 0) {
    throw new RoutingError(`TALA ${guard.location} route removal count exceeds route length`);
  }
  const points: Point[] = [];
  edge.points.forEach((point, pointIndex) => {
    guard.step();
    for (const removeIndex of indices) {
      guard.step();
      if (pointIndex === removeIndex) return;
    }
    points.push(point);
  });
  edge.points = points;
}
