// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/coordinator.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/coordinator.go (d2 411e9ce52), lines
// 1743-1781: the `ReorderDuplicates` stage. It runs `reorderDuplicatesInEdgesGuarded`
// (standalone-route-guard-reorder.ts) on the graph's edges under an unbounded guard, and a
// failure puts every route back: its array, and the points in it, which a reversal swaps in
// place.

import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { unboundedRouteWork } from './coordinator-route-line.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';
import { reorderDuplicatesInEdgesGuarded } from './standalone-route-guard-reorder.ts';

/** Go's `routeSnapshot` of `ReorderDuplicates`: the route array and its points. */
interface RouteSnapshot {
  readonly edge: Edge;
  readonly points: Point[];
  readonly values: Point[];
}

/**
 * Go's `ReorderDuplicates`. `guard` is there for the specs, which observe the stage through
 * it as Go's tests do through the context.
 */
export function routingReorderDuplicates(
  g: Graph,
  guard: RouteWorkGuard = unboundedRouteWork('ReorderDuplicates')
): void {
  const snapshots: RouteSnapshot[] = [];
  const seen = new Set<Edge>();
  for (const edge of g.edges) {
    if (seen.has(edge)) continue;
    seen.add(edge);
    snapshots.push({ edge, points: edge.points, values: [...edge.points] });
  }
  try {
    reorderDuplicatesInEdgesGuarded(g.edges, guard);
  } catch (error) {
    for (const snapshot of snapshots) {
      // Go's `copy(snapshot.points, snapshot.values)`: the same length, so every point.
      snapshot.values.forEach((point, index) => {
        snapshot.points[index] = point;
      });
      snapshot.edge.points = snapshot.points;
    }
    throw error;
  }
}
