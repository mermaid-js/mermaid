// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/coordinator.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/coordinator.go (d2 411e9ce52), lines
// 1783-2009: the `Crosshatch` stage (`Crosshatch`, `crosshatchWithWorkLimit`,
// `externalEdgesForClusterGuarded`, `groupEdgesByClusterPortGuarded`,
// `convertToStraightLineGuarded`, `findLineBorderIntersection` and
// `straightLineIntersectsNonAncestorNodesGuarded`). Where several of a cluster's external
// edges leave one port of a member, each becomes a straight line between the borders of its
// nodes, unless the line crosses a node that is neither an end nor an ancestor of one.

import type { Point } from '../geo/point.ts';
import { InvariantError } from '../invariant/errors.ts';
import type { Cluster } from '../layoutgraph/cluster.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { sortNodesById } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { passesThrough } from '../layoutgraph/node-geometry.ts';
import { sourcePort, targetPort } from '../layoutgraph/routing-access.ts';
import { sortSlice } from '../go-sort/sort.ts';
import { PointMap } from './ovg.ts';
import { MAX_ROUTE_STAGE_WORK_UNITS, runAtomicRouteStage } from './route-stage-guard.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';
import { isDescendantOfWithRouteGuard } from './tunnel.ts';

/** Go's `Crosshatch`. */
export function routingCrosshatch(g: Graph): void {
  crosshatchWithWorkLimit(g, MAX_ROUTE_STAGE_WORK_UNITS);
}

/** Go's `crosshatchWithWorkLimit`: the stage under one atomic route stage guard. */
export function crosshatchWithWorkLimit(g: Graph, workLimit: number): void {
  runAtomicRouteStage('Crosshatch', g, [], workLimit, (guard) => {
    const vessels: Node[] = [];
    for (const vessel of g.clusters.keys()) {
      guard.step();
      vessels.push(vessel);
    }
    sortNodesById(vessels);
    for (const vessel of vessels) {
      guard.step();
      const cluster = g.clusters.get(vessel);
      if (cluster === undefined) {
        throw new InvariantError('nil cluster while crosshatching routes');
      }
      crosshatchCluster(g, cluster, guard);
    }
  });
}

function crosshatchCluster(g: Graph, cluster: Cluster, guard: RouteWorkGuard): void {
  const externalEdges = externalEdgesForClusterGuarded(cluster, guard);
  if (externalEdges.length < 2) return;
  const portToEdges = groupEdgesByClusterPortGuarded(cluster, externalEdges, guard);
  const ports: Point[] = [];
  for (const port of portToEdges.ports) {
    guard.step();
    ports.push(port);
  }
  sortSlice(ports, (a, b) => (a.x !== b.x ? a.x < b.x : a.y < b.y));
  for (const port of ports) {
    const edges = portToEdges.byPort.get(port) ?? [];
    if (edges.length < 2) continue;
    for (const edge of edges) convertToStraightLineGuarded(g, edge, guard);
  }
}

/** Go's `externalEdgesForClusterGuarded`: the edges of the cluster's abductions. */
export function externalEdgesForClusterGuarded(cluster: Cluster, guard: RouteWorkGuard): Edge[] {
  const externalEdges: Edge[] = [];
  for (const abduction of cluster.edgeAbductions) {
    guard.step();
    if ((abduction as typeof abduction | undefined)?.edge === undefined) {
      throw new InvariantError('nil cluster edge abduction while crosshatching routes');
    }
    externalEdges.push(abduction.edge);
  }
  return externalEdges;
}

/** Go's `map[geo.Point][]*Edge` of `groupEdgesByClusterPortGuarded`, ports in first-seen order. */
export interface ClusterPortEdges {
  readonly byPort: PointMap<Edge[]>;
  readonly ports: Point[];
}

/** The port of `edge` at the first member of `cluster` it ends at. */
function clusterPortOf(cluster: Cluster, edge: Edge, guard: RouteWorkGuard): Point | undefined {
  for (const clusterNode of cluster.nodes) {
    guard.step();
    if (edge.from === clusterNode) return sourcePort(edge);
    if (edge.to === clusterNode) return targetPort(edge);
  }
  return undefined;
}

