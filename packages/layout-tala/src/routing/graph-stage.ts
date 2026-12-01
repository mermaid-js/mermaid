// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/graph_stage.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/graph_stage.go (d2 411e9ce52): the
// whole-graph routing stage (`SubgraphRouteObserver`, `RouteCompletionObserver`,
// `GraphRouteOptions`, `RouteGraph`, `RouteGraphWithWorkLimit`).
//
// Go's `RouteGraphWithWorkLimit` runs `layoutgraph.Validate` (topology_preflight.go) first;
// #1479 ports that preflight and adds its call at the one place marked below. Go's observers
// are interfaces with one method each and are functions here. Go's `guard.finish()` only polls
// a context, which the port does not have.

import { InvariantError } from '../invariant/errors.ts';
import { computeCellSize } from '../layoutgraph/graph-cell-size.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { doesOverlapExact } from '../layoutgraph/node-overlap.ts';
import type { Node } from '../layoutgraph/node.ts';
import { isWithinBounds } from '../layoutgraph/routing-access.ts';
import {
  originalGraph,
  restoreNodeGraphOwnershipJournal,
  splitSubgraphsTracked,
} from '../layoutgraph/subgraph-split.ts';
import type { NodeGraphOwnershipJournal } from '../layoutgraph/subgraph-split.ts';
import { routeEdgesWithResourceGuards } from './coordinator-route-edges.ts';
import { defaultOVGBuildLimits, OVGBuildGuard } from './ovg-resource.ts';
import type { OVG } from './ovg.ts';
import { MAX_ROUTE_SEARCH_WORK_UNITS } from './route-search-guard.ts';
import { routeStageGraphBoundingBox } from './route-stage-guard-bounds.ts';
import {
  MAX_EDGE_ROUTING_STAGE_WORK_UNITS,
  RouteWorkGuard,
  runAtomicRouteStageWithValidatedGeometry,
  validateRouteStageGeometry,
} from './route-stage-guard.ts';
import { hasCompleteEdgeRoute } from './standalone-router.ts';
import { OVERSHOOT_AMOUNT } from './tuning.ts';
import { validate } from '../layoutgraph/topology-preflight.ts';

/** Go's `GraphRouteOptions`: the route state the pipeline owns around a routing pass. */
export interface GraphRouteOptions {
  forceReroute: boolean;
  routesPreviouslyCompleted: boolean;
  /**
   * Go's `SubgraphRouteObserver`: called after each subgraph is routed, when its OVG and the
   * graph's routes agree.
   */
  observer?: (ovg: OVG) => void;
  /** Go's `RouteCompletionObserver`: called inside the atomic stage when routing completes. */
  completionObserver?: () => void;
}

/**
 * Go's `RouteGraph`: the whole graph-routing stage. Returns the new value of
 * `routesPreviouslyCompleted`; when it throws, the caller keeps its own.
 */
export function routeGraph(graph: Graph, options: GraphRouteOptions): boolean {
  return routeGraphWithWorkLimit(graph, options, MAX_EDGE_ROUTING_STAGE_WORK_UNITS);
}

/**
 * The early way out: routes are authoritative only after this pipeline's first routing pass.
 * True when every edge has a complete route. A graph that is routed in part is an error.
 */
function alreadyRouted(graph: Graph, guard: RouteWorkGuard): boolean {
  let routedEdges = 0;
  for (const edge of graph.edges) {
    guard.step();
    if (edge.points.length === 0) continue;
    if (!hasCompleteEdgeRoute(edge)) {
      throw new InvariantError(
        `edge ${String(edge.id)} has an incomplete route: expected at least two non-nil points, got ${edge.points.length}`
      );
    }
    routedEdges++;
  }
  if (routedEdges === graph.edges.length) return true;
  if (routedEdges !== 0) {
    throw new InvariantError(
      `graph is partially routed: ${routedEdges} of ${graph.edges.length} edges have routes`
    );
  }
  return false;
}

/**
 * The nodes of the other subgraphs inside the subgraph's bounds, grown by the overshoot. A
 * node that overlaps one of the subgraph's own may sit on a center or block a port into it,
 * so it is not an obstruction.
 */
function nearbyNodesOf(
  subgraph: Graph,
  subgraphs: readonly Graph[],
  guard: RouteWorkGuard
): Node[] {
  const { tl, br } = routeStageGraphBoundingBox(subgraph, guard);
  tl.x -= OVERSHOOT_AMOUNT;
  tl.y -= OVERSHOOT_AMOUNT;
  br.x += OVERSHOOT_AMOUNT;
  br.y += OVERSHOOT_AMOUNT;
  const overlapsSubgraph = (node: Node): boolean => {
    for (const subgraphNode of subgraph.nodes) {
      guard.step();
      if (doesOverlapExact(node, subgraphNode)) return true;
    }
    return false;
  };
  const nodesInBoundingBox: Node[] = [];
  for (const otherSubgraph of subgraphs) {
    guard.step();
    if (otherSubgraph === subgraph) continue;
    for (const node of otherSubgraph.nodes) {
      guard.step();
      if (isWithinBounds(node, tl, br) && !overlapsSubgraph(node)) nodesInBoundingBox.push(node);
    }
  }
  return nodesInBoundingBox;
}

