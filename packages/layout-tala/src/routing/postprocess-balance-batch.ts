// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/postprocess.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/postprocess.go (d2 411e9ce52): one
// balance batch of `balanceRegularEdgesGuarded` (the body of its loop over the narrowest
// range): which segments move together, their sort, the even spread, the order check and the
// lock. postprocess-balance.ts holds the rounds.

import { round } from '../go-math/mod.ts';
import type { Point } from '../geo/point.ts';
import { segmentOverlaps } from '../geo/segment.ts';
import type { Segment } from '../geo/segment.ts';
import type { Cluster } from '../layoutgraph/cluster.ts';
import { COLUMN, ROW } from '../layoutgraph/cluster.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { edgeSegmentOwner } from '../layoutgraph/edge-segment.ts';
import type { EdgeSegment } from '../layoutgraph/edge-segment.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { balanceReversalRemovesCrossings } from './balance-crossings.ts';
import {
  BALANCE_ORDER_CONTACT_CHANGED,
  BALANCE_ORDER_PRESERVED,
  BALANCE_ORDER_REVERSED,
  checkBalanceOrder,
  evenlyDistributeGuarded,
} from './balance-route-guard.ts';
import type { BalanceOrderStatus } from './balance-route-guard.ts';
import { stableSortRouteValues } from './route-stage-guard.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';
import type { Range } from './tunnel.ts';
import { SEGMENT_SPACING_BUFFER } from './tuning.ts';

/**
 * Go's `map[layoutgraph.EdgeSegment]bool` of locked segments: keyed by the segment's value,
 * its two point pointers and its edge, so two records of one segment are one key.
 */
export class EdgeSegmentValueSet {
  private readonly byStart = new Map<Point, Map<Point, Set<Edge>>>();
  size = 0;

  has(segment: EdgeSegment): boolean {
    return this.byStart.get(segment.start)?.get(segment.end)?.has(segment.edge) ?? false;
  }

  add(segment: EdgeSegment): void {
    let byEnd = this.byStart.get(segment.start);
    if (byEnd === undefined) {
      byEnd = new Map();
      this.byStart.set(segment.start, byEnd);
    }
    let edges = byEnd.get(segment.end);
    if (edges === undefined) {
      edges = new Set();
      byEnd.set(segment.end, edges);
    }
    if (edges.has(segment.edge)) return;
    edges.add(segment.edge);
    this.size++;
  }
}

/** One axis of `balanceRegularEdgesGuarded`: the state its rounds share. */
export interface BalanceAxis {
  readonly g: Graph;
  readonly guard: RouteWorkGuard;
  readonly isHorizontal: boolean;
  /** Node sides, special and locked segments: what bounds a segment's movement. */
  readonly lockedSegments: Segment[];
  readonly lockedEdgeSegments: EdgeSegmentValueSet;
  /** Every segment of the regular routes on this axis. */
  readonly allEdgeSegments: readonly EdgeSegment[];
  /** The segments balancing may move. */
  readonly edgeSegments: readonly EdgeSegment[];
  /** The special routes' segments, for the order check. */
  readonly guardedSpecialEdgeSegments: readonly EdgeSegment[];
}

/** Go's `eq` of `balanceRegularEdgesGuarded`: within one unit. */
export function eq(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1;
}

/** Go's `getSharedCluster`: a cluster that holds an end of both edges. */
function getSharedCluster(edgeA: Edge, edgeB: Edge): Cluster | undefined {
  const fromA = edgeA.from.cluster;
  const toA = edgeA.to.cluster;
  const fromB = edgeB.from.cluster;
  const toB = edgeB.to.cluster;
  if (fromA !== undefined && (fromA === fromB || fromA === toB)) return fromA;
  if (toA !== undefined && (toA === fromB || toA === toB)) return toA;
  return undefined;
}

function position(axis: BalanceAxis, segment: Segment): number {
  return axis.isHorizontal ? segment.start.x : segment.start.y;
}

interface Batch {
  readonly members: EdgeSegment[];
  readonly set: Set<EdgeSegment>;
}

function join(batch: Batch, segment: EdgeSegment): void {
  batch.members.push(segment);
  batch.set.add(segment);
}

/** The unlocked segments of the same range that overlap `s`. */
function joinOverlapping(
  axis: BalanceAxis,
  batch: Batch,
  s: EdgeSegment,
  inRange: readonly EdgeSegment[]
) {
  for (const other of inRange) {
    axis.guard.step();
    if (s === other || axis.lockedEdgeSegments.has(other)) continue;
    // Segments of one edge keep no buffer from each other.
    const buffer = edgeSegmentOwner(s) === edgeSegmentOwner(other) ? 0 : SEGMENT_SPACING_BUFFER;
    if (segmentOverlaps(s, other, axis.isHorizontal, buffer)) join(batch, other);
  }
}

/**
 * Cluster mid-segments at one coordinate are balanced in a combined range: a column's
 * horizontally, a row's vertically.
 */
