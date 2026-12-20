// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/shortcut_routes.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/shortcut_routes.go (d2 411e9ce52): the
// `ShortcutEdgeRoutes` stage (`ShortcutEdgeRoutes`, `shortcutInputTooLarge`,
// `shortcutRoutesWithLimit`, `shortcutRoutesGuarded`, `shortcutCandidateSafe`), a bounded
// bend-reduction pass with fixed boxes and ports: a run of a route's points is replaced by either
// rectilinear L when that strictly removes bends. The geometry is in
// shortcut-routes-geometry.ts, the safety checks in shortcut-routes-safety.ts and
// shortcut-routes-clearance.ts. Go's `ctx.Err()` polls have no counterpart (no cancellation),
// and Go passes the guard's context to `quality.Inspect`, which only polls it.
//
// Work units after a route shrinks (D781): `shortcutRoutesGuarded` captures the routes a second
// time, for its inventory check (`captureRouteMutations`, after the stage's own capture). Go
// charges a capture per slot of each route's capacity, which a route that shrank earlier keeps;
// the port charges per point, so it can use fewer units than Go, and since
// `routingShortcutEdgeRoutes` swallows the limit, at the limit the drawings can differ.

import type { Box } from '../geo/box.ts';
import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { inspect } from '../quality/inspection.ts';
import { channelInventoryIsClosed } from './nudge-channels.ts';
import {
  captureRouteMutations,
  MAX_ROUTE_STAGE_WORK_UNITS,
  RouteStageWorkLimitError,
  runAtomicRouteStage,
} from './route-stage-guard.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';
import { shortcutLabelBoxes } from './shortcut-routes-clearance.ts';
import {
  MAX_SHORTCUT_INPUT,
  MAX_SHORTCUT_ROUTE,
  SHORTCUT_EPSILON,
  shortcutBends,
  shortcutCandidate,
  shortcutLength,
  shortcutOrthogonal,
} from './shortcut-routes-geometry.ts';
import { shortcutGeometrySafe } from './shortcut-routes-safety.ts';

/**
 * Go's `ShortcutEdgeRoutes`. Following WueOrtho's bend-minimal shortest paths
 * (https://arxiv.org/html/2309.01671v2#S2), but not a shortest-path solver: the routing grid
 * is not changed. A stage work limit leaves the drawing as it was and is not an error.
 */
export function routingShortcutEdgeRoutes(g: Graph): void {
  try {
    shortcutRoutesWithLimit(g, MAX_ROUTE_STAGE_WORK_UNITS);
  } catch (error) {
    // The atomic stage has already restored the whole drawing.
    if (error instanceof RouteStageWorkLimitError) return;
    throw error;
  }
}

/** Go's `shortcutInputTooLarge`: more than 256 nodes, edges or route points in all. */
export function shortcutInputTooLarge(g: Graph | undefined): boolean {
  if (g === undefined) return false;
  if (g.nodes.length > MAX_SHORTCUT_INPUT || g.edges.length > MAX_SHORTCUT_INPUT) return true;
  let remaining = MAX_SHORTCUT_INPUT;
  for (const e of g.edges) {
    if (e.points.length > remaining) return true;
    remaining -= e.points.length;
  }
  return false;
}

/**
 * Go's `shortcutRoutesWithLimit`. An oversized input is a no-op, before the validation and
 * the snapshot.
 */
export function shortcutRoutesWithLimit(g: Graph, limit: number): void {
  if (shortcutInputTooLarge(g)) return;
  runAtomicRouteStage('ShortcutEdgeRoutes', g, [], limit, (guard) => {
    shortcutRoutesGuarded(g, guard);
  });
}

/** Whether the pass looks at `e` at all. */
function shortcutEligible(g: Graph, e: Edge): boolean {
  return !(
    e.isInvisible ||
    e.isCurve ||
    isLoop(e) ||
    g.nodeToTree.has(e.from) ||
    g.nodeToTree.has(e.to) ||
    e.label !== undefined ||
    e.sourceArrowheadLabel !== undefined ||
    e.targetArrowheadLabel !== undefined ||
    e.points.length < 5 ||
    e.points.length > MAX_SHORTCUT_ROUTE ||
    !shortcutOrthogonal(e.points)
  );
}

