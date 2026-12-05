// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_edge_router.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_edge_router.go (d2 411e9ce52): what
// a router keeps of its routes (`addRoute`), the routes on a segment (`findOverlappingRoutes`)
// and the path the search found (`bestRoute`). See ovg-edge-router.ts.
// cspell:ignore nextafter

import type { Point } from '../geo/point.ts';
import { PRECISION, precisionCompare } from '../geo/precision.ts';
import { nextafter } from '../go-math/index.ts';
import { positionArrowheadLabel } from '../labeling/arrowhead.ts';
import type { PositionedArrowheadLabel } from '../labeling/arrowhead.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Node } from '../layoutgraph/node.ts';
import { edgeDebugId } from '../layoutgraph/routing-access.ts';
import { RoutingError } from './errors.ts';
import { visitGridLines } from './ovg-crossing-index.ts';
import { newOVGEdge } from './ovg-edge.ts';
import type { OVGEdgeRouter } from './ovg-edge-router.ts';
import type { OVGNode } from './ovg-node.ts';
import { createSegmentEndpoints } from './route.ts';
import type { Route } from './route.ts';
import type { SearchNodeContext } from './route-search-scratch.ts';
import { idealTurnAxes } from './turns.ts';
import type { IdealTurnAxis } from './turns.ts';
import {
  BASICALLY_INFINITY,
  IDEAL_TURN_AXIS_TOLERANCE,
  IDEAL_TURN_EVEN_CLUSTER_MULTIPLIER,
  IDEAL_TURN_MULTIPLIER,
  PATH_NODE_PROXIMITY_FLOOR,
} from './tuning.ts';

/**
 * Go's `findOverlappingRoutes`: the routes through both ends of a route segment that overlaps
 * `start`-`end`, each once.
 */
export function findOverlappingRoutes(
  router: OVGEdgeRouter,
  start: OVGNode,
  end: OVGNode
): Route[] {
  const { work, index } = router;
  const overlapping: Route[] = [];
  const seen = new Set<Route>();
  for (const segment of router.edgeSet.overlappingEdgesGuarded(newOVGEdge(start, end), work)) {
    work.step();
    for (const rf of index.routesAtNode(segment.from)) {
      work.step();
      for (const rt of index.routesAtNode(segment.to)) {
        work.step();
        if (!seen.has(rt) && rt === rf) {
          seen.add(rt);
          overlapping.push(rt);
        }
      }
    }
  }
  return overlapping;
}

/** The route visits no OVG node twice (a loop's two centers are one node). */
function checkNoRepeats(router: OVGEdgeRouter, route: Route): void {
  const nodes = isLoop(route.gEdge) ? route.ovgNodes.slice(1) : route.ovgNodes;
  const seen = new Set<OVGNode>();
  nodes.forEach((n, i) => {
    router.work.step();
    if (seen.has(n)) {
      throw new RoutingError(
        `found duplicate OVGNode (&{X:${n.point.x} Y:${n.point.y}}) at index ${i} in route ${edgeDebugId(route.gEdge)}`
      );
    }
    seen.add(n);
  });
}

/** The route's arrowhead labels, placed on its turn points. */
function addRouteLabels(router: OVGEdgeRouter, route: Route): void {
  for (const isTarget of [false, true]) {
    const label = isTarget ? route.gEdge.targetArrowheadLabel : route.gEdge.sourceArrowheadLabel;
    if (label === undefined) continue;
    router.work.add(route.ovgNodes.length);
    const positioned = positionArrowheadLabel(route.gEdge, isTarget, createSegmentEndpoints(route));
    router.positionedLabels.push(positioned as PositionedArrowheadLabel);
  }
}

/** The route's points, and its segments between its ports in the edge set and crossings. */
function addRouteSegments(router: OVGEdgeRouter, route: Route): void {
  const nodes = route.ovgNodes;
  for (let i = 0; i < nodes.length; i++) {
    router.work.step();
    const start = nodes[i] as OVGNode;
    router.index.addRouteAtPoint(start.point, route);
    // Only the OVG path counts, not the hops between a port and a center.
    if (i > 0 && i < nodes.length - 2) {
      const segment = newOVGEdge(start, nodes[i + 1] as OVGNode);
      const added = !router.edgeSet.has(segment);
      router.edgeSet.addGuarded(segment, router.work);
      if (added) router.crossings.add(segment, router.work);
    }
  }
}

/**
 * Marks the OVG edges near each segment of a visible route, and those on its line as
 * overlapped by it.
 */
function markNearbyEdges(router: OVGEdgeRouter, route: Route): void {
  const nodes = route.ovgNodes;
  for (let i = 1; i < nodes.length - 2; i++) {
    router.work.step();
    const a = (nodes[i] as OVGNode).point;
    const b = (nodes[i + 1] as OVGNode).point;
    const vertical = a.x === b.x;
    const axis = vertical ? a.x : a.y;
    const from = vertical ? a.y : a.x;
    const to = vertical ? b.y : b.x;
    const lines = vertical ? router.crossings.vertical : router.crossings.horizontal;
    // The same fractional proximity test at the range's ends as a scan.
    const first = nextafter(axis - PATH_NODE_PROXIMITY_FLOOR, -Infinity);
    const last = nextafter(axis + PATH_NODE_PROXIMITY_FLOOR, Infinity);
    const range = { first, last, start: Math.min(from, to), end: Math.max(from, to) };
    visitGridLines(lines, range, router.work, (coordinate, interval) => {
      if (Math.abs(coordinate - axis) > PATH_NODE_PROXIMITY_FLOOR) return;
      router.index.markNearbyEdge(interval.edge);
      if (coordinate === axis) router.index.addOverlappingRoute(interval.edge, route);
    });
  }
}

