// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_edge_router.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_edge_router.go (d2 411e9ce52): the
// OVG edge router of one route flavor (`ovgEdgeRouter`), how it is made
// (`newSharingOVGEdgeRouter`) and the edge orders of the flavors (`sortEdges`). The router's
// methods are functions of it in the files that share this file's name: the search in
// ovg-edge-router-search*.ts, the routes it keeps in ovg-edge-router-routes.ts, the ports in
// ovg-edge-router-ports.ts, and `generateRoutes`, `quickRoute` and `routeLine` in
// ovg-edge-router-generate.ts. Slingshot routes are in slingshot.ts.
//
// Go borrows its port maps and search arrays from pools (`portMapPool`, typedpool scratch);
// here each search makes its own, and the router owns its search scratch
// (route-search-scratch.ts). Go's `bindWork` and `checkEdgeRoutingCanceled` only switch and
// poll contexts, which the port does not have.

import type { Point } from '../geo/point.ts';
import type { PositionedArrowheadLabel } from '../labeling/arrowhead.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import {
  graphCrossingCost,
  graphNonCenterPortCost,
  graphTurnCost,
} from '../layoutgraph/graph-costs.ts';
import type { Node } from '../layoutgraph/node.ts';
import { edgeEuclideanDistance } from '../layoutgraph/routing-access.ts';
import { sortStableFunc } from '../xsort/xsort.ts';
import type { RouteGenerationFlavor } from './coordinator-flavors.ts';
import { newSharedOVGCrossingIndex } from './ovg-crossing-index.ts';
import type { OVGCrossingIndex, OVGRouterShared } from './ovg-crossing-index.ts';
import { OVGEdgeSet } from './ovg-edge-set.ts';
import type { OVG } from './ovg.ts';
import type { Route } from './route.ts';
import type { RouteDirectionIndex } from './route-directions.ts';
import type { RouteLabelBoxes } from './route-label-boxes.ts';
import { addRoute } from './ovg-edge-router-routes.ts';
import { pointClassesFor, RouteSearchIndex } from './route-search-index.ts';
import type { RouteSearchWorkGuard } from './route-search-guard.ts';
import { newRouteSearchScratch } from './route-search-scratch.ts';
import type { RouteSearchScratch } from './route-search-scratch.ts';

/** Go's `ovgEdgeRouter`. */
export interface OVGEdgeRouter {
  readonly flavor: RouteGenerationFlavor;
  readonly graph: Graph;
  readonly ovg: OVG;
  /** The edges to route, in the flavor's order. */
  readonly edges: Edge[];
  readonly routes: Route[];
  readonly routedEdges: Edge[];
  readonly positionedLabels: PositionedArrowheadLabel[];
  readonly turnCost: number;
  readonly crossingCost: number;
  readonly nonCenterPortCost: number;
  /** The route segments, for overlap and crossing queries. */
  readonly edgeSet: OVGEdgeSet;
  /** The OVG edges the routes cross. */
  readonly crossings: OVGCrossingIndex;
  /** Where the routes are (Go's point classes, edge flags and their maps). */
  readonly index: RouteSearchIndex;
  fixedOverlaps: ReadonlySet<Node> | undefined;
  readonly routeDirections: Map<Route, RouteDirectionIndex>;
  readonly scratch: RouteSearchScratch;
  /** Labels are placed already, and routes go round node labels (the standalone router). */
  considerNodeLabels: boolean;
  labelBoxes: RouteLabelBoxes | undefined;
  readonly work: RouteSearchWorkGuard;
}

/** The three-way switch of Go's comparators: 0 for equal values and for NaN. */
function threeWay(a: number, b: number): number {
  if (a < b) return -1;
  if (b < a) return 1;
  return 0;
}

/** Go's `TopDownLeftRight` order: by the upper end's row, then column, then the lower end. */
function compareTopDown(a: Edge, b: Edge): number {
  const y = (n: Node): number => (n.topLeft as Point).y;
  const x = (n: Node): number => (n.topLeft as Point).x;
  const ends = (e: Edge): [Node, Node] => (y(e.from) > y(e.to) ? [e.to, e.from] : [e.from, e.to]);
  const [aFrom, aTo] = ends(a);
  const [bFrom, bTo] = ends(b);
  if (y(aFrom) !== y(bFrom)) return threeWay(y(aFrom), y(bFrom));
  if (aFrom !== bFrom) return threeWay(x(aFrom), x(bFrom));
  if (y(aTo) === y(bTo)) return threeWay(x(aTo), x(bTo));
  return threeWay(y(aTo), y(bTo));
}

