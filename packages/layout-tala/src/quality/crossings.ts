// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/quality/crossings.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/quality/crossings.go (d2 411e9ce52): route
// crossings, scored and interior, and `countNonSharedCrossings`, the scoring's (#1479).

import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { WorkGuard } from '../limits/work.ts';
import { INTERIOR_ROUTE, routeItem } from './loop-inspection.ts';
import type { LoopInspection } from './loop-inspection.ts';

/** Go's `routeCrossings`. */
export interface RouteCrossings {
  scored: number;
  interior: number;
}

/** Go's `countNonSharedCrossings`: the crossings the completed-layout score counts. */
export function countNonSharedCrossings(edges: readonly Edge[], guard: WorkGuard): number {
  return countRouteCrossings(edges, guard, undefined).scored;
}

/** Go's `countRouteCrossings`: every pair of routes, each pair charged. */
export function countRouteCrossings(
  edges: readonly Edge[],
  guard: WorkGuard,
  issues: LoopInspection | undefined
): RouteCrossings {
  const counts: RouteCrossings = { scored: 0, interior: 0 };
  edges.forEach((edge, i) => {
    guard.step();
    for (const other of edges.slice(i + 1)) {
      // Charge each pair even when a route has no segments.
      guard.step();
      const scored = counts.scored;
      const interior = counts.interior;
      addEdgePair(counts, edge, other, guard);
      if (issues !== undefined) {
        issues.add(routeItem(edge), routeItem(other), counts.scored - scored, false);
        issues.add(
          { id: edge.id, part: INTERIOR_ROUTE },
          { id: other.id, part: INTERIOR_ROUTE },
          counts.interior - interior,
          false
        );
      }
    }
  });
  return counts;
}

/** Go's `(*routeCrossings).addEdgePair`. */
function addEdgePair(counts: RouteCrossings, edge: Edge, other: Edge, guard: WorkGuard): void {
  for (let i = 1; i < edge.points.length; i++) {
    guard.step();
    for (let j = 1; j < other.points.length; j++) {
      guard.step();
      const [scored, interior] = classifyCrossing(
        edge.points[i - 1] as Point,
        edge.points[i] as Point,
        other.points[j - 1] as Point,
        other.points[j] as Point
      );
      if (scored) counts.scored++;
      if (interior && !edge.isCurve && !other.isCurve) counts.interior++;
    }
  }
}

/** Go's `classifyCrossing`: whether segments ab and cd cross (scored) and do so inside both. */
export function classifyCrossing(a: Point, b: Point, c: Point, d: Point): [boolean, boolean] {
  const abc = orientation(a, b, c);
  const abd = orientation(a, b, d);
  if (equalSigns(abc, abd)) return [false, false];
  const cda = orientation(c, d, a);
  const cdb = orientation(c, d, b);
  if (equalSigns(cda, cdb)) return [false, false];
  // Opposite nonzero orientations on both sides put the intersection strictly inside both.
  if (abc !== 0 && abd !== 0 && cda !== 0 && cdb !== 0) return [true, true];
  // A bend off the second route's segment end does not add a crossing.
  if (
    (a.x === b.x && (a.x === c.x || a.x === d.x)) ||
    (a.y === b.y && (a.y === c.y || a.y === d.y))
  ) {
    return [false, false];
  }
  return [true, false];
}

/** Go's `orientation`: positive for a clockwise turn, negative counter-clockwise, 0 collinear. */
export function orientation(p: Point, q: Point, r: Point): number {
  return (q.y - p.y) * (r.x - p.x) - (q.x - p.x) * (r.y - p.y);
}

function equalSigns(a: number, b: number): boolean {
  return (a > 0 && b > 0) || (a === 0 && b === 0) || (a < 0 && b < 0);
}
