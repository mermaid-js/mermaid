// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/port_interior_balance.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/port_interior_balance.go
// (d2 411e9ce52): `balancePortInteriorsGuarded` (the separate, conservative balance of routes
// with fixed ports), `copyRoutePoints` and `changedRouteIsClear`. `hasFixedBalancingPorts` is
// in port-interior-balance-ports.ts, which the balance imports without this file. Go passes
// the guard's context to `quality.Inspect`, which only polls it; the port has no cancellation,
// so no context.
//
// Work units after a route shrinks (D781): `balancePortInteriorsGuarded` captures the routes
// (`captureRouteMutations`) after `balanceRegularEdgesGuarded` has dropped repeated points of
// the regular routes. Go charges the capture per slot of capacity, which the shrink leaves as
// it was; the port charges per point, so it can use fewer units than Go.

import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { inspect } from '../quality/inspection.ts';
import { lineIntersectsUnrelatedNode, sameRouteDirection } from './edge-simplify.ts';
import { balanceRegularEdgesGuarded } from './postprocess-balance.ts';
import { hasFixedBalancingPorts } from './port-interior-balance-ports.ts';
import { captureRouteMutations, restoreRouteMutations } from './route-stage-guard.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';
import { samePoint } from '../geo/point.ts';

/**
 * Go's `balancePortInteriorsGuarded`: balances the long fixed-port routes on their own, with
 * every other route as a wall, and rolls the whole batch back when a moved bend runs into a
 * node, or the drawing gains an obstruction, a crossing, a text occlusion or 10% of length.
 */
export function balancePortInteriorsGuarded(g: Graph, guard: RouteWorkGuard): void {
  const selected: Edge[] = [];
  const locked: Edge[] = [];
  for (const e of g.edges) {
    guard.step();
    const fromTree = g.nodeToTree.has(e.from);
    const toTree = g.nodeToTree.has(e.to);
    if (
      hasFixedBalancingPorts(e) &&
      !e.isCurve &&
      !isLoop(e) &&
      !fromTree &&
      !toTree &&
      e.points.length >= 6
    ) {
      selected.push(e);
    } else locked.push(e);
  }
  if (selected.length === 0) return;
  const beforeMetrics = inspect(g);
  const snapshot = captureRouteMutations(g, [], guard);
  const before = copyRoutePoints(selected, guard);
  balanceRegularEdgesGuarded(g, locked, selected, guard);
  for (const e of selected) {
    if (!changedRouteIsClear(g, e, before.get(e) as Point[], true, guard)) {
      restoreRouteMutations(snapshot);
      return;
    }
  }
  const afterMetrics = inspect(g);
  if (
    afterMetrics.routeObstructions > beforeMetrics.routeObstructions ||
    afterMetrics.crossings > beforeMetrics.crossings ||
    afterMetrics.textOcclusions > beforeMetrics.textOcclusions ||
    afterMetrics.routeLength > beforeMetrics.routeLength * 1.1
  ) {
    restoreRouteMutations(snapshot);
  }
}

/** Go's `copyRoutePoints`: a copy of each route's points, by edge. */
export function copyRoutePoints(edges: readonly Edge[], guard: RouteWorkGuard): Map<Edge, Point[]> {
  const result = new Map<Edge, Point[]>();
  for (const e of edges) {
    guard.add(e.points.length + 1);
    result.set(
      e,
      e.points.map((p) => ({ x: p.x, y: p.y }))
    );
  }
  return result;
}

function keepsFixedPorts(e: Edge, before: readonly Point[]): boolean {
  const points = e.points;
  const last = points.length - 1;
  const beforeLast = before.length - 1;
  return (
    samePoint(points[0] as Point, before[0] as Point) &&
    samePoint(points[last] as Point, before[beforeLast] as Point) &&
    sameRouteDirection(
      before[0] as Point,
      before[1] as Point,
      points[0] as Point,
      points[1] as Point
    ) &&
    sameRouteDirection(
      before[beforeLast - 1] as Point,
      before[beforeLast] as Point,
      points[last - 1] as Point,
      points[last] as Point
    )
  );
}

function segmentUnchanged(
  a: Point,
  b: Point,
  before: readonly Point[],
  guard: RouteWorkGuard
): boolean {
  for (let j = 1; j < before.length; j++) {
    guard.step();
    if (samePoint(a, before[j - 1] as Point) && samePoint(b, before[j] as Point)) return true;
  }
  return false;
}

/**
 * Go's `changedRouteIsClear`: every segment that changed is straight and enters no unrelated
 * node; with `fixedPorts`, the ends and their approach directions are as they were.
 */
export function changedRouteIsClear(
  g: Graph,
  e: Edge,
  before: readonly Point[],
  fixedPorts: boolean,
  guard: RouteWorkGuard
): boolean {
  if (e.points.length < 2 || before.length < 2) return false;
  if (fixedPorts && !keepsFixedPorts(e, before)) return false;
  for (let i = 1; i < e.points.length; i++) {
    const a = e.points[i - 1] as Point;
    const b = e.points[i] as Point;
    if (segmentUnchanged(a, b, before, guard)) continue;
    if (a.x !== b.x && a.y !== b.y) return false;
    if (lineIntersectsUnrelatedNode(g, e, a, b, guard)) return false;
  }
  return true;
}
