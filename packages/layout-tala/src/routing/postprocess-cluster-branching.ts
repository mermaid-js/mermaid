// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/postprocess.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/postprocess.go (d2 411e9ce52): the
// `FixClusterEdgeBranching` stage (`FixClusterEdgeBranching`,
// `fixClusterEdgeBranchingWithLimit`, `fixClusterEdgeBranchingGuarded`). Where a node's
// four-point routes to one cluster branch both ahead of and behind the node, they are made to
// branch at one common point, the cheapest that crosses no node and makes no route dearer.
//
// Go walks its map of clusters in no order; a node's routes to two clusters are other edges,
// but each choice reads every route's cost, so the order could change a result. The port
// walks the clusters in the order the node's edges reach them, one of the orders Go allows.

import { copyPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { Cluster } from '../layoutgraph/cluster.ts';
import { ROW } from '../layoutgraph/cluster.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import { adjacent } from '../layoutgraph/node-geometry.ts';
import { estimateRouteCostGuarded, routeIntersectsNodeGuarded } from './cluster-route-guard.ts';
import { MAX_ROUTE_STAGE_WORK_UNITS, runAtomicRouteStage } from './route-stage-guard.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';

/** Go's `FixClusterEdgeBranching`: resolves route branching at cluster boundaries. */
export function routingFixClusterEdgeBranching(g: Graph): void {
  fixClusterEdgeBranchingWithLimit(g, MAX_ROUTE_STAGE_WORK_UNITS);
}

/** Go's `fixClusterEdgeBranchingWithLimit`. */
export function fixClusterEdgeBranchingWithLimit(g: Graph, workLimit: number): void {
  runAtomicRouteStage('FixClusterEdgeBranching', g, [], workLimit, (guard) => {
    fixClusterEdgeBranchingGuarded(g, guard);
  });
}

/** The routes of one cluster at a node, and whether the node is their source. */
interface ClusterRoutes {
  readonly cluster: Cluster;
  readonly edges: Edge[];
  isFrom: boolean;
}

function clusterRoutes(n: Node, guard: RouteWorkGuard): ClusterRoutes[] {
  const byCluster = new Map<Cluster, ClusterRoutes>();
  for (const e of n.edges) {
    guard.step();
    if (e.points.length !== 4) continue;
    const cluster = adjacent(n, e).cluster;
    if (cluster === undefined || cluster.desiredArrangement !== cluster.arrangement) continue;
    let routes = byCluster.get(cluster);
    if (routes === undefined) {
      routes = { cluster, edges: [], isFrom: false };
      byCluster.set(cluster, routes);
    }
    // Go's `isFrom[cluster]` is the last edge's.
    routes.isFrom = e.from === n;
    routes.edges.push(e);
  }
  return [...byCluster.values()];
}

function coordinate(routes: ClusterRoutes, p: Point): number {
  return routes.cluster.arrangement === ROW ? p.x : p.y;
}

/** The routes branch both behind and ahead of the node's port. */
function branchesBothWays(routes: ClusterRoutes, guard: RouteWorkGuard): boolean {
  let backOfCenterFound = false;
  let frontOfCenterFound = false;
  for (const e of routes.edges) {
    guard.step();
    const first = coordinate(routes, e.points[0] as Point);
    const last = coordinate(routes, e.points[3] as Point);
    const [near, far] = routes.isFrom ? [first, last] : [last, first];
    if (far < near) backOfCenterFound = true;
    if (far > near) frontOfCenterFound = true;
  }
  return backOfCenterFound && frontOfCenterFound;
}

/** Moves the route's branch point to `p`, and its other bend onto `p`'s line. */
function branchAt(routes: ClusterRoutes, e: Edge, p: Point): void {
  const row = routes.cluster.arrangement === ROW;
  const [moved, other] = routes.isFrom ? [1, 2] : [2, 1];
  e.points[moved] = copyPoint(p);
  const bend = e.points[other] as Point;
  if (row) bend.y = p.y;
  else bend.x = p.x;
}

interface Originals {
  readonly p1: Map<Edge, Point>;
  readonly p2: Map<Edge, Point>;
}

function reset(routes: ClusterRoutes, originals: Originals, guard: RouteWorkGuard): void {
  for (const e of routes.edges) {
    guard.step();
    e.points[1] = copyPoint(originals.p1.get(e) as Point);
    e.points[2] = copyPoint(originals.p2.get(e) as Point);
  }
}

/** The cost of branching every route at `p`, or undefined when one would get worse. */
function branchCost(
  g: Graph,
  routes: ClusterRoutes,
  p: Point,
  guard: RouteWorkGuard
): number | undefined {
  let cost = 0;
  for (const e of routes.edges) {
    guard.step();
    const originalCost = estimateRouteCostGuarded(g.edges, e, guard);
    if (e.points[routes.isFrom ? 1 : 2] === p) {
      cost += originalCost;
      continue;
    }
    branchAt(routes, e, p);
    if (routeIntersectsNodeGuarded(g.nodes, e, guard)) return undefined;
    const newCost = estimateRouteCostGuarded(g.edges, e, guard);
    cost += newCost;
    if (newCost > originalCost) return undefined;
  }
  return cost;
}

function fixBranching(g: Graph, routes: ClusterRoutes, guard: RouteWorkGuard): void {
  if (!branchesBothWays(routes, guard)) return;
  const originals: Originals = { p1: new Map(), p2: new Map() };
  const potentialMovePoints: Point[] = [];
  for (const e of routes.edges) {
    guard.step();
    potentialMovePoints.push(e.points[routes.isFrom ? 1 : 2] as Point);
    originals.p1.set(e, copyPoint(e.points[1] as Point));
    originals.p2.set(e, copyPoint(e.points[2] as Point));
  }
  let bestPoint: Point | undefined;
  let bestPointCost = 0;
  for (const p of potentialMovePoints) {
    guard.step();
    reset(routes, originals, guard);
    const cost = branchCost(g, routes, p, guard);
    if (cost === undefined) continue;
    if (bestPoint === undefined || cost < bestPointCost) {
      bestPoint = p;
      bestPointCost = cost;
    }
  }
  reset(routes, originals, guard);
  if (bestPoint === undefined) return;
  for (const e of routes.edges) {
    guard.step();
    branchAt(routes, e, bestPoint);
  }
}

/** Go's `fixClusterEdgeBranchingGuarded`. */
export function fixClusterEdgeBranchingGuarded(g: Graph, guard: RouteWorkGuard): void {
  for (const n of g.nodes) {
    guard.step();
    if (n.edges.length <= 1 || n.cluster !== undefined) continue;
    for (const routes of clusterRoutes(n, guard)) {
      guard.step();
      fixBranching(g, routes, guard);
    }
  }
}
