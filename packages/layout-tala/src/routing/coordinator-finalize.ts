// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/coordinator.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/coordinator.go (d2 411e9ce52): what
// turns the winning flavor's routes into edge points (`selectedRouteUpdate`,
// `finalizeSelectedRoutes`, `applyRouteUpdates`, `prepareSelectedRoutes`,
// `reorderSelectedRoutes`). Go's `work.bind(ctx)` and `work.check()` only poll a context, which
// the port does not have.

import { isVertical } from '../geo/orientation-methods.ts';
import type { Point } from '../geo/point.ts';
import { InvariantError } from '../invariant/errors.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { orientation } from '../layoutgraph/node-geometry.ts';
import { sortSlice } from '../go-sort/index.ts';
import { isRoutingResult } from './errors.ts';
import { canSwapEdgesGuarded, createSegmentEndpoints } from './route.ts';
import type { Route } from './route.ts';
import type { RouteSearchWorkGuard } from './route-search-guard.ts';

/** Go's `selectedRouteUpdate`: the points an edge gets. */
export interface SelectedRouteUpdate {
  edge: Edge;
  points: Point[];
}

/**
 * Go's `finalizeSelectedRoutes`: grouping, sorting, reversal and the points are charged to the
 * winning flavor's budget, and no edge changes before all of it has succeeded.
 */
export function finalizeSelectedRoutes(
  g: Graph | undefined,
  routes: readonly Route[] | undefined,
  selectedEdges: ReadonlySet<Edge> | undefined,
  work: RouteSearchWorkGuard | undefined,
  reorderParallelEdges: boolean
): void {
  applyRouteUpdates(prepareSelectedRoutes(g, routes, selectedEdges, work, reorderParallelEdges));
}

/** Go's `applyRouteUpdates`. */
export function applyRouteUpdates(updates: readonly SelectedRouteUpdate[] | undefined): void {
  for (const update of updates ?? []) update.edge.points = update.points;
}

/** The routes of `selectedEdges` among `routes`: each edge once, none missing. */
function selectedRoutesOf(
  routes: readonly Route[],
  selectedEdges: ReadonlySet<Edge>,
  work: RouteSearchWorkGuard
): Route[] {
  const selectedRoutes: Route[] = [];
  const found = new Set<Edge>();
  for (const route of routes) {
    work.step();
    if (!selectedEdges.has(route.gEdge)) continue;
    if (found.has(route.gEdge)) {
      throw new InvariantError(
        'selected edge-routing flavor produced duplicate routes for an edge'
      );
    }
    found.add(route.gEdge);
    selectedRoutes.push(route);
  }
  if (found.size !== selectedEdges.size) {
    throw new InvariantError('selected edge-routing flavor omitted a requested edge');
  }
  return selectedRoutes;
}

/**
 * Go checks each route and its nodes for nil; a route here always has its edge, its ends and
 * node points, so what is left is the length. The steps are Go's.
 */
function validateRoutes(routes: readonly Route[], work: RouteSearchWorkGuard): void {
  for (const route of routes) {
    work.step();
    if (route.ovgNodes.length < 2) {
      throw new InvariantError('selected edge-routing flavor produced an invalid route');
    }
    for (const _ of route.ovgNodes) work.step();
  }
}

function prepareUpdates(
  g: Graph,
  allRoutes: readonly Route[],
  selectedEdges: ReadonlySet<Edge> | undefined,
  work: RouteSearchWorkGuard,
  reorderParallelEdges: boolean
): SelectedRouteUpdate[] {
  const routes =
    selectedEdges === undefined ? [...allRoutes] : selectedRoutesOf(allRoutes, selectedEdges, work);
  validateRoutes(routes, work);
  if (reorderParallelEdges) reorderSelectedRoutes(g, routes, work);
  work.add(routes.length);
  const updates: SelectedRouteUpdate[] = [];
  for (const route of routes) {
    work.step();
    work.add(route.ovgNodes.length);
    updates.push({ edge: route.gEdge, points: createSegmentEndpoints(route) });
  }
  work.finish();
  return updates;
}

