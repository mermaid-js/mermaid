// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/standalone_route_guard.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/standalone_route_guard.go
// (d2 411e9ce52): `tryStraightEdgeFallbackGuarded`, the one-edge step of the
// `StraightEdgesFallback` stage (coordinator-straight-fallback.ts, #1477).

import { euclideanDistance } from '../geo/route.ts';
import { INVALID_CANDIDATE } from '../layoutgraph/errors.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Point } from '../geo/point.ts';
import { estimateRouteCostGuarded } from './cluster-route-guard.ts';
import { routeLineGuarded } from './coordinator-route-line.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';
import { LOWER_JITTER_THRESHOLD, NON_ORTHOGONAL_FACTOR } from './tuning.ts';

/**
 * Go's `tryStraightEdgeFallbackGuarded`: replaces `edge`'s route by the best straight line
 * when that line costs less, and says whether it did. No valid line keeps the route (Go's
 * candidate rejection); any other failure throws.
 */
export function tryStraightEdgeFallbackGuarded(
  g: Graph,
  edge: Edge,
  guard: RouteWorkGuard
): boolean {
  guard.step();
  const originalCost = estimateRouteCostGuarded(g.edges, edge, guard);
  const line = routeLineGuarded(g, edge, g.edges, undefined, guard);
  if (line === INVALID_CANDIDATE) return false;
  let lineCost = line.cost;
  // If dejitter fails but the segment is really short, a straight line is preferred (all
  // else equivalent): the straight-line penalty is taken off.
  if (edge.points.length === 4) {
    const second = edge.points[1] as Point;
    const third = edge.points[2] as Point;
    if (euclideanDistance(second.x, second.y, third.x, third.y) <= LOWER_JITTER_THRESHOLD) {
      lineCost /= NON_ORTHOGONAL_FACTOR;
    }
  }
  guard.step();
  if (lineCost < originalCost) {
    edge.points = [line.fromPort, line.toPort];
    return true;
  }
  return false;
}
