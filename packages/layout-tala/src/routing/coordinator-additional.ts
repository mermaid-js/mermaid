// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/coordinator.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/coordinator.go (d2 411e9ce52):
// `routeAdditionalEdgesWithLimits` and `routeAdditionalEdgesWithResourceLimits`, which route
// some edges of a graph whose other edges keep their routes. The kept routes join the OVG as
// obstacles, the chosen loops are planned by rule, and the flavor routers search the rest,
// going round placed node labels (`considerNodeLabels`). Go's standalone router `RouteEdges`
// is its only caller, and `RouteEdges` is not ported (D783), so no render reaches this file and
// it is not in the engine's bundle. It stays for the reroute cases of the conformance harness
// (`packages/conformance/src/tala/reroutes.spec.ts`): they are the only oracle evidence for the
// route search with node-label boxes, which is ported and which nothing else switches on.

import type { Point } from '../geo/point.ts';
import { precisionCompare, PRECISION } from '../geo/precision.ts';
import { center } from '../layoutgraph/node-geometry.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import {
  graphCrossingCost,
  graphNonCenterPortCost,
  graphTurnCost,
} from '../layoutgraph/graph-costs.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import { routeSelected } from '../loops/loops.ts';
import { finalizeSelectedRoutes } from './coordinator-finalize.ts';
import { routeFlavorsOf } from './coordinator-route-edges.ts';
import {
  generateRouteFlavorResponses,
  successfulRouteFlavorResponses,
} from './coordinator-workers.ts';
import { RoutingError } from './errors.ts';
import { makeLoopRoute } from './loop-router.ts';
import { buildOVGFromGraphWithLimits } from './ovg-build.ts';
import { newOVGRouterShared } from './ovg-crossing-index.ts';
import { newSharingOVGEdgeRouter } from './ovg-edge-router.ts';
import type { OVGEdgeRouter } from './ovg-edge-router.ts';
import { newOVGNode } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import type { OVGBuildGuard, OVGBuildLimits } from './ovg-resource.ts';
import type { OVG } from './ovg.ts';
import type { Route } from './route.ts';
import { MAX_ROUTE_SEARCH_WORK_UNITS, RouteSearchWorkGuard } from './route-search-guard.ts';
import { releaseRouterScratch } from './route-search-scratch.ts';
import type { WorkBudget } from './work.ts';

/** Go's `routeAdditionalEdgesWithLimits`: each flavor with the default search budget. */
export function routeAdditionalEdgesWithLimits(
  g: Graph,
  edges: readonly Edge[],
  limits: OVGBuildLimits,
  aggregate?: WorkBudget
): OVG {
  return routeAdditionalEdgesWithResourceLimits(
    g,
    edges,
    limits,
    MAX_ROUTE_SEARCH_WORK_UNITS,
    aggregate
  );
}

/**
 * Charges the plan of one node's loops: the plan sorts the incident edges and the occupied
 * bands once for each node, and inspects the path of each loop that stays.
 */
function reserveLoopPlan(node: Node, newEdges: ReadonlySet<Edge>, guard: OVGBuildGuard): void {
  for (let i = 0; i < 2; i++) guard.reserveSortWork(node.edges.length);
  for (const incident of node.edges) {
    let units = 1;
    if (!newEdges.has(incident) && isLoop(incident)) units += incident.points.length;
    guard.reserveWork(units);
  }
}

/**
 * Seeds the chosen loops with distinct attachments (a search from a node back to itself can
 * return a single point). Returns the edges left to search and the loops' routes.
 */
function planLoops(
  edges: readonly Edge[],
  newEdges: ReadonlySet<Edge>,
  ovg: OVG,
  guard: OVGBuildGuard
): { searchEdges: readonly Edge[]; loopRoutes: Route[] } {
  if (!edges.some(isLoop)) return { searchEdges: edges, loopRoutes: [] };
  const searchEdges: Edge[] = [];
  const loopRoutes: Route[] = [];
  const planned = new Set<Node>();
  for (const e of edges) {
    guard.step();
    if (!isLoop(e)) {
      searchEdges.push(e);
      continue;
    }
    if (!planned.has(e.from)) {
      reserveLoopPlan(e.from, newEdges, guard);
      routeSelected(e.from, newEdges);
      planned.add(e.from);
    }
    if (e.points.length < 2) {
      throw new RoutingError(`loop ${String(e.id)} missing from its endpoint's incident edges`);
    }
    loopRoutes.push(makeLoopRoute(e, e.points, ovg));
  }
  return { searchEdges, loopRoutes };
}

