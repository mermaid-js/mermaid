// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_edge_router.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_edge_router.go (d2 411e9ce52):
// `search`, Dijkstra's shortest path on the OVG with the costs of turns, crossings, shared
// segments and ports. This file prepares a search and runs its queue; the cost of one hop is
// in ovg-edge-router-search-hop.ts. See ovg-edge-router.ts.

import { getOpposite } from '../geo/orientation-methods.ts';
import { Orientation } from '../geo/orientation.ts';
import { InvariantError } from '../invariant/errors.ts';
import { RenderWorkBudgetError } from '../limits/work.ts';
import { hasTableColumn, isBetweenTableColumns } from '../layoutgraph/edge-arrows.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Node } from '../layoutgraph/node.ts';
import { orientation } from '../layoutgraph/node-geometry.ts';
import {
  edgeDebugId,
  overlappingPorts,
  portsByOrientation,
} from '../layoutgraph/routing-access.ts';
import { RoutingError } from './errors.ts';
import { quickRoute } from './ovg-edge-router-quick.ts';
import { relaxHop } from './ovg-edge-router-search-hop.ts';
import type { PopState, SearchSetup } from './ovg-edge-router-search-hop.ts';
import {
  blockPortsOutside,
  centerSymmetricalPorts,
  isUndesirableClusterArrangement,
  markAdjacentNodes,
  tablePorts,
  usedPorts,
} from './ovg-edge-router-ports.ts';
import type { PointSet } from './ovg-edge-router-ports.ts';
import { bestRoute } from './ovg-edge-router-routes.ts';
import type { OVGEdgeRouter } from './ovg-edge-router.ts';
import { PointMap } from './ovg.ts';
import type { OVGNode } from './ovg-node.ts';
import { newRouteLabelBoxes } from './route-label-boxes.ts';
import {
  fixedOverlapsForRoute,
  routeSearchIsDescendantOf,
  RouteSearchWorkLimitError,
} from './route-search-guard.ts';
import { carveSearchState, clearTouchedState } from './route-search-scratch.ts';
import {
  edgeCanOverlapEdgesGuarded,
  filterEdgeAncestorsGuarded,
  sourceAndTargetClusterNodesGuarded,
} from './standalone-route-guard.ts';
import { BASICALLY_INFINITY } from './tuning.ts';
import { idealTurnAxes } from './turns.ts';

/** A searched path and its cost. */
export interface FoundRoute {
  readonly nodes: OVGNode[];
  readonly distance: number;
}

/** The labelled nodes other than the edge's ends, when routes go round node labels. */
function countNodeLabelBoxes(router: OVGEdgeRouter, gSource: Node, gTarget: Node): number {
  if (!router.considerNodeLabels) return 0;
  router.labelBoxes ??= newRouteLabelBoxes(router.graph.nodes, router.ovg.edges);
  let count = 0;
  for (const n of router.graph.nodes) {
    router.work.step();
    if (n === gSource || n === gTarget) continue;
    if (n.label !== undefined && n.label.text !== '') count++;
  }
  return count;
}

/** Clears what the last search touched, or makes the state arrays for a new OVG. */
function resetSearchState(router: OVGEdgeRouter): void {
  const { scratch, work } = router;
  const nodeCount = router.ovg.nodes.length;
  if (scratch.nodeContext.length !== nodeCount) {
    work.reserveProduct(nodeCount, 4);
    clearTouchedState(scratch);
    carveSearchState(scratch, nodeCount);
  } else {
    work.reserveProduct(scratch.touchedNodes.length, 3);
    clearTouchedState(scratch);
  }
  scratch.touchedNodes = [];
}

/** The ports of one side, as a set. */
function facingPorts(router: OVGEdgeRouter, node: Node, o: Orientation): PointSet {
  const ports = new PointMap<true>();
  for (const port of portsByOrientation(node, getOpposite(o))) {
    router.work.step();
    ports.set(port, true);
  }
  return ports;
}

/** What the ports may do: shared, blocked, facing. */
interface PortRules {
  allowSrcPortSharing: boolean;
  allowDstPortSharing: boolean;
  preferFacingPorts: boolean;
  nonFacingPortsCost: number;
  fromFacingPorts: PointSet;
  toFacingPorts: PointSet;
  sharedRouteCost: number;
  readonly blockedSourcePorts: PointSet;
  readonly blockedTargetPorts: PointSet;
}

/**
 * The port rules of a table column edge: a column end may only use its column's ports, and
 * may share them with the routes of the other end's neighbours.
 */
