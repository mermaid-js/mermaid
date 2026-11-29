// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/postprocess.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/postprocess.go (d2 411e9ce52):
// `balanceRegularEdgesGuarded`, split into its steps. For each axis, every route segment gets
// its range of movement (node sides and locked segments bound it); the segments of the
// narrowest range, with those they overlap or share a route with, are spread evenly in it and
// locked; until all are locked. The batch steps are in postprocess-balance-batch.ts.

import { copyPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { segmentOverlaps } from '../geo/segment.ts';
import type { Segment } from '../geo/segment.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { EdgeSegment } from '../layoutgraph/edge-segment.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import {
  edgeSegmentsGuarded,
  newBalanceSegmentBounds,
  nodeSegmentsGuarded,
  removeDuplicatePointsGuarded,
  samePosition,
  updateBalanceSegmentBounds,
} from './balance-route-guard.ts';
import type { BalanceSegmentBounds } from './balance-route-guard.ts';
import { balanceBatch, eq, EdgeSegmentValueSet } from './postprocess-balance-batch.ts';
import type { BalanceAxis } from './postprocess-balance-batch.ts';
import { hasFixedBalancingPorts } from './port-interior-balance-ports.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';
import type { Range } from './tunnel.ts';
import { UNBOUNDED_SEGMENT_MOVE } from './tuning.ts';

/** Row and diamond ports fix the endpoint and its short approach segment (Go's set by pointer). */
function fixedPortPointsOf(regularEdges: readonly Edge[], guard: RouteWorkGuard): Set<Point> {
  const fixed = new Set<Point>();
  for (const edge of regularEdges) {
    guard.step();
    if (!hasFixedBalancingPorts(edge)) continue;
    for (const point of edge.points.slice(0, Math.min(2, edge.points.length))) fixed.add(point);
    for (const point of edge.points.slice(Math.max(0, edge.points.length - 2))) fixed.add(point);
  }
  return fixed;
}

/** Go's `isConnectedToUnitNode`: the point is at a corner of a 1x1 node. */
function isConnectedToUnitNode(g: Graph, point: Point, guard: RouteWorkGuard): boolean {
  for (const node of g.nodes) {
    guard.step();
    if (node.width === 1 && node.height === 1) {
      const topLeft = node.topLeft as Point;
      if (
        (point.x === topLeft.x || point.x === topLeft.x + 1) &&
        (point.y === topLeft.y || point.y === topLeft.y + 1)
      ) {
        return true;
      }
    }
  }
  return false;
}

/** The segments that balancing moves, and the fixed ones that only bound them. */
function movableSegments(
  g: Graph,
  all: readonly EdgeSegment[],
  fixedPortPoints: ReadonlySet<Point>,
  guard: RouteWorkGuard
): { movable: EdgeSegment[]; fixed: Segment[] } {
  const movable: EdgeSegment[] = [];
  const fixed: Segment[] = [];
  for (const segment of all) {
    if (fixedPortPoints.has(segment.start) || fixedPortPoints.has(segment.end)) {
      fixed.push(segment);
      continue;
    }
    const startConnected = isConnectedToUnitNode(g, segment.start, guard);
    const endConnected = isConnectedToUnitNode(g, segment.end, guard);
    if (!startConnected && !endConnected) movable.push(segment);
  }
  return { movable, fixed };
}

/** Regular segments that share a coordinate with a special one are locked too. */
function lockSharedWithSpecial(
  axis: BalanceAxis,
  specialEdgeSegments: Segment[],
  guard: RouteWorkGuard
): void {
  for (const s of axis.edgeSegments) {
    for (const ses of specialEdgeSegments) {
      guard.step();
      if (!segmentOverlaps(s, ses, axis.isHorizontal, 1)) continue;
      const shared = axis.isHorizontal ? eq(s.start.x, ses.start.x) : eq(s.start.y, ses.start.y);
      if (shared) {
        specialEdgeSegments.push(s);
        axis.lockedEdgeSegments.add(s);
        break;
      }
    }
  }
}

function prepareAxis(
  g: Graph,
  specialEdges: readonly Edge[],
  regularEdges: readonly Edge[],
  fixedPortPoints: ReadonlySet<Point>,
  isHorizontal: boolean,
  guard: RouteWorkGuard
): BalanceAxis {
  const lockedSegments = nodeSegmentsGuarded(g.nodes, !isHorizontal, guard);
  // Balancing vertical segments horizontally takes the vertical segments.
  const allEdgeSegments = edgeSegmentsGuarded(regularEdges, !isHorizontal, guard);
  const { movable, fixed } = movableSegments(g, allEdgeSegments, fixedPortPoints, guard);
  // Special edges are not moved, but they bound the others.
  const specialEdgeSegments = fixed;
  const guardedSpecialEdgeSegments = edgeSegmentsGuarded(specialEdges, !isHorizontal, guard);
  for (const segment of guardedSpecialEdgeSegments) {
    guard.step();
    specialEdgeSegments.push(segment);
  }
  const axis: BalanceAxis = {
    g,
    guard,
    isHorizontal,
    lockedSegments,
    lockedEdgeSegments: new EdgeSegmentValueSet(),
    allEdgeSegments,
    edgeSegments: movable,
    guardedSpecialEdgeSegments,
  };
  lockSharedWithSpecial(axis, specialEdgeSegments, guard);
  lockedSegments.push(...specialEdgeSegments);
  return axis;
}

/**
 * Each round only adds locked segments; if a locked segment has moved, the bounds it gave
 * before are stale. Returns how many locked segments are still known.
 */
function knownLocks(axis: BalanceAxis, previousLocks: [Point, Point][]): number {
  let known = previousLocks.length;
  for (const [i, segment] of axis.lockedSegments.entries()) {
    axis.guard.step();
    const position: [Point, Point] = [copyPoint(segment.start), copyPoint(segment.end)];
    if (i === previousLocks.length) previousLocks.push(position);
    else if (!samePosition(previousLocks[i], position)) {
      previousLocks[i] = position;
      known = 0;
    }
  }
  return known;
}

function rangeLength(r: Range): number {
  return r.end - r.start;
}

/** Each unlocked segment's range of movement, and the narrowest. */
function movementRanges(
  axis: BalanceAxis,
  bounds: BalanceSegmentBounds[],
  known: number
): { ranges: (Range | undefined)[]; minRange: Range } {
  let minRange: Range = { start: -Infinity, end: Infinity };
  const ranges: (Range | undefined)[] = [];
  for (const [i, es] of axis.edgeSegments.entries()) {
    axis.guard.step();
    if (axis.lockedEdgeSegments.has(es)) {
      ranges.push(undefined);
      continue;
    }
    let [floor, ceil] = updateBalanceSegmentBounds(
      bounds[i] as BalanceSegmentBounds,
      es,
      axis.lockedSegments,
      known,
      axis.guard
    );
    const position = axis.isHorizontal ? es.start.x : es.start.y;
    if (floor === -Infinity) floor = position - UNBOUNDED_SEGMENT_MOVE;
    if (ceil === Infinity) ceil = position + UNBOUNDED_SEGMENT_MOVE;
    const movementRange: Range = { start: floor, end: ceil };
    ranges.push(movementRange);
    if (rangeLength(movementRange) < rangeLength(minRange)) minRange = movementRange;
  }
  return { ranges, minRange };
}

/**
 * Go's `segmentRanges[minRange]`: the segments whose range equals the narrowest, in the order
 * Go appended them (Go's map is keyed by the range's value).
 */
function segmentsOfRange(
  axis: BalanceAxis,
  ranges: readonly (Range | undefined)[],
  minRange: Range
): EdgeSegment[] {
  return axis.edgeSegments.filter((_, i) => {
    const r = ranges[i];
    return r !== undefined && r.start === minRange.start && r.end === minRange.end;
  });
}

function balanceAxis(axis: BalanceAxis): void {
  const previousLocks: [Point, Point][] = [];
  const bounds = axis.edgeSegments.map(() => newBalanceSegmentBounds());
  while (axis.lockedEdgeSegments.size !== axis.edgeSegments.length) {
    axis.guard.step();
    const known = knownLocks(axis, previousLocks);
    const { ranges, minRange } = movementRanges(axis, bounds, known);
    const inRange = segmentsOfRange(axis, ranges, minRange);
    // Segments of the narrowest range are split further by overlap: those that overlap share
    // the space and are spread together.
    for (const s of inRange) {
      axis.guard.step();
      if (axis.lockedEdgeSegments.has(s)) continue;
      balanceBatch(axis, s, inRange, minRange);
    }
  }
}

/** Go's `balanceRegularEdgesGuarded`. */
export function balanceRegularEdgesGuarded(
  g: Graph,
  specialEdges: readonly Edge[],
  regularEdges: readonly Edge[],
  guard: RouteWorkGuard
): void {
  const fixedPortPoints = fixedPortPointsOf(regularEdges, guard);
  for (const isHorizontal of [true, false]) {
    balanceAxis(prepareAxis(g, specialEdges, regularEdges, fixedPortPoints, isHorizontal, guard));
  }
  for (const e of regularEdges) e.points = removeDuplicatePointsGuarded(e.points, guard);
}
