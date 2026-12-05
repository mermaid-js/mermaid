// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/binpack.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/binpack.go (d2 411e9ce52): the route
// segments bin packing keeps clear. `packedLeavesBlockFixedRoutes`,
// `blocksRoutesWithDeltasGuarded`, `estimateRouteSegments`, `routedEdgeSegments` and
// `estimateEdgeSegments`.
//
// Go's `routedEdgeSegments` returns `layoutgraph.EdgeSegment`s, of which bin packing only
// reads the segment, so it returns the segments.

import { isDiagonal, isHorizontal, isVertical } from '../geo/orientation-methods.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { newSegment } from '../geo/segment.ts';
import type { Segment } from '../geo/segment.ts';
import { round } from '../go-math/index.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { InvariantError } from '../invariant/errors.ts';
import { COLUMN, ROW } from '../layoutgraph/cluster.ts';
import type { Cluster } from '../layoutgraph/cluster.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { NODE_GAP } from '../layoutgraph/geometry-gaps.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { labelledBoundingBoxValues } from '../layoutgraph/node-fit.ts';
import {
  center,
  isContainerNode,
  orientation,
  overlapsLine,
  passesThrough,
} from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { WorkGuard } from '../limits/work.ts';
import type { PackingPointerSnapshot } from './snapshot.ts';

/**
 * Go's `packedLeavesBlockFixedRoutes`: whether a moved leaf now lies on the route of an edge
 * that did not move with it. Checked once, before a routed compaction is accepted.
 * `originalRoutes` holds exactly the edges that moved with their nodes.
 */
export function packedLeavesBlockFixedRoutes(
  g: Graph,
  nodes: readonly Node[],
  originalPos: ReadonlyMap<Node, PackingPointerSnapshot<Point>>,
  originalRoutes: ReadonlyMap<Edge, readonly Point[]>,
  guard: WorkGuard
): boolean {
  for (const node of nodes) {
    guard.step();
    // Go's zero point for a node without a snapshot.
    const was = originalPos.get(node)?.value ?? { x: 0, y: 0 };
    const at = node.topLeft as Point;
    const moved = at.x !== was.x || at.y !== was.y;
    if (isContainerNode(node) || node.isInvisible || !moved) continue;
    if (liesOnFixedRoute(g, node, originalRoutes, guard)) return true;
  }
  return false;
}

/** Part of Go's `packedLeavesBlockFixedRoutes`: `node` lies on a route that did not move. */
function liesOnFixedRoute(
  g: Graph,
  node: Node,
  originalRoutes: ReadonlyMap<Edge, readonly Point[]>,
  guard: WorkGuard
): boolean {
  for (const edge of g.edges) {
    guard.step();
    if (originalRoutes.has(edge)) continue;
    for (let i = 1; i < edge.points.length; i++) {
      guard.step();
      if (passesThrough(node, edge.points[i - 1], edge.points[i])) return true;
    }
  }
  return false;
}

/** Whether a node of `nodes` lies on one of `segments`, with the node gap. */
function overlapsAnySegment(
  nodes: readonly Node[],
  segments: readonly Segment[],
  guard: WorkGuard
): boolean {
  for (const n of nodes) {
    guard.step();
    for (const seg of segments) {
      guard.step();
      if (overlapsLine(n, seg.start, seg.end, NODE_GAP)) return true;
    }
  }
  return false;
}

/** The smallest width and height of the packed subgraphs (Go's `xd` and `yd`). */
export interface SmallestDeltas {
  x: number;
  y: number;
}

/**
 * Go's `blocksRoutesWithDeltasGuarded`: whether `packing` where it is now lies on the likely
 * routes of `packed`, or `packed` on the likely routes of `packing`. Likely routes are the L
 * and S shapes between connected nodes. The caller computes the deltas once for the packed
 * set, which every candidate of a subgraph shares.
 */
export function blocksRoutesWithDeltasGuarded(
  g: Graph,
  packing: readonly Node[],
  packed: readonly (readonly Node[])[],
  packedSegments: readonly Segment[],
  deltas: SmallestDeltas,
  guard: WorkGuard
): boolean {
  const packingSegments = estimateRouteSegments(packing, g, deltas, guard);
  for (const nodes of packed) {
    guard.step();
    if (overlapsAnySegment(nodes, packingSegments, guard)) return true;
  }
  return overlapsAnySegment(packing, packedSegments, guard);
}

/**
 * Go's `estimateRouteSegments`: the L and S shaped estimates of the routes of every edge of
 * `nodes`, each edge once.
 */