/** Routes one subgraph of the split and tells the observer. */
function routeSubgraph(
  subgraph: Graph,
  subgraphs: readonly Graph[],
  guard: RouteWorkGuard,
  ovgGuard: OVGBuildGuard,
  observer: GraphRouteOptions['observer']
): void {
  guard.add(subgraph.nodes.length);
  const nodesInBoundingBox = nearbyNodesOf(subgraph, subgraphs, guard);
  guard.add(subgraph.nodes.length + subgraph.edges.length);
  computeCellSize(subgraph);
  const ovg = routeEdgesWithResourceGuards(
    subgraph,
    nodesInBoundingBox,
    ovgGuard,
    MAX_ROUTE_SEARCH_WORK_UNITS
  );
  // The stage's budget is looked at after routing has changed edges and before the observer.
  guard.step();
  observer?.(ovg);
}

/** A container's children, a cluster vessel's members and a sequence vessel's members. */
function membersOf(graph: Graph, node: Node): Node[] {
  const members: Node[] = [];
  if (node.isContainer) members.push(...(graph.containers.get(node) ?? []));
  if (node.isClusterVessel) members.push(...(graph.clusters.get(node)?.nodes ?? []));
  members.push(...(graph.sequences.get(node)?.nodes ?? []));
  return members;
}

/**
 * The split points its members at their temporary graph. Every member and descendant gets its
 * graph back, each once.
 */
function restoreOwners(
  graph: Graph,
  subgraphs: readonly Graph[],
  journal: NodeGraphOwnershipJournal,
  guard: RouteWorkGuard
): void {
  const seenNodes = new Set<Node>();
  const nodesToRestore: Node[] = [];
  const enqueue = (node: Node): void => {
    guard.step();
    if (seenNodes.has(node)) return;
    seenNodes.add(node);
    nodesToRestore.push(node);
  };
  for (const subgraph of subgraphs) for (const node of subgraph.nodes) enqueue(node);
  // The list grows while it is walked.
  for (const node of nodesToRestore) {
    const original = originalGraph(journal, node);
    node.graph = original.captured ? original.graph : graph;
    for (const child of membersOf(graph, node)) enqueue(child);
  }
}

/** The body of the atomic stage: split, route each subgraph that has edges, restore. */
function routeSubgraphs(graph: Graph, options: GraphRouteOptions, guard: RouteWorkGuard): void {
  const ovgGuard = new OVGBuildGuard(defaultOVGBuildLimits(), guard);
  const { graphs: subgraphs, journal } = splitSubgraphsTracked(
    graph,
    { includeContainers: true, includeNears: true, traverseTrees: false },
    guard
  );
  // The exact prior owner comes back on every way out, also for nodes reached only through
  // nears, which are not in the graph's nodes, and after a failure.
  try {
    guard.add(subgraphs.length);
    for (const subgraph of subgraphs) {
      guard.step();
      if (subgraph.edges.length === 0) continue;
      routeSubgraph(subgraph, subgraphs, guard, ovgGuard, options.observer);
    }
    restoreOwners(graph, subgraphs, journal, guard);
    options.completionObserver?.();
  } finally {
    restoreNodeGraphOwnershipJournal(journal);
  }
}

/**
 * Go's `RouteGraphWithWorkLimit`: `RouteGraph` with a budget of the caller's, shared by the
 * OVG builds, the route searches and the stage's own work on all subgraphs. On a failure every
 * route, position and owner is as it was.
 */
export function routeGraphWithWorkLimit(
  graph: Graph,
  options: GraphRouteOptions,
  workLimit: number
): boolean {
  const guard = new RouteWorkGuard('EdgeRouting', workLimit, graph.renderBudget);
  // Routes that are complete already take the early way out below, and still cross the same
  // topology, geometry and resource boundary as routes built here.
  validate('EdgeRouting', graph);
  validateRouteStageGeometry(graph, [], guard);
  if (graph.edges.length === 0) return options.routesPreviouslyCompleted;
  if (!options.forceReroute && options.routesPreviouslyCompleted && alreadyRouted(graph, guard)) {
    options.completionObserver?.();
    return true;
  }
  runAtomicRouteStageWithValidatedGeometry(graph, [], guard, (stageGuard) => {
    routeSubgraphs(graph, options, stageGuard);
  });
  return true;
}