/** A crossing with a curved or bent route cannot be certified from its control polygon. */
function hasUnsupportedRoute(g: Graph, guard: RouteWorkGuard): boolean {
  let unsupported = false;
  for (const other of g.edges) {
    guard.step();
    unsupported = unsupported || other.isCurve || !shortcutOrthogonal(other.points);
  }
  return unsupported;
}

/** Go's `shortcutCandidateSafe`. */
export function shortcutCandidateSafe(
  g: Graph,
  e: Edge,
  points: readonly Point[],
  labels: readonly Box[],
  guard: RouteWorkGuard
): boolean {
  if (
    !shortcutOrthogonal(points) ||
    shortcutBends(points) >= shortcutBends(e.points) ||
    shortcutLength(points) > shortcutLength(e.points) + SHORTCUT_EPSILON
  ) {
    return false;
  }
  return shortcutGeometrySafe(g, e, points, labels, true, guard);
}

interface Best {
  points: Point[];
  length: number;
  bends: number;
}

/** The safe candidate with the fewest bends, then the shortest; the route itself if none. */
/** Whether a candidate could beat both the route and the best so far, before its safety. */
function improves(
  best: Best,
  routeLength: number,
  beforeBends: number,
  length: number,
  bends: number
): boolean {
  return !(
    bends >= beforeBends ||
    bends > best.bends ||
    length > routeLength + SHORTCUT_EPSILON ||
    (bends === best.bends && length >= best.length - SHORTCUT_EPSILON)
  );
}

/** Both Ls of the run from `start` to `end`, each kept when it improves and is safe. */
function tryRun(
  g: Graph,
  e: Edge,
  boxes: readonly Box[],
  best: Best,
  run: [start: number, end: number],
  guard: RouteWorkGuard
): void {
  const routeLength = shortcutLength(e.points);
  const beforeBends = shortcutBends(e.points);
  for (const horizontal of [true, false]) {
    guard.add(e.points.length);
    const candidate = shortcutCandidate(e.points, run[0], run[1], horizontal);
    const length = shortcutLength(candidate);
    const bends = shortcutBends(candidate);
    if (!improves(best, routeLength, beforeBends, length, bends)) continue;
    if (shortcutCandidateSafe(g, e, candidate, boxes, guard)) {
      best.points = candidate;
      best.length = length;
      best.bends = bends;
    }
  }
}

function bestShortcut(g: Graph, e: Edge, boxes: readonly Box[], guard: RouteWorkGuard): Best {
  const best: Best = {
    points: e.points,
    length: shortcutLength(e.points),
    bends: shortcutBends(e.points),
  };
  for (let start = 0; start + 3 < e.points.length; start++) {
    for (let end = start + 3; end < e.points.length; end++)
      tryRun(g, e, boxes, best, [start, end], guard);
  }
  return best;
}

/**
 * Takes the shortcut unless the drawing gains an obstruction, a crossing, a text occlusion or
 * length. The local checks are per pair; this inspection is the aggregate backstop.
 */
function commitShortcut(g: Graph, e: Edge, points: Point[]): void {
  const before = inspect(g);
  const original = e.points;
  e.points = points;
  const after = inspect(g);
  if (
    after.routeObstructions > before.routeObstructions ||
    after.crossings > before.crossings ||
    after.textOcclusions > before.textOcclusions ||
    after.routeLength > before.routeLength + SHORTCUT_EPSILON
  ) {
    e.points = original;
  }
}

/** Go's `shortcutRoutesGuarded`. */
export function shortcutRoutesGuarded(g: Graph, guard: RouteWorkGuard): void {
  let boxes: Box[] | undefined;
  let inventoryChecked = false;
  for (const e of g.edges) {
    guard.step();
    if (!shortcutEligible(g, e)) continue;
    if (hasUnsupportedRoute(g, guard)) return;
    boxes ??= shortcutLabelBoxes(g, guard, false);
    const best = bestShortcut(g, e, boxes, guard);
    if (best.bends === shortcutBends(e.points)) continue;
    if (!inventoryChecked) {
      // The graph's own lists are the obstacles. A route stage's owners may reach other
      // nodes and edges, so such inputs are declined before any geometry changes.
      const snapshot = captureRouteMutations(g, [], guard);
      if (!channelInventoryIsClosed(g, snapshot, guard)) return;
      inventoryChecked = true;
    }
    commitShortcut(g, e, best.points);
  }
}
