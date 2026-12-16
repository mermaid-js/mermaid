// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/nudge_channels.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/nudge_channels.go (d2 411e9ce52):
// `channelProposalSafe`, split into its route check and its pair check. A proposal is safe
// when every moved route stays clear of nodes, finite, no longer, without short legs,
// reversals or self-intersections, and no pair of routes gains a crossing, a shared run or a
// contact.

import { hypot } from '../go-math/hypot.ts';
import { intersectionPoint } from '../geo/intersections.ts';
import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { balanceCollinearOverlap } from './balance-crossings.ts';
import { isNonSharedCrossing } from './cost.ts';
import { CHANNEL_EPSILON } from './nudge-channels.ts';
import { changedRouteIsClear } from './port-interior-balance.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';
import { SEGMENT_SPACING_BUFFER } from './tuning.ts';
import { samePoint } from '../geo/point.ts';

/** Go's `geo.Segment.Intersects`. */
function segmentsIntersect(a: Point, b: Point, c: Point, d: Point): boolean {
  return intersectionPoint(a, b, c, d) !== undefined;
}

/** The route with the proposal's points (Go's copy of the edge record), and whether it moved. */
function candidateOf(
  e: Edge,
  proposal: ReadonlyMap<Point, Point>,
  guard: RouteWorkGuard
): [candidate: Edge, changed: boolean] {
  const points = [...e.points];
  let changed = false;
  for (const [i, point] of e.points.entries()) {
    guard.step();
    const p = proposal.get(point);
    if (p !== undefined) {
      points[i] = p;
      changed = changed || !samePoint(p, point);
    }
  }
  return [{ ...e, points }, changed];
}

/** The moved route's legs: finite, no longer in all, none shortened below the spacing. */
function legsSafe(e: Edge, candidate: Edge, guard: RouteWorkGuard): Point[] | undefined {
  let beforeLength = 0.0;
  let afterLength = 0.0;
  const nonzero: Point[] = [];
  for (const [i, point] of candidate.points.entries()) {
    guard.step();
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return undefined;
    if (i > 0) {
      const old = e.points[i - 1] as Point;
      const previous = candidate.points[i - 1] as Point;
      const current = e.points[i] as Point;
      const before = hypot(current.x - old.x, current.y - old.y);
      const after = hypot(point.x - previous.x, point.y - previous.y);
      beforeLength += before;
      afterLength += after;
      if (
        after > CHANNEL_EPSILON &&
        after + CHANNEL_EPSILON < Math.min(before, SEGMENT_SPACING_BUFFER)
      ) {
        return undefined;
      }
    }
    const last = nonzero[nonzero.length - 1];
    if (last === undefined || !samePoint(last, point)) nonzero.push(point);
  }
  if (afterLength > beforeLength + CHANNEL_EPSILON) return undefined;
  return nonzero;
}

/** No leg turns back, and no two legs that are not neighbours meet. */
function shapeSafe(nonzero: readonly Point[], guard: RouteWorkGuard): boolean {
  for (let i = 2; i < nonzero.length; i++) {
    const a = nonzero[i - 2] as Point;
    const b = nonzero[i - 1] as Point;
    const c = nonzero[i] as Point;
    if ((b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) < 0) return false;
  }
  for (let i = 0; i + 1 < nonzero.length; i++) {
    for (let j = i + 2; j + 1 < nonzero.length; j++) {
      guard.step();
      if (
        segmentsIntersect(
          nonzero[i] as Point,
          nonzero[i + 1] as Point,
          nonzero[j] as Point,
          nonzero[j + 1] as Point
        )
      ) {
        return false;
      }
    }
  }
  return true;
}

function routeSafe(g: Graph, e: Edge, candidate: Edge, guard: RouteWorkGuard): boolean {
  if (e.isCurve) return false;
  if (!changedRouteIsClear(g, candidate, e.points, true, guard)) return false;
  const nonzero = legsSafe(e, candidate, guard);
  return nonzero !== undefined && shapeSafe(nonzero, guard);
}

/** One pair of segments: false when the move makes a new shared run or a new contact. */
function segmentPairSafe(e: Edge, other: Edge, ce: Edge, co: Edge, a: number, b: number) {
  const p = (edge: Edge, i: number): Point => edge.points[i] as Point;
  const oldOverlap = balanceCollinearOverlap(p(e, a), p(e, a + 1), p(other, b), p(other, b + 1));
  const newOverlap = balanceCollinearOverlap(p(ce, a), p(ce, a + 1), p(co, b), p(co, b + 1));
  if (oldOverlap === 0 && newOverlap > 0) return false;
  const oldContact = segmentsIntersect(p(e, a), p(e, a + 1), p(other, b), p(other, b + 1));
  const newContact = segmentsIntersect(p(ce, a), p(ce, a + 1), p(co, b), p(co, b + 1));
  return oldContact || !newContact;
}

/** A pair of routes, one of them moved: no new crossing, shared run or contact. */
function pairSafe(e: Edge, other: Edge, ce: Edge, co: Edge, guard: RouteWorkGuard): boolean {
  if (e.isCurve || other.isCurve) return false;
  let beforeCrossings = 0;
  let afterCrossings = 0;
  for (let a = 0; a + 1 < e.points.length; a++) {
    for (let b = 0; b + 1 < other.points.length; b++) {
      guard.step();
      if (isNonSharedCrossing(e, other, a, b)) beforeCrossings++;
      if (isNonSharedCrossing(ce, co, a, b)) afterCrossings++;
      if (!segmentPairSafe(e, other, ce, co, a, b)) return false;
    }
  }
  return afterCrossings <= beforeCrossings;
}

/** Go's `channelProposalSafe`. */
export function channelProposalSafe(
  g: Graph,
  proposal: ReadonlyMap<Point, Point>,
  guard: RouteWorkGuard
): boolean {
  const candidates: Edge[] = [];
  const changed: boolean[] = [];
  for (const e of g.edges) {
    const [candidate, moved] = candidateOf(e, proposal, guard);
    candidates.push(candidate);
    changed.push(moved);
    if (moved && !routeSafe(g, e, candidate, guard)) return false;
  }
  for (const [i, e] of g.edges.entries()) {
    for (let j = i + 1; j < g.edges.length; j++) {
      if (!changed[i] && !changed[j]) continue;
      const other = g.edges[j] as Edge;
      if (!pairSafe(e, other, candidates[i] as Edge, candidates[j] as Edge, guard)) return false;
    }
  }
  return true;
}