/** Go's `addRoute`: the router takes the route into its lists and indexes. */
export function addRoute(router: OVGEdgeRouter, route: Route): void {
  checkNoRepeats(router, route);
  addRouteLabels(router, route);
  router.routes.push(route);
  router.routedEdges.push(route.gEdge);
  addRouteSegments(router, route);
  if (!route.gEdge.isInvisible) markNearbyEdges(router, route);
}

/** The turn multiplier at `point`: lower on an ideal turn axis, lowest for an even cluster. */
export function turnMultiplier(
  router: OVGEdgeRouter,
  axes: readonly IdealTurnAxis[],
  point: Point,
  gSource: Node
): number {
  let multiplier = 1.0;
  for (const axis of axes) {
    router.work.step();
    const value = axis.isX ? point.x : point.y;
    if (Math.abs(value - axis.val) <= IDEAL_TURN_AXIS_TOLERANCE) {
      multiplier = IDEAL_TURN_MULTIPLIER;
      break;
    }
  }
  const cluster = gSource.cluster;
  if (
    multiplier !== 1.0 &&
    cluster !== undefined &&
    cluster.arrangement === cluster.desiredArrangement &&
    cluster.nodes.length % 2 === 0
  ) {
    multiplier = IDEAL_TURN_EVEN_CLUSTER_MULTIPLIER;
  }
  return multiplier;
}

/** The search state `bestRoute` walks back through. */
export interface SearchResult {
  readonly gSource: Node;
  readonly gTarget: Node;
  readonly source: OVGNode;
  readonly target: OVGNode;
}

/** The cheaper axis's hop back from `curr`, and whether it is horizontal. */
function cheaperHop(
  router: OVGEdgeRouter,
  curr: OVGNode
): { next: OVGNode | undefined; isHorizontal: boolean } {
  const { verticalHops, horizontalHops, nodeContext } = router.scratch;
  const vertical = verticalHops[curr.index];
  const horizontal = horizontalHops[curr.index];
  if (vertical !== undefined && horizontal !== undefined) {
    const entry = nodeContext[curr.index] as SearchNodeContext;
    const isHorizontal = !(entry.verticalDistance < entry.horizontalDistance);
    return { next: isHorizontal ? horizontal : vertical, isHorizontal };
  }
  if (vertical !== undefined) return { next: vertical, isHorizontal: false };
  return { next: horizontal, isHorizontal: true };
}

/**
 * The other axis's hop when the chosen one turns at `curr` and costs more than the other by
 * more than the turn; `undefined` otherwise. A turn's cost is in the node the route turns
 * into, so a straight arrival later can erase it there but not here: it is put back here.
 */
function turnAlternative(
  router: OVGEdgeRouter,
  r: SearchResult,
  axes: readonly IdealTurnAxis[],
  curr: OVGNode,
  isHorizontal: boolean
): OVGNode | undefined {
  const { verticalHops, horizontalHops, nodeContext } = router.scratch;
  const { verticalDistance, horizontalDistance } = nodeContext[curr.index] as SearchNodeContext;
  const turn = router.turnCost * turnMultiplier(router, axes, curr.point, r.gSource);
  const [own, other] = isHorizontal
    ? [horizontalDistance, verticalDistance]
    : [verticalDistance, horizontalDistance];
  if (precisionCompare(own + turn, other, PRECISION) <= 0) return undefined;
  // An alternative of (about) infinite cost would cycle.
  if (!(other < BASICALLY_INFINITY)) return undefined;
  return isHorizontal ? verticalHops[curr.index] : horizontalHops[curr.index];
}

/** The hop to take back from `curr`, given the node walked from (`prev`). */
function nextHop(
  router: OVGEdgeRouter,
  r: SearchResult,
  axes: readonly IdealTurnAxis[],
  curr: OVGNode,
  prev: OVGNode | undefined
): OVGNode | undefined {
  const { next, isHorizontal } = cheaperHop(router, curr);
  if (prev === undefined || next === undefined || next === r.source) return next;
  const turns =
    (prev.point.x === curr.point.x && isHorizontal) ||
    (prev.point.y === curr.point.y && !isHorizontal);
  if (!turns) return next;
  return turnAlternative(router, r, axes, curr, isHorizontal) ?? next;
}

/**
 * Go's `bestRoute`: the path from the target back to the source through the cheapest hops,
 * reversed. A node seen twice ends the walk.
 */
export function bestRoute(router: OVGEdgeRouter, r: SearchResult): OVGNode[] {
  const sequence: OVGNode[] = [];
  const axes = idealTurnAxes(r.gSource, r.gTarget);
  const visited = new Set<OVGNode>();
  let curr: OVGNode | undefined = r.target;
  let prev: OVGNode | undefined;
  while (curr !== undefined) {
    router.work.step();
    if (visited.has(curr)) break;
    visited.add(curr);
    sequence.push(curr);
    const next = nextHop(router, r, axes, curr, prev);
    prev = curr;
    curr = next;
  }
  for (let left = 0, right = sequence.length - 1; left < right; left++, right--) {
    router.work.step();
    [sequence[left], sequence[right]] = [sequence[right] as OVGNode, sequence[left] as OVGNode];
  }
  return sequence;
}
