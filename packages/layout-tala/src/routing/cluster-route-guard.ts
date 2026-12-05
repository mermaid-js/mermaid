// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/cluster_route_guard.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/cluster_route_guard.go (d2 411e9ce52):
// the guarded route cost estimate and node-crossing test.

import type { Point } from '../geo/point.ts';
import { euclideanDistance } from '../geo/route.ts';
import { pow } from '../go-math/index.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { CROSSING_COST_WEIGHT } from '../layoutgraph/geometry-policy.ts';
import type { Node } from '../layoutgraph/node.ts';
import { isDescendantOf, passesThrough } from '../layoutgraph/node-geometry.ts';
import { isNonSharedCrossing } from './cost.ts';
import { TURN_PENALTY } from './tuning.ts';
import type { WorkBudget } from './work.ts';

function crossingCount(edges: readonly Edge[], edge: Edge, guard: WorkBudget): number {
  let count = 0;
  for (const otherEdge of edges) {
    guard.step();
    if (otherEdge === edge) continue;
    for (let segment = 0; segment < edge.points.length - 1; segment++) {
      for (let other = 0; other < otherEdge.points.length - 1; other++) {
        guard.step();
        if (isNonSharedCrossing(edge, otherEdge, segment, other)) count++;
      }
    }
  }
  return count;
}

/**
 * Go's `estimateRouteCostGuarded`: the route's length, scaled by the turn penalty for each
 * bend, plus the crossing weight for each crossing with the other routes.
 */
export function estimateRouteCostGuarded(
  edges: readonly Edge[],
  edge: Edge,
  guard: WorkBudget
): number {
  let length = 0.0;
  for (let i = 0; i < edge.points.length - 1; i++) {
    guard.step();
    const a = edge.points[i] as Point;
    const b = edge.points[i + 1] as Point;
    length += euclideanDistance(a.x, a.y, b.x, b.y);
  }
  let cost = length * pow(TURN_PENALTY, edge.points.length - 2);
  cost += CROSSING_COST_WEIGHT * crossingCount(edges, edge, guard);
  return cost;
}

/** Go's `routeIntersectsNodeGuarded`: the route passes through a node that holds neither end. */
export function routeIntersectsNodeGuarded(
  nodes: readonly Node[],
  edge: Edge,
  guard: WorkBudget
): boolean {
  for (const otherNode of nodes) {
    guard.step();
    if (isDescendantOf(edge.from, otherNode) || isDescendantOf(edge.to, otherNode)) continue;
    for (let i = 0; i < edge.points.length - 1; i++) {
      guard.step();
      if (passesThrough(otherNode, edge.points[i], edge.points[i + 1])) return true;
    }
  }
  return false;
}
