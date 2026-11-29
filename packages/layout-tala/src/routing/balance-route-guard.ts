// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/balance_route_guard.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/balance_route_guard.go (d2 411e9ce52):
// the guarded helpers of route balancing (`removeDuplicatePointsGuarded`,
// `nodeSegmentsGuarded`, `edgeSegmentsGuarded`, `balanceSegmentBounds` with its `update`,
// `routeSegmentBounds`, `evenlyDistributeGuarded`) and the order check of a balance batch
// (`checkBalanceOrder`).

import { copyPoint, newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { Segment } from '../geo/segment.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { edgeSegmentOwner, newEdgeSegment } from '../layoutgraph/edge-segment.ts';
import type { EdgeSegment } from '../layoutgraph/edge-segment.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';
import { SEGMENT_SPACING_BUFFER } from './tuning.ts';

/**
 * Go's `removeDuplicatePointsGuarded`: the points without consecutive repeats. A route that
 * shrinks to one point gets a second one, a unit to its right.
 */
export function removeDuplicatePointsGuarded(points: Point[], guard: RouteWorkGuard): Point[] {
  if (points.length <= 1) {
    guard.step();
    return points;
  }
  const result: Point[] = [points[0] as Point];
  for (let index = 1; index < points.length; index++) {
    guard.step();
    const previous = points[index - 1] as Point;
    const current = points[index] as Point;
    if (previous.x !== current.x || previous.y !== current.y) result.push(current);
  }
  if (result.length === 1) {
    const secondPoint = copyPoint(result[0] as Point);
    secondPoint.x++;
    result.push(secondPoint);
  }
  return result;
}

/**
 * Go's `nodeSegmentsGuarded`: each node's two sides along the axis (top and bottom when
 * `isHorizontal`). The first side starts at the node's own `topLeft` object, as in Go.
 */
export function nodeSegmentsGuarded(
  nodes: readonly Node[],
  isHorizontal: boolean,
  guard: RouteWorkGuard
): Segment[] {
  const out: Segment[] = [];
  for (const node of nodes) {
    guard.step();
    const topLeft = node.topLeft as Point;
    if (isHorizontal) {
      out.push({ start: topLeft, end: newPoint(topLeft.x + node.width, topLeft.y) });
      out.push({
        start: newPoint(topLeft.x, topLeft.y + node.height),
        end: newPoint(topLeft.x + node.width, topLeft.y + node.height),
      });
    } else {
      out.push({ start: topLeft, end: newPoint(topLeft.x, topLeft.y + node.height) });
      out.push({
        start: newPoint(topLeft.x + node.width, topLeft.y),
        end: newPoint(topLeft.x + node.width, topLeft.y + node.height),
      });
    }
  }
  return out;
}

function axisSegment(
  a: Point,
  b: Point,
  isHorizontal: boolean
): [start: Point, end: Point] | undefined {
  if (isHorizontal) {
    if (a.y !== b.y) return undefined;
    return a.x < b.x ? [a, b] : [b, a];
  }
  if (a.x !== b.x) return undefined;
  return a.y < b.y ? [a, b] : [b, a];
}

/**
 * Go's `edgeSegmentsGuarded`: every horizontal (or vertical) segment of the routes, each from
 * its lower to its higher point, on the routes' own point objects.
 */
export function edgeSegmentsGuarded(
  edges: readonly Edge[],
  isHorizontal: boolean,
  guard: RouteWorkGuard
): EdgeSegment[] {
  const out: EdgeSegment[] = [];
  for (const edge of edges) {
    guard.step();
    for (let index = 0; index < edge.points.length - 1; index++) {
      guard.step();
      const ends = axisSegment(
        edge.points[index] as Point,
        edge.points[index + 1] as Point,
        isHorizontal
      );
      if (ends !== undefined) out.push(newEdgeSegment(ends[0], ends[1], edge));
    }
  }
  return out;
}

/**
 * Go's `balanceSegmentBounds`: the bounds of one segment, kept from the round before with the
 * position they were found at (Go's `[2]geo.Point` value).
 */
export interface BalanceSegmentBounds {
  position: [Point, Point] | undefined;
  floor: number;
  ceil: number;
}

export function newBalanceSegmentBounds(): BalanceSegmentBounds {
  return { position: undefined, floor: 0, ceil: 0 };
}

/** Go's comparison of two `[2]geo.Point` values. */
export function samePosition(
  a: readonly [Point, Point] | undefined,
  b: readonly [Point, Point]
): boolean {
  if (a === undefined) return b[0].x === 0 && b[0].y === 0 && b[1].x === 0 && b[1].y === 0;
  return a[0].x === b[0].x && a[0].y === b[0].y && a[1].x === b[1].x && a[1].y === b[1].y;
}

/** Go's `(*balanceSegmentBounds).update`: only the locked segments after `known` are new. */
export function updateBalanceSegmentBounds(
  bounds: BalanceSegmentBounds,
  segment: Segment,
  locked: readonly Segment[],
  known: number,
  guard: RouteWorkGuard
): [floor: number, ceil: number] {
  const position: [Point, Point] = [copyPoint(segment.start), copyPoint(segment.end)];
  const reused = samePosition(bounds.position, position) ? known : 0;
  let [floor, ceil] = routeSegmentBounds(
    segment,
    locked.slice(reused),
    SEGMENT_SPACING_BUFFER,
    guard
  );
  if (reused > 0) {
    floor = Math.max(floor, bounds.floor);
    ceil = Math.min(ceil, bounds.ceil);
  }
  bounds.position = position;
  bounds.floor = floor;
  bounds.ceil = ceil;
  return [floor, ceil];
}

/**
 * Go's `routeSegmentBounds`, the guarded `geo.Segment.GetBounds`: the nearest other segments
 * on each side, among those within `buffer` along the segment.
 */
export function routeSegmentBounds(
  segment: Segment,
  segments: readonly Segment[],
  buffer: number,
  guard: RouteWorkGuard
): [floor: number, ceil: number] {
  if (segment.start.x === segment.end.x && segment.start.y === segment.end.y) {
    guard.step();
    return [-Infinity, Infinity];
  }
  // A vertical segment moves along x and spans y; a horizontal one the other way round.
  const isHorizontal = segment.start.x === segment.end.x;
  const across = isHorizontal ? (p: Point) => p.x : (p: Point) => p.y;
  const along = isHorizontal ? (p: Point) => p.y : (p: Point) => p.x;
  let ceil = Infinity;
  let floor = -Infinity;
  for (const other of segments) {
    guard.step();
    if (along(other.end) < along(segment.start) - buffer) continue;
    if (along(other.start) > along(segment.end) + buffer) continue;
    const position = across(other.start);
    if (position <= across(segment.start)) floor = Math.max(floor, position);
    if (position > across(segment.start)) ceil = Math.min(ceil, position);
  }
  return [floor, ceil];
}

/** Go's `evenlyDistributeGuarded`: `count` whole steps between floor and ceil. */
export function evenlyDistributeGuarded(
  floor: number,
  ceil: number,
  count: number,
  guard: RouteWorkGuard
): number[] {
  if (count <= 0 || floor >= ceil) {
    guard.step();
    return [];
  }
  const increment = Math.floor((ceil - floor) / (count + 1));
  if (increment <= 0) {
    guard.step();
    return [];
  }
  const out: number[] = [];
  for (let index = 1; index <= count; index++) {
    guard.step();
    out.push(floor + index * increment);
  }
  return out;
}

/** Go's `balanceOrderStatus`, ordered as Go's iota (the caller takes the larger). */
export const BALANCE_ORDER_PRESERVED = 0;
export const BALANCE_ORDER_REVERSED = 1;
export const BALANCE_ORDER_CONTACT_CHANGED = 2;
export type BalanceOrderStatus = 0 | 1 | 2;

function batchMoves(
  batch: readonly EdgeSegment[],
  proposed: readonly number[],
  isHorizontal: boolean,
  guard: RouteWorkGuard
): boolean {
  for (const [i, segment] of batch.entries()) {
    guard.step();
    const old = isHorizontal ? segment.start.x : segment.start.y;
    if (proposed[i] !== old) return true;
  }
  return false;
}

/** One member of the batch against one route outside it. */
function relation(
  segment: EdgeSegment,
  other: EdgeSegment,
  proposal: number,
  isHorizontal: boolean
): BalanceOrderStatus | undefined {
  const old = isHorizontal ? segment.start.x : segment.start.y;
  const position = isHorizontal ? other.start.x : other.start.y;
  const start = isHorizontal ? segment.start.y : segment.start.x;
  const end = isHorizontal ? segment.end.y : segment.end.x;
  const otherStart = isHorizontal ? other.start.y : other.start.x;
  const otherEnd = isHorizontal ? other.end.y : other.end.x;
  if (proposal === old) return undefined;
  // Closed intervals: an elbow at the end of either segment moves with it.
  if (
    Math.max(start, end) < Math.min(otherStart, otherEnd) ||
    Math.max(otherStart, otherEnd) < Math.min(start, end)
  ) {
    return undefined;
  }
  // Making or splitting a shared coordinate is not a crossing improvement.
  if (old === position || proposal === position) return BALANCE_ORDER_CONTACT_CHANGED;
  if (old < position !== proposal < position) return BALANCE_ORDER_REVERSED;
  return undefined;
}

/**
 * Go's `checkBalanceOrder`: whether the proposed positions keep the batch's order against the
 * parallel routes of other movement ranges, reverse it, or change a contact.
 */
export function checkBalanceOrder(
  batch: readonly EdgeSegment[],
  batchSet: ReadonlySet<EdgeSegment>,
  segments: readonly EdgeSegment[],
  proposed: readonly number[],
  isHorizontal: boolean,
  guard: RouteWorkGuard
): BalanceOrderStatus {
  if (!batchMoves(batch, proposed, isHorizontal, guard)) return BALANCE_ORDER_PRESERVED;
  let status: BalanceOrderStatus = BALANCE_ORDER_PRESERVED;
  for (const other of segments) {
    guard.step();
    if (batchSet.has(other)) continue;
    for (const [i, segment] of batch.entries()) {
      guard.step();
      // Segments of one route may meet while an elbow goes; only distinct routes keep order.
      if (edgeSegmentOwner(segment) === edgeSegmentOwner(other)) continue;
      const found = relation(segment, other, proposed[i] as number, isHorizontal);
      if (found === BALANCE_ORDER_CONTACT_CHANGED) return found;
      // A reversal keeps checking: a later relation may forbid the fallback.
      if (found === BALANCE_ORDER_REVERSED) status = found;
    }
  }
  return status;
}