export function estimateRouteSegments(
  nodes: readonly Node[],
  g: Graph,
  smallestGaps: SmallestDeltas,
  guard: WorkGuard
): Segment[] {
  const segments: Segment[] = [];
  const unique = new Set<Edge>();
  for (const n of nodes) {
    guard.step();
    for (const e of n.edges) {
      guard.step();
      if (unique.has(e)) continue;
      unique.add(e);
      segments.push(...estimateEdgeSegments(e, g, smallestGaps, guard));
    }
  }
  return segments;
}

/** Go's `routedEdgeSegments`: the horizontal (or vertical) segments of the routes, low end first. */
export function routedEdgeSegments(
  edges: readonly Edge[],
  horizontal: boolean,
  guard: WorkGuard
): Segment[] {
  const out: Segment[] = [];
  for (const edge of edges as readonly (Edge | undefined)[]) {
    guard.step();
    if (edge === undefined) {
      throw new InvariantError('BinPack routed segment scan encountered a nil edge');
    }
    addAxisSegments(edge.points as readonly (Point | undefined)[], horizontal, out, guard);
  }
  return out;
}

/** Part of Go's `routedEdgeSegments`: one route's segments along the axis, low end first. */
function addAxisSegments(
  points: readonly (Point | undefined)[],
  horizontal: boolean,
  out: Segment[],
  guard: WorkGuard
): void {
  for (let index = 0; index < points.length - 1; index++) {
    guard.step();
    const first = points[index];
    const second = points[index + 1];
    if (first === undefined || second === undefined) {
      throw new InvariantError('BinPack routed segment scan encountered a nil point');
    }
    const along = horizontal ? first.y === second.y : first.x === second.x;
    if (!along) continue;
    const forward = horizontal ? first.x < second.x : first.y < second.y;
    out.push(forward ? newSegment(first, second) : newSegment(second, first));
  }
}

/** Go's `clusterEndpoints` closure: a cluster's two ends along its arrangement. */
function clusterEndpoints(c: Cluster | undefined): Point[] {
  // Go reads the nil cluster's vessel and panics.
  if (c === undefined) throw new GoPanic('TALA cluster vessel has no cluster');
  const middle = center(c.vessel);
  const { tl, br } = labelledBoundingBoxValues(c.vessel, undefined, true);
  if (c.arrangement === ROW) return [newPoint(tl.x, middle.y), newPoint(br.x, middle.y)];
  if (c.arrangement === COLUMN) return [newPoint(middle.x, tl.y), newPoint(middle.x, br.y)];
  return [];
}

/** The L and S shaped estimates between two points (Go's segments 1 to 4, then 5 and 6). */
function lAndSSegments(from: Point, to: Point): Segment[] {
  const midX = round((from.x + to.x) / 2);
  const midY = round((from.y + to.y) / 2);
  return [
    newSegment(from, newPoint(from.x, to.y)),
    newSegment(newPoint(from.x, to.y), to),
    newSegment(from, newPoint(to.x, from.y)),
    newSegment(newPoint(to.x, from.y), to),
    newSegment(newPoint(midX, from.y), newPoint(midX, to.y)),
    newSegment(newPoint(from.x, midY), newPoint(to.x, midY)),
  ];
}

/**
 * Go's `estimateEdgeSegments`: the estimated route segments of a diagonal edge (an L or S
 * shape), or of a straight edge long enough to hold another subgraph. A cluster vessel may be
 * reached from either end of its arrangement.
 */
function estimateEdgeSegments(
  e: Edge,
  g: Graph,
  smallestGaps: SmallestDeltas,
  guard: WorkGuard
): Segment[] {
  guard.step();
  if (e.from.topLeft === undefined || e.to.topLeft === undefined) {
    throw new InvariantError('BinPack segment estimate encountered an incomplete edge');
  }
  const o = orientation(e.from, e.to);
  // A straight line only matters when it is long: it may then fit other subgraphs.
  if (!isDiagonal(o) && !e.from.isClusterVessel && !e.to.isClusterVessel) {
    const from = center(e.from);
    const to = center(e.to);
    if (isHorizontal(o) && Math.abs(from.x - to.x) > smallestGaps.x) {
      return [newSegment(from, to)];
    }
    if (isVertical(o) && Math.abs(from.y - to.y) > smallestGaps.y) {
      return [newSegment(from, to)];
    }
    return [];
  }
  const fromPoints = e.from.isClusterVessel
    ? clusterEndpoints(g.clusters.get(e.from))
    : [center(e.from)];
  const toPoints = e.to.isClusterVessel ? clusterEndpoints(g.clusters.get(e.to)) : [center(e.to)];
  const segments: Segment[] = [];
  for (const from of fromPoints) {
    for (const to of toPoints) {
      guard.step();
      segments.push(...lAndSSegments(from, to));
    }
  }
  return segments;
}
