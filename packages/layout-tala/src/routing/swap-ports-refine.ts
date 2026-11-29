// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/swap_ports.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/swap_ports.go (d2 411e9ce52): what
// `swapEdgesOnAdjacentSides` tries on a route it split (`refineEdgeGuarded`,
// `occupiedPortsGuarded`, `makeStraightLineGuarded`, `sToLShapedBendPoint`).

import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { isBetweenTableColumns } from '../layoutgraph/edge-arrows.ts';
import { isTreeEdge } from '../layoutgraph/edge-swap-ports.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import { sourcePort, targetPort } from '../layoutgraph/routing-access.ts';
import { PointMap } from './ovg.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';
import {
  doesNotPassThroughNodesGuarded,
  insertEdgePointGuarded,
  isEdgeLShaped,
  isEdgeSShaped,
  isEdgeUShaped,
  isSShaped,
  removeEdgePointsGuarded,
} from './swap-ports-points.ts';
import { tunnelRangesBetweenGuarded } from './tunnel.ts';
import { PATH_NODE_PROXIMITY_FLOOR } from './tuning.ts';

/** Go's `map[geo.Point]struct{}` of occupied ports, with its points in first-seen order. */
interface PortSet {
  readonly has: PointMap<true>;
  readonly points: Point[];
}

function addPort(set: PortSet, port: Point): void {
  if (set.has.get(port) !== undefined) return;
  set.has.set(port, true);
  set.points.push(port);
}

/** Go's `occupiedPortsGuarded`: the port of each edge at `n`. */
function occupiedPortsGuarded(n: Node, guard: RouteWorkGuard): PortSet {
  const ports: PortSet = { has: new PointMap(), points: [] };
  for (const e of n.edges) {
    guard.step();
    // Go dereferences the port; a route without points is a panic there and here.
    addPort(ports, (e.from === n ? sourcePort(e) : targetPort(e)) as Point);
  }
  return ports;
}

/**
 * Go's `sToLShapedBendPoint`: the bend that turns the S of the first four points into an L.
 */
function sToLShapedBendPoint(ps: readonly Point[]): Point {
  const [p0, p1, , p3] = ps as [Point, Point, Point, Point];
  if (p0.x === p1.x) return newPoint(p1.x, p3.y);
  return newPoint(p3.x, p1.y);
}

/**
 * Go's `makeStraightLineGuarded`: makes `e` a straight line through a tunnel between its
 * nodes, at the first free pair of ports one proximity floor in from a tunnel's ends.
 */
function makeStraightLineGuarded(
  g: Graph,
  e: Edge,
  occupiedPorts: PortSet,
  guard: RouteWorkGuard
): boolean {
  const fromPort = sourcePort(e) as Point;
  const toPort = targetPort(e) as Point;
  const step = PATH_NODE_PROXIMITY_FLOOR;
  const { ranges, visibleHorizontally } = tunnelRangesBetweenGuarded(g, e.from, e.to, false, guard);
  for (const r of ranges ?? []) {
    guard.step();
    // Avoid edges aligned with the node boundaries.
    for (let v = r.start + step; v <= r.end - step; v += step) {
      guard.step();
      const line = freeLine(fromPort, toPort, v, visibleHorizontally, occupiedPorts);
      if (line === undefined) continue;
      // The ports are free and the tunnel holds no node between: a straight line.
      e.points = line;
      return true;
    }
  }
  return false;
}

/** The straight line at `v` between the two ports' sides, unless one of its ports is taken. */
function freeLine(
  fromPort: Point,
  toPort: Point,
  v: number,
  visibleHorizontally: boolean,
  occupiedPorts: PortSet
): [Point, Point] | undefined {
  const from = visibleHorizontally ? newPoint(fromPort.x, v) : newPoint(v, fromPort.y);
  const to = visibleHorizontally ? newPoint(toPort.x, v) : newPoint(v, toPort.y);
  if (occupiedPorts.has.get(from) !== undefined) return undefined;
  if (occupiedPorts.has.get(to) !== undefined) return undefined;
  return [from, to];
}

/** The first three segments of `e` are an S: try to make them an L. */
function sToLShape(g: Graph, e: Edge, guard: RouteWorkGuard): boolean {
  const p = sToLShapedBendPoint(e.points.slice(0, 4));
  const doesNotPass = doesNotPassThroughNodesGuarded(
    g,
    [e.from, e.to],
    [e.points[0] as Point, p],
    [p, e.points[3] as Point],
    guard
  );
  if (!doesNotPass) return false;
  removeEdgePointsGuarded(e, guard, 1, 2, 3);
  insertEdgePointGuarded(e, p, 1, guard);
  return true;
}

/**
 * Go's `refineEdgeGuarded`: a straight line for an S- or L-shaped route, or an L for a route
 * that starts with an S. Says whether the route changed.
 */
export function refineEdgeGuarded(g: Graph, e: Edge, guard: RouteWorkGuard): boolean {
  guard.step();
  if (isLoop(e) || e.points.length <= 2 || isBetweenTableColumns(e) || isTreeEdge(e)) {
    return false;
  }
  const occupiedPorts = occupiedPortsGuarded(e.from, guard);
  const toPorts = occupiedPortsGuarded(e.to, guard);
  for (const port of toPorts.points) {
    guard.step();
    addPort(occupiedPorts, port);
  }
  if (isEdgeSShaped(e) || isEdgeLShaped(e))
    return makeStraightLineGuarded(g, e, occupiedPorts, guard);
  if (isEdgeUShaped(e)) return false;
  if (isSShaped(e.points.slice(0, 4))) return sToLShape(g, e, guard);
  return false;
}
