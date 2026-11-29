// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/coordinator.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/coordinator.go (d2 411e9ce52), lines
// 1560-1702: the `StraightEdgesFallback` stage (`StraightEdgesFallback`,
// `straightEdgesFallbackFrom`, `isStraightEdgeFallbackCandidate` and the rollback,
// `straightEdgeFallbackRollback` with `straightEdgeFallbackChange`). Each eligible edge whose
// best straight line costs less than its route takes the line
// (`tryStraightEdgeFallbackGuarded`, standalone-route-guard-straight.ts); a failure restores
// every replaced route and the routing costs.
//
// Go's comment on the stage: for each edge, each pair of ports between the source and target
// nodes is considered. An occupied port is not used, unless (1) no duplicate edge uses it and
// (2) the edge and all edges at the port have matching arrowheads. With more duplicate edges
// than ports the alternatives run out.

import type { Point } from '../geo/point.ts';
import { hasTableColumn } from '../layoutgraph/edge-arrows.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { restoreRoutingCosts, routingCosts } from '../layoutgraph/graph-costs.ts';
import type { RoutingCostState } from '../layoutgraph/graph-costs.ts';
import type { Node } from '../layoutgraph/node.ts';
import { addIsolatedTreeEdges, treeEdgeMap } from '../layoutgraph/tree-edges.ts';
import { unboundedRouteWork } from './coordinator-route-line.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';
import { tryStraightEdgeFallbackGuarded } from './standalone-route-guard-straight.ts';

/** Go's `straightEdgeFallbackChange`: a replaced route and the points it had. */
interface StraightEdgeFallbackChange {
  readonly edge: Edge;
  readonly points: Point[];
}

/** Go's `straightEdgeFallbackRollback`. Go keeps the first change apart; one list does here. */
interface StraightEdgeFallbackRollback {
  readonly graph: Graph;
  readonly costs: RoutingCostState;
  readonly changes: StraightEdgeFallbackChange[];
}

/** Go's `restore`: the changes in reverse, then the routing costs. */
function restoreStraightEdgeFallback(rollback: StraightEdgeFallbackRollback): void {
  for (let index = rollback.changes.length - 1; index >= 0; index--) {
    const change = rollback.changes[index] as StraightEdgeFallbackChange;
    change.edge.points = change.points;
  }
  restoreRoutingCosts(rollback.graph, rollback.costs);
}

/** Go's `isStraightEdgeFallbackCandidate`. */
export function isStraightEdgeFallbackCandidate(
  edge: Edge,
  clusterNodes: ReadonlySet<Node>,
  isTreeEdge: ReadonlySet<Edge>
): boolean {
  if (clusterNodes.has(edge.from) || clusterNodes.has(edge.to)) return false;
  if (isTreeEdge.has(edge)) return false;
  if (edge.from.hierarchy !== undefined) return false;
  return !hasTableColumn(edge);
}

/**
 * Go's `StraightEdgesFallback`, under Go's unbounded `EdgeRouting` guard. `guard` is there
 * for the specs, which observe the stage through it as Go's tests do through the context.
 */
export function routingStraightEdgesFallback(
  g: Graph,
  guard: RouteWorkGuard = unboundedRouteWork('EdgeRouting')
): void {
  // Go's set of cluster members: a step for each cluster and each member.
  const clusterNodes = new Set<Node>();
  g.clusters.forEach((cluster) => {
    guard.step();
    cluster.nodes.forEach((node) => {
      guard.step();
      clusterNodes.add(node);
    });
  });
  const isTreeEdge = treeEdgeMap(g);
  addIsolatedTreeEdges(g, isTreeEdge);
  for (const [index, edge] of g.edges.entries()) {
    guard.step();
    if (!isStraightEdgeFallbackCandidate(edge, clusterNodes, isTreeEdge)) continue;
    straightEdgesFallbackFrom(g, clusterNodes, isTreeEdge, index, guard);
    return;
  }
}

/** Go's `straightEdgesFallbackFrom`: from the first candidate on, rolled back on a throw. */
function straightEdgesFallbackFrom(
  g: Graph,
  clusterNodes: ReadonlySet<Node>,
  isTreeEdge: ReadonlySet<Edge>,
  firstIndex: number,
  guard: RouteWorkGuard
): void {
  const rollback: StraightEdgeFallbackRollback = { graph: g, costs: routingCosts(g), changes: [] };
  try {
    for (let index = firstIndex; index < g.edges.length; index++) {
      const edge = g.edges[index] as Edge;
      if (index !== firstIndex) {
        guard.step();
        if (!isStraightEdgeFallbackCandidate(edge, clusterNodes, isTreeEdge)) continue;
      }
      const originalPoints = edge.points;
      if (tryStraightEdgeFallbackGuarded(g, edge, guard)) {
        rollback.changes.push({ edge, points: originalPoints });
      }
    }
  } catch (error) {
    restoreStraightEdgeFallback(rollback);
    throw error;
  }
}
