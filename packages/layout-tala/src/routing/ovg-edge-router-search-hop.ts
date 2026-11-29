// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_edge_router.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_edge_router.go (d2 411e9ce52): the
// inner loop of `search`, one hop from the popped node along one OVG edge: whether the hop is
// allowed, what it costs, and the relaxation of the neighbour's state. See
// ovg-edge-router-search.ts.

import { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { positionArrowheadLabel } from '../labeling/arrowhead.ts';
import type { PositionedArrowheadLabel } from '../labeling/arrowhead.ts';
import { isDirected } from '../layoutgraph/edge-arrows.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Node } from '../layoutgraph/node.ts';
import { segmentIntersectsBox } from './geometry.ts';
import type { PointSet, UsedPorts } from './ovg-edge-router-ports.ts';
import { turnMultiplier } from './ovg-edge-router-routes.ts';
import type { OVGEdgeRouter } from './ovg-edge-router.ts';
import type { OVGEdge } from './ovg-edge.ts';
import {
  adjacentOVGNode,
  anyDirection,
  distanceToBoundary,
  isCenterPortOf,
  isPortOf,
  sharesPortOwner,
} from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import { hasOpposingSegment } from './route-directions.ts';
import { isEntireColinear } from './route.ts';
import type { Route } from './route.ts';
import { routeSearchIsDescendantOf } from './route-search-guard.ts';
import type { SearchNodeContext } from './route-search-scratch.ts';
import {
  edgeCanOverlapEdgesGuarded,
  positionedArrowheadLabelCostGuarded,
} from './standalone-route-guard.ts';
import { BASICALLY_INFINITY, NODE_PROXIMITY_PENALTY, TURN_ENDPOINT_CLEARANCE } from './tuning.ts';
import type { IdealTurnAxis } from './turns.ts';

/** What one search scores its hops with (Go's locals of `search`). */
export interface SearchSetup {
  readonly gEdge: Edge;
  readonly gSource: Node;
  readonly gTarget: Node;
  readonly source: OVGNode;
  readonly target: OVGNode;
  /** The ends overlap, which relaxes the port angles. */
  readonly overlap: boolean;
  readonly nodeLabelBoxCount: number;
  readonly nonAncestors: readonly Node[];
  readonly sourceContainer: Node | undefined;
  readonly targetContainer: Node | undefined;
  readonly isSourceDescendantOfTarget: boolean;
  readonly isTargetDescendantOfSource: boolean;
  readonly sourceClusterNodes: Map<Node, boolean>;
  readonly targetClusterNodes: Map<Node, boolean>;
  readonly allowSrcPortSharing: boolean;
  readonly allowDstPortSharing: boolean;
  readonly preferFacingPorts: boolean;
  readonly nonFacingPortsCost: number;
  readonly fromFacingPorts: PointSet;
  readonly toFacingPorts: PointSet;
  readonly sharedRouteCost: number;
  readonly blockedSourcePorts: PointSet;
  readonly blockedTargetPorts: PointSet;
  readonly idealTurnAxes: readonly IdealTurnAxis[];
  readonly used: UsedPorts;
  /** Center ports whose mirrored port a route uses. */
  readonly symmetrical: ReadonlySet<OVGNode>;
  readonly fixedOverlaps: ReadonlySet<Node>;
}

/** The popped state a hop leaves from. */
export interface PopState {
  readonly node: OVGNode;
  readonly lastNode: OVGNode | undefined;
  readonly isFromHorizontal: boolean;
  readonly leastDistance: number;
  /** A route goes through the popped node. */
  readonly isOnNodeOfRoute: boolean;
  readonly areAllOccupiedRoutesShareable: boolean;
}

/** Whether `direction` lets a hop from `from` to `to` leave (or, `approach`, enter) a port. */
function portAngleAllowed(
  direction: Orientation,
  from: Point,
  to: Point,
  overlap: boolean,
  approach: boolean
): boolean {
  // When the ends overlap, the angles are relaxed.
  if (overlap) {
    if (direction === Orientation.Top || direction === Orientation.Bottom) return to.y !== from.y;
    if (direction === Orientation.Right || direction === Orientation.Left) return to.x !== from.x;
    return true;
  }
  // Leaving a port goes away from the node on its side; entering one goes toward it.
  const a = approach ? to : from;
  const b = approach ? from : to;
  if (direction === Orientation.Top) return b.y < a.y;
  if (direction === Orientation.Bottom) return b.y > a.y;
  if (direction === Orientation.Right) return b.x > a.x;
  if (direction === Orientation.Left) return b.x < a.x;
  return true;
}

/** The hop leaves a source port and enters a target port at allowed angles. */
function portAnglesAllowed(s: SearchSetup, node: OVGNode, adj: OVGNode): boolean {
  const sourcePort = node.portOwnersByNode?.get(s.gSource);
  if (
    sourcePort !== undefined &&
    !anyDirection(sourcePort.directions, (d) =>
      portAngleAllowed(d, node.point, adj.point, s.overlap, false)
    )
  ) {
    return false;
  }
  const targetPort = adj.portOwnersByNode?.get(s.gTarget);
  if (targetPort === undefined) return true;
  if (s.blockedTargetPorts.get(adj.point) !== undefined) return false;
  // Coincident rounded ports can stand for several sides of one node; one approach is enough.
  return anyDirection(targetPort.directions, (d) =>
    portAngleAllowed(d, node.point, adj.point, s.overlap, true)
  );
}

/**
 * A route may not go through a container unless the source or target is in it, or the
 * container overlaps a pinned node.
 */
function containerAllowed(router: OVGEdgeRouter, s: SearchSetup, node: OVGNode, adj: OVGNode) {
  if (node === s.source || adj === s.target) return true;
  if (isPortOf(adj, s.gSource) || isPortOf(adj, s.gTarget)) return true;
  const container = adj.container;
  if (container === undefined) return true;
  const sourceInside = routeSearchIsDescendantOf(router.work, s.sourceContainer, container);
  const targetInside = routeSearchIsDescendantOf(router.work, s.targetContainer, container);
  return sourceInside || targetInside || s.fixedOverlaps.has(container);
}

/** Whether the search may take the hop at all. */
function hopAllowed(router: OVGEdgeRouter, s: SearchSetup, p: PopState, adj: OVGNode): boolean {
  const node = p.node;
  if (!portAnglesAllowed(s, node, adj)) return false;
  if (!containerAllowed(router, s, node, adj)) return false;
  // No diagonals, except from the source center or into the target center.
  if (
    adj !== s.target &&
    node !== s.source &&
    adj.point.x !== node.point.x &&
    adj.point.y !== node.point.y
  ) {
    return false;
  }
  return !(isPortOf(adj, s.gSource) && s.blockedSourcePorts.get(adj.point) !== undefined);
}

/** The cost of the hop out of the source center into port `adj`. */
function departureCost(router: OVGEdgeRouter, s: SearchSetup, adj: OVGNode): number {
  let next = 1;
  // A duplicate edge's source port is avoided, so the two do not overlap.
  if (!s.allowSrcPortSharing && s.used.duplicateSourcePortsUsed.get(adj.point) !== undefined) {
    next = BASICALLY_INFINITY;
  }
  // ClusterPortSharing step 2a: a port the cluster's other routes do not use costs two turns.
  const shared = s.used.sharedClusterSourcePortsUsed;
  if (shared.size > 0 && shared.get(adj.point) === undefined) next += 2 * router.turnCost;
  if (s.fromFacingPorts.get(adj.point) === undefined && s.preferFacingPorts) {
    next += s.nonFacingPortsCost;
  }
  // Arrows look nicer out of center ports, nicer still with a route through the mirror.
  if (!isCenterPortOf(adj, s.gSource)) next += router.nonCenterPortCost;
  else if (!s.symmetrical.has(adj)) next += 1;
  return next;
}

/** The cost of the hop from port `node` into the target center. */
function arrivalCost(router: OVGEdgeRouter, s: SearchSetup, node: OVGNode): number {
  let next = 1;
  if (!s.allowDstPortSharing && s.used.duplicateTargetPortsUsed.get(node.point) !== undefined) {
    next = BASICALLY_INFINITY;
  }
  // ClusterPortSharing step 2b.
  const shared = s.used.sharedClusterTargetPortsUsed;
  if (shared.size > 0 && shared.get(node.point) === undefined) next += 2 * router.turnCost;
  if (s.toFacingPorts.get(node.point) === undefined && s.preferFacingPorts) {
    next += s.nonFacingPortsCost;
  }
  if (isPortOf(node, s.gTarget)) {
    if (!isCenterPortOf(node, s.gTarget)) next += router.nonCenterPortCost;
    else if (!s.symmetrical.has(node)) next += 1;
  }
  return next;
}

/** Go's `routesBlockTraversal`: an opposing directed route, or a tunnel the route fills. */
export function routesBlockTraversal(
  router: OVGEdgeRouter,
  routes: readonly Route[],
  from: OVGNode,
  to: OVGNode,
  directed: boolean
): boolean {
  if (!directed && !to.isTunnel) return false;
  for (const route of routes) {
    router.work.step();
    if (
      directed &&
      isDirected(route.gEdge) &&
      hasOpposingSegment(router.routeDirections, route, from, to, router.work)
    ) {
      return true;
    }
    if (to.isTunnel) {
      router.work.add(route.ovgNodes.length);
      if (isEntireColinear(route, from, to)) return true;
    }
  }
  return false;
}

/** The hop shares a segment with routes it may not share it with. */
function prohibitedSharing(router: OVGEdgeRouter, s: SearchSetup, p: PopState, e: OVGEdge) {
  const routes = router.index.overlappingRoutesOf(e);
  const edges: Edge[] = [];
  for (const route of routes) {
    router.work.step();
    edges.push(route.gEdge);
  }
  const { work } = router;
  const canOverlap = edgeCanOverlapEdgesGuarded(
    s.gEdge,
    edges,
    s.sourceClusterNodes,
    s.targetClusterNodes,
    work
  );
  // Only a shareable segment needs the geometric checks.
  if (!canOverlap) return true;
  return routesBlockTraversal(
    router,
    routes,
    p.node,
    adjacentOVGNode(p.node, e),
    isDirected(s.gEdge)
  );
}

/** The cost of a hop between OVG nodes: shared segments, nearby routes and crossings. */
function segmentCost(
  router: OVGEdgeRouter,
  s: SearchSetup,
  p: PopState,
  e: OVGEdge,
  base: number
): number {
  const node = p.node;
  const adj = adjacentOVGNode(node, e);
  const inner = node !== s.source && node !== s.target;
  let prohibited = inner && prohibitedSharing(router, s, p, e);
  const isAdjacentNodeOnRoute = !prohibited && inner && router.index.routesAtNode(adj).length > 0;
  if (
    !prohibited &&
    !p.isOnNodeOfRoute &&
    !isAdjacentNodeOnRoute &&
    node !== s.source &&
    router.index.isNearbyEdge(e)
  ) {
    prohibited = true;
  }
  if (prohibited) return s.sharedRouteCost;
  // A crossing at an OVG node on a route, or one between nodes.
  let isCrossing = p.isOnNodeOfRoute && !isAdjacentNodeOnRoute && !p.areAllOccupiedRoutesShareable;
  if (!isCrossing && node !== s.source) {
    router.work.step();
    isCrossing = router.crossings.isCrossed(e);
  }
  return isCrossing ? base + router.crossingCost : base;
}

/** What the hop costs before labels, turns and proximity. */
function hopBaseCost(router: OVGEdgeRouter, s: SearchSetup, p: PopState, e: OVGEdge): number {
  const node = p.node;
  const adj = adjacentOVGNode(node, e);
  let next = node === s.source ? departureCost(router, s, adj) : e.distance;
  // Leaving a container that holds both ends costs four turns, unless one end is in the other,
  // where there may be no other way.
  if (
    s.sourceContainer !== undefined &&
    s.sourceContainer === s.targetContainer &&
    !(s.isSourceDescendantOfTarget || s.isTargetDescendantOfSource) &&
    (adj.container === undefined || adj.container !== s.sourceContainer) &&
    node.container !== adj.container
  ) {
    next += router.turnCost * 4;
  }
  // So does going between ports of one node.
  if (sharesPortOwner(node, adj)) next += router.turnCost * 4;
  if (adj === s.target) return arrivalCost(router, s, node);
  if (adj.isNodeCenter) return BASICALLY_INFINITY;
  return segmentCost(router, s, p, e, next);
}

/** The arrowhead label's cost at the end of the hop, if the edge has one there. */
function arrowLabelCost(
  router: OVGEdgeRouter,
  s: SearchSetup,
  from: OVGNode,
  to: OVGNode,
  isTarget: boolean
): number {
  const positioned = positionArrowheadLabel(s.gEdge, isTarget, [from.point, to.point]);
  return positionedArrowheadLabelCostGuarded(
    positioned as PositionedArrowheadLabel,
    s.nonAncestors,
    router.positionedLabels,
    router.routes,
    undefined,
    router.work
  );
}

/** Adds the costs of labels: placed arrowhead labels, node labels and the edge's own. */
function addLabelCosts(
  router: OVGEdgeRouter,
  s: SearchSetup,
  p: PopState,
  e: OVGEdge,
  cost: number
): number {
  let next = cost;
  for (const label of router.positionedLabels) {
    router.work.step();
    if (segmentIntersectsBox(e.from.point, e.to.point, label)) {
      next += BASICALLY_INFINITY;
      break;
    }
  }
  // One step per node label box, and one turn per box the hop crosses.
  if (s.nodeLabelBoxCount > 0 && router.labelBoxes !== undefined) {
    router.work.stepN(s.nodeLabelBoxCount);
    for (const hit of router.labelBoxes.hitsFor(e)) {
      const n = router.labelBoxes.nodes[hit];
      if (n !== s.gSource && n !== s.gTarget) next += router.turnCost;
    }
  }
  const adj = adjacentOVGNode(p.node, e);
  if (isPortOf(p.node, s.gSource) && s.gEdge.sourceArrowheadLabel !== undefined) {
    next += arrowLabelCost(router, s, p.node, adj, false);
  }
  if (isPortOf(adj, s.gTarget) && s.gEdge.targetArrowheadLabel !== undefined) {
    next += arrowLabelCost(router, s, p.node, adj, true);
  }
  return next;
}

/** Adds a turn's cost, and more for a turn close to an end. */
function addTurnCost(
  router: OVGEdgeRouter,
  s: SearchSetup,
  p: PopState,
  adj: OVGNode,
  cost: number
): number {
  const node = p.node;
  // Leaving the source and entering the target are not turns.
  if (
    p.lastNode === undefined ||
    adj === s.target ||
    node === s.source ||
    p.lastNode === s.source
  ) {
    return cost;
  }
  const turns = p.isFromHorizontal ? adj.point.y !== node.point.y : adj.point.x !== node.point.x;
  if (!turns) return cost;
  // A turn on an ideal axis costs a little less.
  const multiplier = turnMultiplier(router, s.idealTurnAxes, adj.point, s.gSource);
  let next = cost + router.turnCost * multiplier;
  // Turning close to an end looks ugly, but a child routed to its container may need it.
  if (!(s.isSourceDescendantOfTarget || s.isTargetDescendantOfSource)) {
    if (distanceToBoundary(node, s.gTarget) <= TURN_ENDPOINT_CLEARANCE) next += router.turnCost;
    if (distanceToBoundary(node, s.gSource) <= TURN_ENDPOINT_CLEARANCE) next += router.turnCost;
  }
  return next;
}

/** The context of `node`, made unreached (and touched) if the search has not reached it. */
function contextOf(router: OVGEdgeRouter, node: OVGNode): SearchNodeContext {
  const { scratch } = router;
  let context = scratch.nodeContext[node.index];
  if (context === undefined) {
    context = {
      verticalDistance: Infinity,
      horizontalDistance: Infinity,
      verticalEntry: undefined,
      horizontalEntry: undefined,
    };
    scratch.nodeContext[node.index] = context;
    scratch.touchedNodes.push(node.index);
  }
  return context;
}

/** Lowers the neighbour's state on the hop's axis to `distance`, if that improves it. */
function relax(router: OVGEdgeRouter, node: OVGNode, adj: OVGNode, distance: number): void {
  const { scratch, work } = router;
  const queue = scratch.queue;
  const context = contextOf(router, adj);
  const horizontal = adj.point.y === node.point.y;
  const best = horizontal ? context.horizontalDistance : context.verticalDistance;
  if (!(distance < best)) return;
  const hops = horizontal ? scratch.horizontalHops : scratch.verticalHops;
  // A node reached on this axis before is queued again at its hop, to be revisited.
  const hop = hops[adj.index];
  if (hop !== undefined) {
    const hopContext = scratch.nodeContext[hop.index] as SearchNodeContext;
    const hopDistance = horizontal ? hopContext.horizontalDistance : hopContext.verticalDistance;
    queue.push(hopDistance, hop, horizontal, work);
  }
  const entry = horizontal ? context.horizontalEntry : context.verticalEntry;
  if (entry === undefined) {
    const created = queue.push(distance, adj, horizontal, work);
    if (horizontal) context.horizontalEntry = created;
    else context.verticalEntry = created;
  } else {
    queue.decrease(entry, distance, work);
  }
  if (horizontal) context.horizontalDistance = distance;
  else context.verticalDistance = distance;
  hops[adj.index] = node;
}

/** One hop of the search along `e` from the popped node. */
export function relaxHop(router: OVGEdgeRouter, s: SearchSetup, p: PopState, e: OVGEdge): void {
  router.work.step();
  const node = p.node;
  const adj = adjacentOVGNode(node, e);
  if (adj === p.lastNode) return;
  // Costs are nonnegative: an arrival no cheaper than the neighbour's best on the same axis
  // cannot improve it.
  const known = router.scratch.nodeContext[adj.index];
  if (known !== undefined) {
    const best = adj.point.y === node.point.y ? known.horizontalDistance : known.verticalDistance;
    if (p.leastDistance >= best) return;
  }
  if (!hopAllowed(router, s, p, adj)) return;
  let next = hopBaseCost(router, s, p, e);
  next = addLabelCosts(router, s, p, e, next);
  next = addTurnCost(router, s, p, adj, next);
  // All else equal, routes close to the ends cost a little more.
  const near = adj.isNearPort;
  const isNear =
    near !== undefined && near.size > 0 && (near.has(s.gSource) || near.has(s.gTarget));
  if (node !== s.source && adj !== s.target && isNear) next += NODE_PROXIMITY_PENALTY;
  relax(router, node, adj, p.leastDistance + next);
}