/**
 * Go's `prepareSelectedRoutes`: the updates of `routes` (of `selectedEdges` only, when given),
 * with parallel edges put in order when asked. The flavor's guard is finished on every way
 * out, as Go's deferred `finish` does, and a failure to finish is the error.
 */
export function prepareSelectedRoutes(
  g: Graph | undefined,
  routes: readonly Route[] | undefined,
  selectedEdges: ReadonlySet<Edge> | undefined,
  work: RouteSearchWorkGuard | undefined,
  reorderParallelEdges: boolean
): SelectedRouteUpdate[] {
  if (work === undefined) {
    throw new InvariantError('selected edge-routing flavor has no work guard');
  }
  if (g === undefined) throw new InvariantError('selected edge-routing flavor has no graph');
  try {
    return prepareUpdates(g, routes ?? [], selectedEdges, work, reorderParallelEdges);
  } catch (error) {
    try {
      work.finish();
    } catch (chargeError) {
      // A panic in Go passes the deferred finish, whatever that returns.
      if (isRoutingResult(error)) throw chargeError;
    }
    throw error;
  }
}

/** The groups of two or more routes that can trade edges, each route in one group at most. */
function swappableBuckets(routes: readonly Route[], work: RouteSearchWorkGuard): Route[][] {
  const buckets: Route[][] = [];
  const grouped = new Set<Route>();
  for (const [index, route] of routes.entries()) {
    work.step();
    if (grouped.has(route)) continue;
    const bucket = [route];
    grouped.add(route);
    for (let i = index + 1; i < routes.length; i++) {
      const other = routes[i] as Route;
      work.step();
      if (grouped.has(other)) continue;
      if (canSwapEdgesGuarded(route, other, routes, work)) {
        bucket.push(other);
        grouped.add(other);
      }
    }
    if (bucket.length > 1) buckets.push(bucket);
  }
  return buckets;
}

/** Go's order of a bucket: left to right for a vertical pair of nodes, else top to bottom. */
function portBefore(e1: Route, e2: Route): boolean {
  const sameSource = e1.gEdge.from === e2.gEdge.from;
  if (isVertical(orientation(e1.gEdge.from, e1.gEdge.to))) {
    return sameSource ? e1.fromPort.x < e2.fromPort.x : e1.fromPort.x < e2.toPort.x;
  }
  return sameSource ? e1.fromPort.y < e2.fromPort.y : e1.fromPort.y < e2.toPort.y;
}

/** Gives the bucket's routes, in port order, the bucket's edges in graph order. */
function reorderBucket(
  bucket: Route[],
  edgeIndices: ReadonlyMap<Edge, number>,
  work: RouteSearchWorkGuard
): void {
  work.reserveSort(bucket.length);
  sortSlice(bucket, portBefore);
  work.add(bucket.length);
  const edges: Edge[] = [];
  for (const route of bucket) {
    work.step();
    edges.push(route.gEdge);
  }
  work.reserveSort(edges.length);
  sortSlice(edges, (a, b) => (edgeIndices.get(a) ?? -1) < (edgeIndices.get(b) ?? -1));
  for (const [index, route] of bucket.entries()) {
    work.step();
    const edge = edges[index] as Edge;
    if (route.gEdge.from !== edge.from) {
      work.add(route.ovgNodes.length);
      [route.fromPort, route.toPort] = [route.toPort, route.fromPort];
      route.ovgNodes.reverse();
    }
    route.gEdge = edge;
  }
}

/**
 * Go's `reorderSelectedRoutes`: parallel routes between the same two nodes trade edges, so
 * that the edges lie in the order the graph lists them.
 */
export function reorderSelectedRoutes(
  g: Graph,
  routes: readonly Route[],
  work: RouteSearchWorkGuard
): void {
  work.add(routes.length);
  const buckets = swappableBuckets(routes, work);
  work.add(g.edges.length);
  const edgeIndices = new Map<Edge, number>();
  for (const [index, edge] of g.edges.entries()) {
    work.step();
    edgeIndices.set(edge, index);
  }
  for (const bucket of buckets) {
    work.step();
    reorderBucket(bucket, edgeIndices, work);
  }
}
