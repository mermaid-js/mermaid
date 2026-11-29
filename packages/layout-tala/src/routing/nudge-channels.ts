// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/nudge_channels.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/nudge_channels.go (d2 411e9ce52): the
// constants, `channelInputTooLarge`, `channelCoordinate`, `channelInventoryIsClosed` and the
// union-find `root` both channel passes use (`channelRoot`). The
// stage is in nudge-channels-stage.ts, the channel problem in nudge-channels-problem.ts, its
// solution in nudge-channels-solve.ts and its checks in nudge-channels-safety.ts.
//
// `channelInventoryIsClosed` walks the snapshot's maps, which Go iterates in no order; it
// returns false at the first owner outside the graph, so the order changes only the units
// charged before that return, never the result.

import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { RouteMutationSnapshot, RouteWorkGuard } from './route-stage-guard.ts';

/** Go's `channelEpsilon`. */
export const CHANNEL_EPSILON = 1e-6;

/**
 * Go's `maxChannelSegments`: the optional pass takes only small channel systems, so that its
 * quadratic discovery cannot use up a successful layout's routing budget.
 */
export const MAX_CHANNEL_SEGMENTS = 256;

/**
 * Go's `channelInputTooLarge`: more than `MAX_CHANNEL_SEGMENTS` nodes, edges or route points.
 * Only admission, not validation.
 */
export function channelInputTooLarge(g: Graph): boolean {
  if (g.nodes.length > MAX_CHANNEL_SEGMENTS || g.edges.length > MAX_CHANNEL_SEGMENTS) {
    return true;
  }
  let remaining = MAX_CHANNEL_SEGMENTS;
  for (const edge of g.edges) {
    if (edge.points.length > remaining) return true;
    remaining -= edge.points.length;
  }
  return false;
}

/** Go's `root` of the union-finds of `buildChannelProblem` and `applyChannelProblem`, with path halving. */
export function channelRoot(parent: number[], start: number): number {
  let i = start;
  while (parent[i] !== i) {
    parent[i] = parent[parent[i] as number] as number;
    i = parent[i] as number;
  }
  return i;
}

/** Go's `channelCoordinate`: x for a horizontal nudge, else y. */
export function channelCoordinate(p: Point, horizontal: boolean): number {
  return horizontal ? p.x : p.y;
}

/**
 * Go's `channelInventoryIsClosed`: every node and route the snapshot reached is the graph's
 * own. Owners outside the graph are no obstacles in this model, so a route or node aliased
 * through a point must not be moved unseen.
 */
export function channelInventoryIsClosed(
  g: Graph,
  snapshot: RouteMutationSnapshot,
  guard: RouteWorkGuard
): boolean {
  const nodes = new Set<Node>();
  const edges = new Set<Edge>();
  for (const n of g.nodes) {
    guard.step();
    nodes.add(n);
  }
  for (const e of g.edges) {
    guard.step();
    edges.add(e);
  }
  for (const n of snapshot.nodes.keys()) {
    guard.step();
    if (!nodes.has(n)) return false;
  }
  for (const e of snapshot.edges.keys()) {
    guard.step();
    if (!edges.has(e)) return false;
  }
  return true;
}