/**
 * The route of an edge that keeps its points, as OVG nodes: its ends' centers and its points,
 * a repeated point once. A point the OVG does not have becomes a new node, joined to the one
 * before. `undefined` when all of it is one point.
 */
function keptRoute(e: Edge, ovg: OVG, guard: OVGBuildGuard): Route | undefined {
  const ovgNodes: OVGNode[] = [];
  let lastPoint: Point | undefined;
  const addPoint = (p: Point): void => {
    guard.step();
    if (lastPoint !== undefined && lastPoint.x === p.x && lastPoint.y === p.y) return;
    lastPoint = p;
    let ovgNode = ovg.occupiedPoints.get(p);
    if (ovgNode === undefined) {
      ovgNode = newOVGNode(p);
      // The base OVG was indexed before the kept routes were added.
      ovgNode.index = ovg.nodes.length;
      ovgNodes.push(ovgNode);
      guard.addNodeUnchecked(ovg, ovgNode);
    } else {
      ovgNodes.push(ovgNode);
    }
    if (ovgNodes.length > 1) {
      guard.connect(
        ovg,
        ovgNodes[ovgNodes.length - 2] as OVGNode,
        ovgNodes[ovgNodes.length - 1] as OVGNode
      );
    }
  };
  addPoint(center(e.from));
  for (const p of e.points) addPoint(p);
  addPoint(center(e.to));
  if (ovgNodes.length <= 1) return undefined;
  return {
    gEdge: e,
    ovgNodes,
    fromPort: { ...(e.points[0] as Point) },
    toPort: { ...(e.points[e.points.length - 1] as Point) },
  };
}

/**
 * Go's `routeAdditionalEdgesWithResourceLimits`: routes `edges` on the graph's OVG, round the
 * routes of every other edge and round placed node labels, and sets their points. `aggregate`
 * is the routing stage's guard, which Go finds in its context.
 */
export function routeAdditionalEdgesWithResourceLimits(
  g: Graph,
  edges: readonly Edge[],
  limits: OVGBuildLimits,
  searchWorkLimit: number,
  aggregate?: WorkBudget
): OVG {
  const newEdges = new Set(edges);
  const ovg = buildOVGFromGraphWithLimits(g, [], limits, aggregate);
  const guard = ovg.buildGuard as OVGBuildGuard;
  const { searchEdges, loopRoutes: existingRoutes } = planLoops(edges, newEdges, ovg, guard);
  for (const e of g.edges) {
    guard.step();
    if (newEdges.has(e)) continue;
    const route = keptRoute(e, ovg, guard);
    if (route !== undefined) existingRoutes.push(route);
  }

  // Cached ahead of time.
  graphCrossingCost(g);
  graphTurnCost(g);
  graphNonCenterPortCost(g);

  const flavors = routeFlavorsOf(g);
  const routers: OVGEdgeRouter[] = [];
  const shared = newOVGRouterShared();
  for (const flavor of flavors) {
    const work = new RouteSearchWorkGuard(flavor, searchWorkLimit, aggregate);
    const router = newSharingOVGEdgeRouter(work, ovg, g, existingRoutes, searchEdges, shared);
    router.considerNodeLabels = true;
    routers.push(router);
  }
  const responses = generateRouteFlavorResponses(routers, true);
  // Every worker has returned normally; the routers do not search again.
  releaseRouterScratch(routers);

  const flavorToResponse = successfulRouteFlavorResponses(responses);
  // The responses are compared in the flavors' fixed order.
  let best = undefined as (typeof responses)[number] | undefined;
  let leastDistance = Infinity;
  for (const flavor of flavors) {
    const response = flavorToResponse.get(flavor);
    if (response === undefined) continue;
    if (precisionCompare(response.distance, leastDistance, PRECISION) < 0) {
      leastDistance = response.distance;
      best = response;
    }
  }
  finalizeSelectedRoutes(g, best?.routes, newEdges, best?.work, false);
  return ovg;
}