function tablePortRules(
  router: OVGEdgeRouter,
  gEdge: Edge,
  rules: PortRules,
  clusters: { sourceClusterNodes: Map<Node, boolean>; targetClusterNodes: Map<Node, boolean> }
): void {
  const gSource = gEdge.from;
  const gTarget = gEdge.to;
  const { sourcePorts, targetPorts } = tablePorts(router, gEdge, gSource, gTarget, false);
  if (isBetweenTableColumns(gEdge)) {
    rules.sharedRouteCost = BASICALLY_INFINITY / 10;
    rules.allowSrcPortSharing = true;
    rules.allowDstPortSharing = true;
    blockPortsOutside(router, gSource, sourcePorts, rules.blockedSourcePorts);
    blockPortsOutside(router, gTarget, targetPorts, rules.blockedTargetPorts);
    markAdjacentNodes(router, gSource, clusters.targetClusterNodes);
    markAdjacentNodes(router, gTarget, clusters.sourceClusterNodes);
  } else if (gEdge.fromTableColumnIndex !== undefined) {
    rules.allowSrcPortSharing = true;
    blockPortsOutside(router, gSource, sourcePorts, rules.blockedSourcePorts);
    markAdjacentNodes(router, gTarget, clusters.sourceClusterNodes);
  } else if (gEdge.toTableColumnIndex !== undefined) {
    rules.allowDstPortSharing = true;
    blockPortsOutside(router, gTarget, targetPorts, rules.blockedTargetPorts);
    markAdjacentNodes(router, gSource, clusters.targetClusterNodes);
  }
}

function portRules(
  router: OVGEdgeRouter,
  gEdge: Edge,
  orientations: { from: Orientation; to: Orientation },
  clusters: { sourceClusterNodes: Map<Node, boolean>; targetClusterNodes: Map<Node, boolean> },
  undesirable: boolean
): PortRules {
  const gSource = gEdge.from;
  const gTarget = gEdge.to;
  const rules: PortRules = {
    allowSrcPortSharing: false,
    allowDstPortSharing: false,
    preferFacingPorts: false,
    nonFacingPortsCost: 0.0,
    fromFacingPorts: new PointMap(),
    toFacingPorts: new PointMap(),
    sharedRouteCost: BASICALLY_INFINITY,
    blockedSourcePorts: new PointMap(),
    blockedTargetPorts: new PointMap(),
  };
  const isCluster = clusters.sourceClusterNodes.size > 0 || clusters.targetClusterNodes.size > 0;
  // Properly arranged clusters use facing ports, face to face.
  if (isCluster && !undesirable) {
    rules.preferFacingPorts = true;
    rules.nonFacingPortsCost = router.turnCost * 2;
    rules.allowSrcPortSharing = true;
    rules.allowDstPortSharing = true;
    rules.fromFacingPorts = facingPorts(router, gSource, orientations.from);
    rules.toFacingPorts = facingPorts(router, gTarget, orientations.to);
  }
  if (!hasTableColumn(gEdge)) {
    router.work.reserveProduct(
      router.ovg.ports.get(gSource)?.length ?? 0,
      router.ovg.ports.get(gTarget)?.length ?? 0
    );
    for (const port of overlappingPorts(gSource, gTarget)) rules.blockedSourcePorts.set(port, true);
    for (const port of overlappingPorts(gTarget, gSource)) rules.blockedTargetPorts.set(port, true);
  } else {
    tablePortRules(router, gEdge, rules, clusters);
  }
  return rules;
}

/** Everything the hops of one search are scored with. */
function prepareSearch(
  router: OVGEdgeRouter,
  gEdge: Edge,
  ends: { source: OVGNode; target: OVGNode; overlap: boolean; nodeLabelBoxCount: number },
  orientations: { from: Orientation; to: Orientation }
): SearchSetup {
  const { work } = router;
  const gSource = gEdge.from;
  const gTarget = gEdge.to;
  resetSearchState(router);
  const hasLabels =
    gEdge.sourceArrowheadLabel !== undefined || gEdge.targetArrowheadLabel !== undefined;
  const nonAncestors = hasLabels ? filterEdgeAncestorsGuarded(gEdge, router.graph.nodes, work) : [];
  const isSourceDescendantOfTarget = routeSearchIsDescendantOf(work, gSource, gTarget);
  const isTargetDescendantOfSource = routeSearchIsDescendantOf(work, gTarget, gSource);
  // Cluster nodes sharing routes is nice.
  const clusters = sourceAndTargetClusterNodesGuarded(router.graph, gSource, gTarget, work);
  const undesirable = isUndesirableClusterArrangement(gSource, gTarget);
  const rules = portRules(router, gEdge, orientations, clusters, undesirable);
  const axes = idealTurnAxes(gSource, gTarget);
  const scan = { gSource, gTarget, ...clusters, undesirableClusterArrangement: undesirable };
  const used = usedPorts(router, scan, ends.source, ends.target);
  const symmetrical = centerSymmetricalPorts(router, gSource, gTarget, used);
  router.fixedOverlaps ??= fixedOverlapsForRoute(router.graph.nodes, work);
  return {
    gEdge,
    gSource,
    gTarget,
    ...ends,
    nonAncestors,
    sourceContainer: gSource.container,
    targetContainer: gTarget.container,
    isSourceDescendantOfTarget,
    isTargetDescendantOfSource,
    ...clusters,
    ...rules,
    idealTurnAxes: axes,
    used,
    symmetrical,
    fixedOverlaps: router.fixedOverlaps,
  };
}