/**
 * Go's `groupEdgesByClusterPortGuarded`: the edges by the port at their cluster member. Go's
 * map has no order; the caller sorts the ports.
 */
export function groupEdgesByClusterPortGuarded(
  cluster: Cluster,
  edges: readonly Edge[],
  guard: RouteWorkGuard
): ClusterPortEdges {
  const portToEdges: ClusterPortEdges = { byPort: new PointMap(), ports: [] };
  for (const edge of edges) {
    guard.step();
    if ((edge as Edge | undefined) === undefined) {
      throw new InvariantError('nil edge while grouping cluster ports');
    }
    const clusterPort = clusterPortOf(cluster, edge, guard);
    if (clusterPort === undefined) continue;
    const list = portToEdges.byPort.get(clusterPort);
    if (list === undefined) {
      portToEdges.byPort.set(clusterPort, [edge]);
      portToEdges.ports.push(clusterPort);
    } else list.push(edge);
  }
  return portToEdges;
}

function center(node: Node, topLeft: Point): Point {
  return { x: topLeft.x + node.width / 2, y: topLeft.y + node.height / 2 };
}

/**
 * Go's `convertToStraightLineGuarded`: the edge becomes the line between its nodes' borders,
 * on the line between their centers, unless that line crosses an unrelated node.
 */
export function convertToStraightLineGuarded(g: Graph, edge: Edge, guard: RouteWorkGuard): void {
  guard.step();
  const fromTopLeft = edge.from.topLeft;
  const toTopLeft = edge.to.topLeft;
  if (fromTopLeft === undefined || toTopLeft === undefined) {
    throw new InvariantError('invalid edge while crosshatching routes');
  }
  const fromCenter = center(edge.from, fromTopLeft);
  const toCenter = center(edge.to, toTopLeft);
  const fromBorder = findLineBorderIntersection(fromCenter, toCenter, edge.from);
  const toBorder = findLineBorderIntersection(toCenter, fromCenter, edge.to);
  if (straightLineIntersectsNonAncestorNodesGuarded(g, edge, fromBorder, toBorder, guard)) return;
  edge.points = [fromBorder, toBorder];
}

/**
 * Go's `findLineBorderIntersection`: where the ray from `nodeCenter` towards `targetPoint`
 * leaves the node's box; `nodeCenter` itself when there is no such point.
 */
export function findLineBorderIntersection(
  nodeCenter: Point,
  targetPoint: Point,
  node: Node
): Point {
  const dx = targetPoint.x - nodeCenter.x;
  const dy = targetPoint.y - nodeCenter.y;
  if (dx === 0 && dy === 0) return nodeCenter;
  const topLeft = node.topLeft as Point;
  const left = topLeft.x;
  const right = topLeft.x + node.width;
  const top = topLeft.y;
  const bottom = topLeft.y + node.height;
  let t = Infinity;
  if (dx > 0) t = Math.min(t, (right - nodeCenter.x) / dx);
  else if (dx < 0) t = Math.min(t, (left - nodeCenter.x) / dx);
  if (dy > 0) t = Math.min(t, (bottom - nodeCenter.y) / dy);
  else if (dy < 0) t = Math.min(t, (top - nodeCenter.y) / dy);
  if (t === Infinity || t <= 0) return nodeCenter;
  return { x: nodeCenter.x + t * dx, y: nodeCenter.y + t * dy };
}

/**
 * Go's `straightLineIntersectsNonAncestorNodesGuarded`: the line passes through a node that is
 * neither an end of `edge` nor an ancestor of one.
 */
export function straightLineIntersectsNonAncestorNodesGuarded(
  g: Graph,
  edge: Edge,
  p1: Point,
  p2: Point,
  guard: RouteWorkGuard
): boolean {
  for (const node of g.nodes) {
    guard.step();
    const fromDescendant = isDescendantOfWithRouteGuard(edge.from, node, guard);
    const toDescendant = isDescendantOfWithRouteGuard(edge.to, node, guard);
    if (fromDescendant || toDescendant) continue;
    if (node === edge.from || node === edge.to) continue;
    if (passesThrough(node, p1, p2)) return true;
  }
  return false;
}