function balancesWithCluster(axis: BalanceAxis, s: EdgeSegment, other: EdgeSegment): boolean {
  const cluster = getSharedCluster(edgeSegmentOwner(s), edgeSegmentOwner(other));
  if (cluster === undefined || cluster.arrangement !== cluster.desiredArrangement) return false;
  if (axis.isHorizontal) return cluster.arrangement === COLUMN && eq(s.start.x, other.start.x);
  return cluster.arrangement === ROW && eq(s.start.y, other.start.y);
}

/** Segments that share a route with `s`, even partly, move with it to keep the route shared. */
function joinShared(axis: BalanceAxis, batch: Batch, s: EdgeSegment): void {
  for (const other of axis.edgeSegments) {
    axis.guard.step();
    if (batch.set.has(other) || axis.lockedEdgeSegments.has(other)) continue;
    if (balancesWithCluster(axis, s, other)) {
      join(batch, other);
      continue;
    }
    if (!segmentOverlaps(s, other, axis.isHorizontal, 1)) continue;
    if (eq(position(axis, s), position(axis, other))) join(batch, other);
  }
}

function sortBatch(axis: BalanceAxis, members: EdgeSegment[]): void {
  stableSortRouteValues(
    members,
    (a, b) => {
      const primaryA = axis.isHorizontal ? a.start.x : a.start.y;
      const primaryB = axis.isHorizontal ? b.start.x : b.start.y;
      const secondaryA = axis.isHorizontal ? a.start.y : a.start.x;
      const secondaryB = axis.isHorizontal ? b.start.y : b.start.x;
      if (primaryA === primaryB) return secondaryA < secondaryB;
      return primaryA < primaryB;
    },
    axis.guard
  );
}

/**
 * The batch's new positions: an even spread over the range, one value for each distinct
 * (rounded) position, so that shared routes stay shared.
 */
function propose(axis: BalanceAxis, members: readonly EdgeSegment[], minRange: Range): number[] {
  const guard = axis.guard;
  const distinctPositions = new Set<number>();
  for (const s of members) {
    guard.step();
    distinctPositions.add(round(position(axis, s)));
  }
  const distributionVals = evenlyDistributeGuarded(
    minRange.start,
    minRange.end,
    distinctPositions.size,
    guard
  );
  const proposed: number[] = [];
  for (const segment of members) {
    guard.step();
    proposed.push(position(axis, segment));
  }
  let segmentIndex = 0;
  for (const val of distributionVals) {
    guard.step();
    let sharedCount = 0;
    while (segmentIndex + sharedCount < members.length) {
      guard.step();
      const first = position(axis, members[segmentIndex] as EdgeSegment);
      const next = position(axis, members[segmentIndex + sharedCount] as EdgeSegment);
      if (!eq(first, next)) break;
      sharedCount++;
    }
    for (let i = segmentIndex; i < segmentIndex + sharedCount; i++) {
      guard.step();
      proposed[i] = val;
    }
    segmentIndex += sharedCount;
  }
  return proposed;
}

function accepts(axis: BalanceAxis, batch: Batch, proposed: readonly number[]): boolean {
  const { guard, isHorizontal } = axis;
  let order: BalanceOrderStatus = checkBalanceOrder(
    batch.members,
    batch.set,
    axis.allEdgeSegments,
    proposed,
    isHorizontal,
    guard
  );
  if (order !== BALANCE_ORDER_CONTACT_CHANGED) {
    const specialOrder = checkBalanceOrder(
      batch.members,
      batch.set,
      axis.guardedSpecialEdgeSegments,
      proposed,
      isHorizontal,
      guard
    );
    order = Math.max(order, specialOrder) as BalanceOrderStatus;
  }
  if (order === BALANCE_ORDER_REVERSED) {
    return balanceReversalRemovesCrossings(axis.g, batch.members, proposed, isHorizontal, guard);
  }
  return order === BALANCE_ORDER_PRESERVED;
}

/** One batch: the segments that move with `s`, spread over the narrowest range and locked. */
export function balanceBatch(
  axis: BalanceAxis,
  s: EdgeSegment,
  inRange: readonly EdgeSegment[],
  minRange: Range
): void {
  const guard = axis.guard;
  const batch: Batch = { members: [s], set: new Set([s]) };
  joinOverlapping(axis, batch, s, inRange);
  joinShared(axis, batch, s);
  sortBatch(axis, batch.members);
  const proposed = propose(axis, batch.members, minRange);
  if (accepts(axis, batch, proposed)) {
    for (const [i, segment] of batch.members.entries()) {
      guard.step();
      const value = proposed[i] as number;
      if (axis.isHorizontal) {
        segment.start.x = value;
        segment.end.x = value;
      } else {
        segment.start.y = value;
        segment.end.y = value;
      }
    }
  }
  for (const member of batch.members) {
    guard.step();
    axis.lockedEdgeSegments.add(member);
    axis.lockedSegments.push(member);
  }
}