/** The state of the popped node: where it came from and what routes it is on. */
function popState(
  router: OVGEdgeRouter,
  s: SearchSetup,
  node: OVGNode,
  isFromHorizontal: boolean,
  leastDistance: number
): PopState {
  const { scratch, work } = router;
  const lastNode = isFromHorizontal
    ? scratch.horizontalHops[node.index]
    : scratch.verticalHops[node.index];
  const occupiedEdges: Edge[] = [];
  if (node !== s.source && node !== s.target) {
    for (const route of router.index.routesAtNode(node)) {
      work.step();
      occupiedEdges.push(route.gEdge);
    }
  }
  const areAllOccupiedRoutesShareable = edgeCanOverlapEdgesGuarded(
    s.gEdge,
    occupiedEdges,
    s.sourceClusterNodes,
    s.targetClusterNodes,
    work
  );
  return {
    node,
    lastNode,
    isFromHorizontal,
    leastDistance,
    isOnNodeOfRoute: occupiedEdges.length > 0,
    areAllOccupiedRoutesShareable,
  };
}

/** Pops the least state; a failure other than a work limit is an invariant violation. */
function popLeast(router: OVGEdgeRouter, gEdge: Edge) {
  try {
    return router.scratch.queue.pop(router.work);
  } catch (error) {
    // Go returns the search's own limit as it is; anything else, the stage's limit included,
    // becomes the invariant violation.
    if (error instanceof RenderWorkBudgetError || error instanceof RouteSearchWorkLimitError) {
      throw error;
    }
    const message = error instanceof Error ? error.message : String(error);
    throw new InvariantError(`Path not found for '${edgeDebugId(gEdge)}'. Error ${message}`);
  }
}

/** Runs the queue from the source to the target. */
function runQueue(router: OVGEdgeRouter, s: SearchSetup): FoundRoute {
  const { scratch, work } = router;
  const queue = scratch.queue;
  scratch.nodeContext[s.source.index] = {
    verticalDistance: Infinity,
    horizontalDistance: Infinity,
    verticalEntry: undefined,
    horizontalEntry: undefined,
  };
  scratch.touchedNodes.push(s.source.index);
  queue.reset();
  // A node can be visited twice, once from each direction. The vertical state is queued first,
  // which makes the source's preference on equal costs explicit.
  queue.push(0, s.source, false, work);
  queue.push(0, s.source, true, work);
  while (!queue.empty()) {
    work.step();
    const least = popLeast(router, s.gEdge);
    if (least.node === s.target) {
      return { nodes: bestRoute(router, s), distance: least.priority };
    }
    const p = popState(router, s, least.node, least.isHorizontal, least.priority);
    for (const e of least.node.edges ?? []) relaxHop(router, s, p, e);
  }
  throw new RoutingError(`path not found for '${edgeDebugId(s.gEdge)}'. Queue is empty`);
}

/**
 * Go's `search`: the cheapest route for `gEdge`, by the quick route when there is one, else
 * by Dijkstra's search from the source's center to the target's.
 */
export function search(router: OVGEdgeRouter, gEdge: Edge): FoundRoute {
  const gSource = gEdge.from;
  const gTarget = gEdge.to;
  const source = router.ovg.centers.get(gSource) as OVGNode;
  const target = router.ovg.centers.get(gTarget) as OVGNode;
  const nodeLabelBoxCount = countNodeLabelBoxes(router, gSource, gTarget);
  // Overlapping ends are allowed.
  const from = orientation(gSource, gTarget);
  const to = orientation(gTarget, gSource);
  const overlap = from === Orientation.NONE || to === Orientation.NONE;
  const quick = quickRoute(router, gEdge, overlap, from);
  if (quick !== undefined) return quick;
  const s = prepareSearch(
    router,
    gEdge,
    { source, target, overlap, nodeLabelBoxCount },
    { from, to }
  );
  return runQueue(router, s);
}
