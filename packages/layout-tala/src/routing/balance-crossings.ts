// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/balance_crossings.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/balance_crossings.go (d2 411e9ce52):
// `balanceReversalRemovesCrossings`, the fallback that lets a balance batch reverse an order
// when that removes crossings, and `balanceCollinearOverlap`.

import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { EdgeSegment } from '../layoutgraph/edge-segment.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { isNonSharedCrossing } from './cost.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';
import { samePoint } from '../geo/point.ts';

/** The proposed copy of each moved point, by the point object; undefined when two disagree. */
function proposedPointCopies(
  batch: readonly EdgeSegment[],
  proposed: readonly number[],
  isHorizontal: boolean,
  guard: RouteWorkGuard
): Map<Point, Point> | undefined {
  const pointCopies = new Map<Point, Point>();
  for (const [i, segment] of batch.entries()) {
    guard.step();
    for (const point of [segment.start, segment.end]) {
      guard.step();
      const candidate = { x: point.x, y: point.y };
      if (isHorizontal) candidate.x = proposed[i] as number;
      else candidate.y = proposed[i] as number;
      const previous = pointCopies.get(point);
      if (previous !== undefined && (previous.x !== candidate.x || previous.y !== candidate.y)) {
        return undefined;
      }
      pointCopies.set(point, candidate);
    }
  }
  return pointCopies;
}

function isBent(a: Point, b: Point): boolean {
  return a.x !== b.x && a.y !== b.y;
}

/**
 * The edge with its moved points (Go's copy of the edge record), or `false` when the move
 * would bend a leg off the axes. `undefined` when no point of the edge moves.
 */
function candidateEdge(
  edge: Edge,
  pointCopies: ReadonlyMap<Point, Point>,
  guard: RouteWorkGuard
): Edge | false | undefined {
  let changed = false;
  for (const point of edge.points) {
    guard.step();
    const candidate = pointCopies.get(point);
    if (candidate !== undefined && !samePoint(candidate, point)) changed = true;
  }
  if (!changed) return undefined;
  if (edge.isCurve) return false;
  guard.add(edge.points.length);
  const points: Point[] = [];
  for (const [j, point] of edge.points.entries()) {
    guard.step();
    points.push(pointCopies.get(point) ?? point);
    if (j > 0) {
      const before = edge.points[j - 1] as Point;
      const after = points[j - 1] as Point;
      if (isBent(before, point) || isBent(after, points[j] as Point)) return false;
    }
  }
  return { ...edge, points };
}

/** The crossings of one affected route with one other, before and after; false to refuse. */
function pairCrossings(
  edge: Edge,
  candidate: Edge,
  other: Edge,
  otherCandidate: Edge,
  guard: RouteWorkGuard
): [before: number, after: number] | false {
  let before = 0;
  let after = 0;
  for (let a = 0; a + 1 < edge.points.length; a++) {
    guard.step();
    for (let b = 0; b + 1 < other.points.length; b++) {
      guard.step();
      if (isNonSharedCrossing(edge, other, a, b)) before++;
      if (isNonSharedCrossing(candidate, otherCandidate, a, b)) after++;
      // Dragged adjacent legs must not gain a new shared run.
      const oldOverlap = balanceCollinearOverlap(
        edge.points[a] as Point,
        edge.points[a + 1] as Point,
        other.points[b] as Point,
        other.points[b + 1] as Point
      );
      const newOverlap = balanceCollinearOverlap(
        candidate.points[a] as Point,
        candidate.points[a + 1] as Point,
        otherCandidate.points[b] as Point,
        otherCandidate.points[b + 1] as Point
      );
      if (oldOverlap === 0 && newOverlap > 0) return false;
    }
  }
  return [before, after];
}

/**
 * Go's `balanceReversalRemovesCrossings`: an otherwise rejected reversal is allowed only when
 * it removes crossings and adds none for any pair of affected routes. The graph is not
 * changed.
 */
export function balanceReversalRemovesCrossings(
  g: Graph,
  batch: readonly EdgeSegment[],
  proposed: readonly number[],
  isHorizontal: boolean,
  guard: RouteWorkGuard
): boolean {
  const pointCopies = proposedPointCopies(batch, proposed, isHorizontal, guard);
  if (pointCopies === undefined) return false;
  const moved = movedRoutes(g, pointCopies, guard);
  if (moved === false) return false;
  let improved = false;
  for (const i of moved.affected) {
    guard.step();
    const result = routeImproves(g, i, moved.candidates, guard);
    if (result === false) return false;
    improved = improved || result === 'fewer';
  }
  return improved;
}

/** Each moved route's candidate, by its index in the graph; false when one cannot move. */
function movedRoutes(
  g: Graph,
  pointCopies: ReadonlyMap<Point, Point>,
  guard: RouteWorkGuard
): { candidates: (Edge | undefined)[]; affected: number[] } | false {
  guard.add(g.edges.length);
  const candidates: (Edge | undefined)[] = Array.from({ length: g.edges.length });
  const affected: number[] = [];
  for (const [i, edge] of g.edges.entries()) {
    guard.step();
    const candidate = candidateEdge(edge, pointCopies, guard);
    if (candidate === false) return false;
    if (candidate === undefined) continue;
    candidates[i] = candidate;
    affected.push(i);
  }
  return { candidates, affected };
}

/**
 * Route `i` against every other route, each pair once: false when a pair gains a crossing or a
 * shared run (or the other route is a curve), `'fewer'` when one loses a crossing.
 */
function routeImproves(
  g: Graph,
  i: number,
  candidates: readonly (Edge | undefined)[],
  guard: RouteWorkGuard
): 'fewer' | 'same' | false {
  const edge = g.edges[i] as Edge;
  let result: 'fewer' | 'same' = 'same';
  for (const [j, other] of g.edges.entries()) {
    guard.step();
    if (i === j || (candidates[j] !== undefined && j < i)) continue;
    // A curve's control polygon cannot prove its rendered crossings.
    if (other.isCurve) return false;
    const counts = pairCrossings(edge, candidates[i] as Edge, other, candidates[j] ?? other, guard);
    if (counts === false || counts[1] > counts[0]) return false;
    if (counts[1] < counts[0]) result = 'fewer';
  }
  return result;
}

/** Go's `balanceCollinearOverlap`: the length two collinear axis segments share. */
export function balanceCollinearOverlap(a: Point, b: Point, c: Point, d: Point): number {
  if (a.x === b.x && c.x === d.x && a.x === c.x) {
    return Math.max(
      0,
      Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) -
        Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y))
    );
  }
  if (a.y === b.y && c.y === d.y && a.y === c.y) {
    return Math.max(
      0,
      Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) -
        Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x))
    );
  }
  return 0;
}
