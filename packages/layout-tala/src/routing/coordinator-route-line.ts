// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/coordinator.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/coordinator.go (d2 411e9ce52): the
// best straight line between two nodes' ports (`routeLineGuarded`, `routeLine`,
// `unboundedRouteWork`, `maxSideLength`, `hasSharpAngleToBorder`). Route search (#1475) uses
// it for short edges and as its fallback. The rest of coordinator.go is #1476's and #1477's;
// the package README says which lines are whose.

import { getOpposite } from '../geo/orientation-methods.ts';
import { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { precisionCompare } from '../geo/precision.ts';
import { atan2 } from '../go-math/index.ts';
import { positionArrowheadLabel } from '../labeling/arrowhead.ts';
import type { PositionedArrowheadLabel } from '../labeling/arrowhead.ts';
import { INVALID_CANDIDATE } from '../layoutgraph/errors.ts';
import { hasSourceArrow } from '../layoutgraph/edge-arrows.ts';
import { newEdge } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { graphNonCenterPortCost } from '../layoutgraph/graph-costs.ts';
import type { Node } from '../layoutgraph/node.ts';
import { orientation } from '../layoutgraph/node-geometry.ts';
import { AXIS_ALIGNMENT_TOLERANCE } from '../layoutgraph/geometry-policy.ts';
import { centerPorts, portsByOrientation } from '../layoutgraph/routing-access.ts';
import { estimateRouteCostGuarded, routeIntersectsNodeGuarded } from './cluster-route-guard.ts';
import { PointMap } from './ovg.ts';
import { createSegmentEndpoints } from './route.ts';
import type { Route } from './route.ts';
import { RouteWorkGuard } from './route-stage-guard.ts';
import {
  edgeCanOverlapEdgesGuarded,
  edgeHasDuplicateInGuarded,
  filterEdgeAncestorsGuarded,
  overlappingEdgesGuarded,
  portEdgesGuarded,
  positionedArrowheadLabelCostGuarded,
  sourceAndTargetClusterNodesGuarded,
} from './standalone-route-guard.ts';
import { MIN_STRAIGHT_EDGE_ANGLE, NON_ORTHOGONAL_FACTOR } from './tuning.ts';
import type { RenderWorkBudget } from '../limits/work.ts';
import type { WorkBudget } from './work.ts';

/** A straight line's ports and cost. */
export interface RouteLine {
  readonly fromPort: Point;
  readonly toPort: Point;
  readonly cost: number;
}

/**
 * Go's `unboundedRouteWork`: the guard of a routing stage without a budget of its own. Go
 * polls the context at every step; the port has none to poll.
 */
export function unboundedRouteWork(
  location: string,
  renderBudget?: RenderWorkBudget
): RouteWorkGuard {
  return new RouteWorkGuard(location, Number.MAX_SAFE_INTEGER, renderBudget);
}

/** Go's `routeLine`: `routeLineGuarded` with an unbounded guard. */
export function routeLine(
  g: Graph,
  edge: Edge,
  allEdges: readonly Edge[],
  routes: readonly Route[] | undefined
): RouteLine | typeof INVALID_CANDIDATE {
  return routeLineGuarded(
    g,
    edge,
    allEdges,
    routes,
    unboundedRouteWork('EdgeRouting', g.renderBudget)
  );
}

/** Go's `maxSideLength`: the side the orientation faces, the longer one at a corner. */
export function maxSideLength(node: Node, o: Orientation): number {
  if (o === Orientation.Top || o === Orientation.Bottom) return node.width;
  if (o === Orientation.Left || o === Orientation.Right) return node.height;
  return Math.max(node.width, node.height);
}

/** Go's `hasSharpAngleToBorder`: the line meets the border at less than the minimum angle. */
export function hasSharpAngleToBorder(fromPoint: Point, toPoint: Point, o: Orientation): boolean {
  const dx = toPoint.x - fromPoint.x;
  const dy = toPoint.y - fromPoint.y;
  let angle: number;
  if (o === Orientation.Top || o === Orientation.Bottom) {
    angle = Math.abs((180 * atan2(dy, dx)) / Math.PI);
  } else if (o === Orientation.Left || o === Orientation.Right) {
    angle = Math.abs((180 * atan2(dx, dy)) / Math.PI);
  } else {
    return false;
  }
  if (angle > 90) angle = 180 - angle;
  return angle < MIN_STRAIGHT_EDGE_ANGLE;
}

/** Everything the port pairs of one line are scored against. */
interface LineContext {
  readonly g: Graph;
  readonly edge: Edge;
  readonly allEdges: readonly Edge[];
  readonly guard: WorkBudget;
  readonly fromOrientation: Orientation;
  readonly toOrientation: Orientation;
  readonly fromPortEdges: PointMap<Edge[]>;
  readonly toPortEdges: PointMap<Edge[]>;
  readonly fromCenterPorts: PointMap<true>;
  readonly toCenterPorts: PointMap<true>;
  readonly sourceClusterNodes: Map<Node, boolean>;
  readonly targetClusterNodes: Map<Node, boolean>;
  readonly nonAncestors: readonly Node[];
  readonly positionedLabels: readonly PositionedArrowheadLabel[];
}

/** Go's `filterEdge`: the edges other than the one being routed, a step each. */
function withoutEdge(edges: readonly Edge[], edge: Edge, guard: WorkBudget): Edge[] {
  const filtered: Edge[] = [];
  for (const e of edges) {
    guard.step();
    if (e !== edge) filtered.push(e);
  }
  return filtered;
}

/** The port edges of `node`, with the routed edge taken out of every list. */
function filteredPortEdges(
  allEdges: readonly Edge[],
  node: Node,
  edge: Edge,
  guard: WorkBudget
): PointMap<Edge[]> {
  const portEdges = portEdgesGuarded(allEdges, node, guard);
  for (const port of portEdges.ports) {
    portEdges.byPort.set(port, withoutEdge(portEdges.byPort.get(port) ?? [], edge, guard));
  }
  return portEdges.byPort;
}

function pointSet(points: readonly Point[]): PointMap<true> {
  const set = new PointMap<true>();
  for (const point of points) set.set(point, true);
  return set;
}

/** The arrowhead labels of the other edges, on their routes (or their points). */
function otherLabels(
  edge: Edge,
  allEdges: readonly Edge[],
  routes: readonly Route[] | undefined,
  guard: WorkBudget
): PositionedArrowheadLabel[] {
  const labels: PositionedArrowheadLabel[] = [];
  allEdges.forEach((e, i) => {
    guard.step();
    if (e === edge) return;
    const route = routes === undefined ? e.points : createSegmentEndpoints(routes[i] as Route);
    if (route.length === 0) return;
    guard.add(route.length);
    const source = positionArrowheadLabel(e, false, route);
    if (source !== undefined) labels.push(source);
    const target = positionArrowheadLabel(e, true, route);
    if (target !== undefined) labels.push(target);
  });
  return labels;
}

/**
 * The cost of sharing a port with `portEdges`, or `undefined` when it may not be shared: a
 * duplicate uses it, or an arrowhead there does not match.
 */
function portSharingCost(
  c: LineContext,
  portEdges: readonly Edge[] | undefined,
  isSource: boolean
): number | undefined {
  if (portEdges === undefined || portEdges.length === 0) return 0;
  const { edge, guard } = c;
  if (edgeHasDuplicateInGuarded(edge, portEdges, guard)) return undefined;
  const own = isSource ? edge.sourceArrowhead : edge.targetArrowhead;
  const end = isSource ? edge.from : edge.to;
  for (const other of portEdges) {
    guard.step();
    const sameEnd = isSource ? other.from === end : other.to === end;
    const theirs = sameEnd === isSource ? other.sourceArrowhead : other.targetArrowhead;
    if (own !== theirs) return undefined;
  }
  // Sharing a port with matching arrowheads is not ideal, so other ports are preferred.
  if (isSource) {
    return hasSourceArrow(edge) ? maxSideLength(edge.from, c.fromOrientation) / 2.0 : 0;
  }
  return maxSideLength(edge.to, c.toOrientation) / 2.0;
}

/** Adds the arrowhead labels' cost on the straight line, one label at a time, as Go does. */
function addLineLabelCosts(
  c: LineContext,
  cost: number,
  fromPort: Point,
  toPort: Point,
  otherEdges: readonly Edge[]
): number {
  let total = cost;
  for (const isTarget of [false, true]) {
    const label = isTarget ? c.edge.targetArrowheadLabel : c.edge.sourceArrowheadLabel;
    if (label === undefined) continue;
    const positioned = positionArrowheadLabel(c.edge, isTarget, [fromPort, toPort]);
    total += positionedArrowheadLabelCostGuarded(
      positioned as PositionedArrowheadLabel,
      c.nonAncestors,
      c.positionedLabels,
      undefined,
      otherEdges,
      c.guard
    );
  }
  return total;
}

/**
 * The cost of the line between two ports, given what sharing them costs, or `undefined` where
 * the line may not go.
 */
function lineCost(
  c: LineContext,
  fromPort: Point,
  toPort: Point,
  portCost: number
): number | undefined {
  const { g, edge, guard } = c;
  const option = newEdge(edge.from, edge.to);
  option.points = [fromPort, toPort];
  // A line through another node is no option.
  if (routeIntersectsNodeGuarded(g.nodes, option, guard)) return undefined;
  const otherEdges = withoutEdge(c.allEdges, edge, guard);
  const overlapping = overlappingEdgesGuarded(fromPort, toPort, otherEdges, guard);
  if (
    overlapping.length > 0 &&
    !edgeCanOverlapEdgesGuarded(
      edge,
      overlapping,
      c.sourceClusterNodes,
      c.targetClusterNodes,
      guard
    )
  ) {
    return undefined;
  }
  let cost = portCost + estimateRouteCostGuarded(otherEdges, option, guard);
  if (fromPort.x !== toPort.x && fromPort.y !== toPort.y) {
    // Lines along an axis are rewarded.
    const isAxisAligned =
      precisionCompare(fromPort.x, toPort.x, AXIS_ALIGNMENT_TOLERANCE) === 0 ||
      precisionCompare(fromPort.y, toPort.y, AXIS_ALIGNMENT_TOLERANCE) === 0;
    if (!isAxisAligned) cost *= NON_ORTHOGONAL_FACTOR;
  }
  if (hasSharpAngleToBorder(fromPort, toPort, c.fromOrientation)) return undefined;
  if (hasSharpAngleToBorder(fromPort, toPort, c.toOrientation)) return undefined;
  // Lines through center ports are rewarded.
  if (c.fromCenterPorts.get(fromPort) === undefined) cost += graphNonCenterPortCost(g);
  if (c.toCenterPorts.get(toPort) === undefined) cost += graphNonCenterPortCost(g);
  return addLineLabelCosts(c, cost, fromPort, toPort, otherEdges);
}

function bestLine(
  c: LineContext,
  fromPorts: readonly Point[],
  toPorts: readonly Point[]
): RouteLine | undefined {
  let best: RouteLine | undefined;
  let bestCost = Infinity;
  for (const fromPort of fromPorts) {
    c.guard.step();
    const fromPortCost = portSharingCost(c, c.fromPortEdges.get(fromPort), true);
    if (fromPortCost === undefined) continue;
    for (const toPort of toPorts) {
      c.guard.step();
      const toPortCost = portSharingCost(c, c.toPortEdges.get(toPort), false);
      if (toPortCost === undefined) continue;
      const cost = lineCost(c, fromPort, toPort, fromPortCost + toPortCost);
      if (cost === undefined) continue;
      if (cost < bestCost) {
        best = { fromPort, toPort, cost };
        bestCost = cost;
      }
    }
  }
  return best;
}

/**
 * Go's `routeLineGuarded`: the cheapest straight line between a port of `edge.from` facing
 * `edge.to` and one of `edge.to` facing back, scored against `allEdges` (on `routes`, when
 * given, which are in `allEdges`' order). `INVALID_CANDIDATE` when no line is allowed.
 */
export function routeLineGuarded(
  g: Graph,
  edge: Edge,
  allEdges: readonly Edge[],
  routes: readonly Route[] | undefined,
  guard: WorkBudget
): RouteLine | typeof INVALID_CANDIDATE {
  guard.step();
  const fromOrientation = orientation(edge.from, edge.to);
  if (fromOrientation === Orientation.NONE) return INVALID_CANDIDATE;
  const fromPorts = portsByOrientation(edge.from, getOpposite(fromOrientation));
  const toOrientation = orientation(edge.to, edge.from);
  if (toOrientation === Orientation.NONE) return INVALID_CANDIDATE;
  const toPorts = portsByOrientation(edge.to, getOpposite(toOrientation));
  const fromPortEdges = filteredPortEdges(allEdges, edge.from, edge, guard);
  const toPortEdges = filteredPortEdges(allEdges, edge.to, edge, guard);
  const fromCenterPorts = pointSet(centerPorts(edge.from));
  const toCenterPorts = pointSet(centerPorts(edge.to));
  const { sourceClusterNodes, targetClusterNodes } = sourceAndTargetClusterNodesGuarded(
    g,
    edge.from,
    edge.to,
    guard
  );
  const hasLabels =
    edge.sourceArrowheadLabel !== undefined || edge.targetArrowheadLabel !== undefined;
  const nonAncestors = hasLabels ? filterEdgeAncestorsGuarded(edge, g.nodes, guard) : [];
  const positionedLabels = otherLabels(edge, allEdges, routes, guard);
  const best = bestLine(
    {
      g,
      edge,
      allEdges,
      guard,
      fromOrientation,
      toOrientation,
      fromPortEdges,
      toPortEdges,
      fromCenterPorts,
      toCenterPorts,
      sourceClusterNodes,
      targetClusterNodes,
      nonAncestors,
      positionedLabels,
    },
    fromPorts,
    toPorts
  );
  return best ?? INVALID_CANDIDATE;
}