/**
 * Go's `sortEdges`: the flavor's order (stable), then the edges at a cluster member first.
 * `Default` keeps the input order before the cluster pass.
 */
export function sortEdges(
  flavor: RouteGenerationFlavor,
  edges: Edge[],
  clusterNodes: ReadonlySet<Node>
): void {
  if (flavor === 'ShortestToLongest') {
    sortStableFunc(edges, (a, b) => threeWay(edgeEuclideanDistance(a), edgeEuclideanDistance(b)));
  } else if (flavor === 'LongestToShortest') {
    sortStableFunc(edges, (a, b) => threeWay(edgeEuclideanDistance(b), edgeEuclideanDistance(a)));
  } else if (flavor === 'TopDownLeftRight') {
    sortStableFunc(edges, compareTopDown);
  }
  const atCluster = (e: Edge): boolean => clusterNodes.has(e.from) || clusterNodes.has(e.to);
  sortStableFunc(edges, (a, b) => {
    const connectedA = atCluster(a);
    const connectedB = atCluster(b);
    if (connectedA && !connectedB) return -1;
    if (!connectedA && connectedB) return 1;
    return 0;
  });
}

/** The members of the graph's clusters, one step for each cluster and each member. */
function clusterMembers(g: Graph, guard: RouteSearchWorkGuard): Set<Node> {
  const clusterNodes = new Set<Node>();
  for (const cluster of g.clusters.values()) {
    guard.step();
    for (const node of cluster.nodes) {
      guard.step();
      clusterNodes.add(node);
    }
  }
  return clusterNodes;
}

/** The charges for the flavor's sort: one step per edge and its ends' edges, two sorts. */
function reserveEdgeOrder(edges: readonly Edge[], guard: RouteSearchWorkGuard): void {
  for (const edge of edges) {
    guard.step();
    guard.reserveSum(edge.from.edges.length, edge.to.edges.length);
  }
  guard.reserveSort(edges.length);
  guard.reserveSort(edges.length);
}

/**
 * Go's `newSharingOVGEdgeRouter`: the router of `guard`'s flavor for `edges`, with the routes
 * that exist already (tree and loop routes) added. The OVG's indexes are shared with the other
 * flavors through `shared`. A failure finishes the guard, as Go's deferred `finish` does.
 */
export function newSharingOVGEdgeRouter(
  guard: RouteSearchWorkGuard,
  ovg: OVG,
  g: Graph,
  existingRoutes: readonly Route[],
  edges: readonly Edge[],
  shared: OVGRouterShared | undefined
): OVGEdgeRouter {
  try {
    guard.add(edges.length);
    const orderedEdges = [...edges];
    const clusterNodes = clusterMembers(g, guard);
    reserveEdgeOrder(orderedEdges, guard);
    sortEdges(guard.flavor as RouteGenerationFlavor, orderedEdges, clusterNodes);
    const crossings = newSharedOVGCrossingIndex(ovg, shared, guard);
    const router: OVGEdgeRouter = {
      flavor: guard.flavor as RouteGenerationFlavor,
      graph: g,
      ovg,
      edges: orderedEdges,
      routes: [],
      routedEdges: [],
      positionedLabels: [],
      turnCost: graphTurnCost(g),
      crossingCost: graphCrossingCost(g),
      nonCenterPortCost: graphNonCenterPortCost(g),
      edgeSet: new OVGEdgeSet(),
      crossings,
      index: new RouteSearchIndex(pointClassesFor(ovg, shared), crossings.edges),
      fixedOverlaps: undefined,
      routeDirections: new Map(),
      scratch: newRouteSearchScratch(),
      considerNodeLabels: false,
      labelBoxes: undefined,
      work: guard,
    };
    for (const route of existingRoutes) {
      guard.step();
      addRoute(router, route);
    }
    return router;
  } catch (error) {
    guard.finish();
    throw error;
  }
}
