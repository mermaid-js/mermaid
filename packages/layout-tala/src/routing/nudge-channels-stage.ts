// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/nudge_channels.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/nudge_channels.go (d2 411e9ce52): the
// `NudgeEdgeChannels` stage (`NudgeEdgeChannels`, `nudgeChannelsWithLimit`,
// `nudgeChannelsGuarded`). Go's `ctx.Err()` polls are gone (the port has no cancellation), and
// Go passes the guard's context to `quality.Inspect`, which only polls it.
//
// Work units after a route shrinks (D781): the vertical pass captures the routes again
// (`captureRouteMutations`) after the horizontal pass may have dropped repeated points
// (`removeMovedDuplicates`). Go charges that capture per slot of each route's capacity, which
// a shrink leaves as it was; the port charges per point, so it can use fewer units than Go, and
// since `routingNudgeEdgeChannels` swallows the limit, at the limit the drawings can differ.

import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { inspect } from '../quality/inspection.ts';
import { removeDuplicatePointsGuarded } from './balance-route-guard.ts';
import {
  CHANNEL_EPSILON,
  channelInputTooLarge,
  channelInventoryIsClosed,
} from './nudge-channels.ts';
import { buildChannelProblem } from './nudge-channels-problem.ts';
import { applyChannelProblem } from './nudge-channels-solve.ts';
import { copyRoutePoints } from './port-interior-balance.ts';
import {
  captureRouteMutations,
  MAX_ROUTE_STAGE_WORK_UNITS,
  restoreRouteMutations,
  RouteStageWorkLimitError,
  runAtomicRouteStage,
} from './route-stage-guard.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';
import { samePoint } from '../geo/point.ts';

/** Go's `NudgeEdgeChannels`: a stage work limit leaves the drawing as it was, without error. */
export function routingNudgeEdgeChannels(g: Graph): void {
  try {
    nudgeChannelsWithLimit(g, MAX_ROUTE_STAGE_WORK_UNITS);
  } catch (error) {
    if (error instanceof RouteStageWorkLimitError) return;
    throw error;
  }
}

/** Go's `nudgeChannelsWithLimit`: too large an input is skipped before the atomic stage. */
export function nudgeChannelsWithLimit(g: Graph, limit: number): void {
  if (channelInputTooLarge(g)) return;
  runAtomicRouteStage('NudgeChannels', g, [], limit, (guard) => {
    nudgeChannelsGuarded(g, guard);
  });
}

/** The routes that moved lose their repeated points. */
function removeMovedDuplicates(
  g: Graph,
  beforePoints: ReadonlyMap<Edge, Point[]>,
  guard: RouteWorkGuard
): void {
  for (const edge of g.edges) {
    const before = beforePoints.get(edge) as Point[];
    const moved = edge.points.some((point, i) => !samePoint(point, before[i] as Point));
    if (!moved) continue;
    edge.points = removeDuplicatePointsGuarded(edge.points, guard);
  }
}

/** One axis of `nudgeChannelsGuarded`. Returns false when the stage stops. */
function nudgeAxis(g: Graph, horizontal: boolean, guard: RouteWorkGuard): boolean {
  const problem = buildChannelProblem(g, horizontal, guard);
  if (problem.groups.length === 0) return true;
  const snapshot = captureRouteMutations(g, [], guard);
  if (!channelInventoryIsClosed(g, snapshot, guard)) return false;
  const beforePoints = copyRoutePoints(g.edges, guard);
  const beforeMetrics = inspect(g);
  if (!applyChannelProblem(g, problem, horizontal, guard)) return true;
  const afterMetrics = inspect(g);
  if (
    afterMetrics.routeObstructions > beforeMetrics.routeObstructions ||
    afterMetrics.crossings > beforeMetrics.crossings ||
    afterMetrics.textOcclusions > beforeMetrics.textOcclusions ||
    afterMetrics.routeLength > beforeMetrics.routeLength + CHANNEL_EPSILON
  ) {
    restoreRouteMutations(snapshot);
    return true;
  }
  removeMovedDuplicates(g, beforePoints, guard);
  return true;
}

/**
 * Go's `nudgeChannelsGuarded`: WueOrtho's separation constraints with fixed boxes and ports
 * (https://arxiv.org/html/2309.01671v2), as a bounded gap feasibility problem on a DAG. The
 * drawing is kept unless one of the feasible extremal or midpoint solutions shortens the
 * wires or widens the spacing.
 */
export function nudgeChannelsGuarded(g: Graph, guard: RouteWorkGuard): void {
  for (const horizontal of [true, false]) {
    if (!nudgeAxis(g, horizontal, guard)) return;
  }
}
