// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/standalone_route_guard.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/standalone_route_guard.go
// (d2 411e9ce52): `edgeIsStraightGuarded`, `edgeHasOverlappingEndGuarded`,
// `reorderDuplicatesInEdgesGuarded` and `reverseEdgeRouteGuarded`, what the
// `ReorderDuplicates` stage (coordinator-reorder-duplicates.ts, #1477) runs. Go's one long
// loop body is split into `straightDuplicates`, `orderedDuplicates` and `moveLabelInward`.

import type { Point } from '../geo/point.ts';
import { hasTableColumn } from '../layoutgraph/edge-arrows.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { isDuplicateOf } from '../layoutgraph/routing-access.ts';
import { sortSlice } from '../go-sort/sort.ts';
import { turnOrientation } from './geometry.ts';
import { nonNilEquals } from './ovg-edge.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';

/** Go's `edgeIsStraightGuarded`: every point of the route is on one line. */
export function edgeIsStraightGuarded(edge: Edge, guard: RouteWorkGuard): boolean {
  if (edge.points.length < 2) {
    guard.step();
    return false;
  }
  let first = edge.points[0] as Point;
  let second = edge.points[1] as Point;
  for (let index = 2; index < edge.points.length; index++) {
    guard.step();
    const third = edge.points[index] as Point;
    if (turnOrientation(first, second, third) !== 0) return false;
    first = second;
    second = third;
  }
  return true;
}

function endsAt(edge: Edge, point: Point): boolean {
  return (
    nonNilEquals(edge.points[0] as Point, point) ||
    nonNilEquals(edge.points[edge.points.length - 1] as Point, point)
  );
}

/** Go's `edgeHasOverlappingEndGuarded`: another edge of an end node ends where this one does. */
export function edgeHasOverlappingEndGuarded(edge: Edge, guard: RouteWorkGuard): boolean {
  const start = edge.points[0] as Point;
  const end = edge.points[edge.points.length - 1] as Point;
  for (const fromEdge of edge.from.edges) {
    guard.step();
    if (fromEdge !== edge && endsAt(fromEdge, start)) return true;
  }
  for (const toEdge of edge.to.edges) {
    guard.step();
    if (toEdge !== edge && endsAt(toEdge, end)) return true;
  }
  return false;
}

/** The indices of `edge`'s straight duplicates that may trade routes with it. */
function straightDuplicates(
  edge: Edge,
  edges: readonly Edge[],
  hasOverlappingEnd: boolean,
  guard: RouteWorkGuard
): number[] {
  const duplicates: number[] = [];
  for (const [index, other] of edges.entries()) {
    guard.step();
    if (other === edge || !isDuplicateOf(other, edge)) continue;
    if (!edgeIsStraightGuarded(other, guard)) continue;
    const otherHasOverlappingEnd = hasOverlappingEnd || edgeHasOverlappingEndGuarded(other, guard);
    if (!otherHasOverlappingEnd || sameArrowheads(edge, other)) duplicates.push(index);
  }
  return duplicates;
}

/** `other` has `edge`'s arrowheads, each at the same node. */
function sameArrowheads(edge: Edge, other: Edge): boolean {
  let sourceArrow = edge.sourceArrowhead;
  let targetArrow = edge.targetArrowhead;
  if (other.from === edge.to) [sourceArrow, targetArrow] = [targetArrow, sourceArrow];
  return other.targetArrowhead === targetArrow && other.sourceArrowhead === sourceArrow;
}

function lastPoint(edge: Edge): Point {
  return edge.points[edge.points.length - 1] as Point;
}

/**
 * `edge` and its duplicates in their order across the route, or `undefined` when their order
 * at the source is not their order at the target.
 */
function orderedDuplicates(
  edge: Edge,
  edges: readonly Edge[],
  duplicates: readonly number[],
  guard: RouteWorkGuard
): Edge[] | undefined {
  const start = edge.points[0] as Point;
  const end = lastPoint(edge);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const sourceOrder: Edge[] = [edge];
  const targetOrder: Edge[] = [edge];
  for (const index of duplicates) {
    guard.step();
    sourceOrder.push(edges[index] as Edge);
    targetOrder.push(edges[index] as Edge);
  }
  guard.reserveSort(sourceOrder.length);
  guard.reserveSort(targetOrder.length);
  if (dy > dx) {
    sortSlice(sourceOrder, (a, b) => (a.points[0] as Point).x < (b.points[0] as Point).x);
    sortSlice(targetOrder, (a, b) => lastPoint(a).x < lastPoint(b).x);
  } else {
    sortSlice(sourceOrder, (a, b) => (a.points[0] as Point).y < (b.points[0] as Point).y);
    sortSlice(targetOrder, (a, b) => lastPoint(a).y < lastPoint(b).y);
  }
  for (const [index, source] of sourceOrder.entries()) {
    guard.step();
    if (source !== targetOrder[index]) return undefined;
  }
  return sourceOrder;
}

/** Trades routes between `edge` and `other`, reversing both when they run opposite ways. */
function tradeRoutes(edge: Edge, other: Edge, guard: RouteWorkGuard): void {
  [edge.points, other.points] = [other.points, edge.points];
  if (other.from === edge.to) {
    reverseEdgeRouteGuarded(edge, guard);
    reverseEdgeRouteGuarded(other, guard);
  }
}

/** A labeled edge inside its bundle takes the route of an unlabeled outermost edge. */
function moveLabelInward(edge: Edge, order: readonly Edge[], guard: RouteWorkGuard): void {
  let currentIndex = -1;
  for (const [index, candidate] of order.entries()) {
    guard.step();
    if (candidate === edge) {
      currentIndex = index;
      break;
    }
  }
  if (currentIndex === 0 || currentIndex === order.length - 1) return;
  const first = order[0] as Edge;
  const last = order[order.length - 1] as Edge;
  if (first.label !== undefined && last.label !== undefined) return;
  guard.step();
  if (last.label === undefined) tradeRoutes(edge, last, guard);
  else if (first.label === undefined) tradeRoutes(edge, first, guard);
}

/**
 * Go's `reorderDuplicatesInEdgesGuarded`: a labeled straight edge between straight duplicates
 * of the same order at both ends trades its route with an unlabeled outermost one, so that
 * its label is not drawn between two other routes.
 */
export function reorderDuplicatesInEdgesGuarded(
  edges: readonly Edge[],
  guard: RouteWorkGuard
): void {
  for (const edge of edges) {
    guard.step();
    if (hasTableColumn(edge) || edge.label === undefined) continue;
    if (!edgeIsStraightGuarded(edge, guard)) continue;
    const hasOverlappingEnd = edgeHasOverlappingEndGuarded(edge, guard);
    const duplicates = straightDuplicates(edge, edges, hasOverlappingEnd, guard);
    if (duplicates.length <= 1) continue;
    const order = orderedDuplicates(edge, edges, duplicates, guard);
    if (order !== undefined) moveLabelInward(edge, order, guard);
  }
}

/** Go's `reverseEdgeRouteGuarded`: the route's points in reverse, in place. */
export function reverseEdgeRouteGuarded(edge: Edge, guard: RouteWorkGuard): void {
  for (let left = 0, right = edge.points.length - 1; left < right; left++, right--) {
    guard.step();
    const point = edge.points[left] as Point;
    edge.points[left] = edge.points[right] as Point;
    edge.points[right] = point;
  }
}
