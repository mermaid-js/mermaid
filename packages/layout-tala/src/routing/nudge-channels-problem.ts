// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/nudge_channels.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/nudge_channels.go (d2 411e9ce52): the
// channel problem (`channelGroup`, `channelArc`, `channelProblem`) and `buildChannelProblem`,
// split into its steps: the locked routes and fixed points, the groups of collinear
// overlapping segments (a union-find), their node clearance, their walls, and the arcs
// between groups that overlap.

import type { Point } from '../geo/point.ts';
import { segmentOverlaps } from '../geo/segment.ts';
import type { Segment } from '../geo/segment.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import { edgeSegmentOwner } from '../layoutgraph/edge-segment.ts';
import type { EdgeSegment } from '../layoutgraph/edge-segment.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import {
  edgeSegmentsGuarded,
  nodeSegmentsGuarded,
  routeSegmentBounds,
} from './balance-route-guard.ts';
import { channelCoordinate, channelRoot } from './nudge-channels.ts';
import { hasFixedBalancingPorts } from './port-interior-balance-ports.ts';
import { isSpecialEdgeForBalancing } from './postprocess.ts';
import { stableSortRouteValues } from './route-stage-guard.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';
import type { Range } from './tunnel.ts';
import { SEGMENT_SPACING_BUFFER } from './tuning.ts';

/** Go's `channelGroup`: collinear segments that move together as one channel. */
export interface ChannelGroup {
  readonly segments: EdgeSegment[];
  position: number;
  lower: number;
  upper: number;
  fixed: boolean;
  nodeClearance: Range | undefined;
}

/** Go's `channelArc`: group `from` lies before group `to`. Legs of one route may meet. */
export interface ChannelArc {
  readonly from: number;
  readonly to: number;
  readonly separate: boolean;
}

/** Go's `channelProblem`. */
export interface ChannelProblem {
  readonly groups: ChannelGroup[];
  readonly arcs: ChannelArc[];
}

interface Locks {
  readonly fixedPoints: Set<Point>;
  readonly lockedEdges: Map<Edge, boolean>;
}

/** Route ends and node corners are fixed; curved, loop, tree, special or bent routes lock. */
function locks(g: Graph, guard: RouteWorkGuard): Locks {
  const fixedPoints = new Set<Point>();
  for (const n of g.nodes) fixedPoints.add(n.topLeft as Point);
  const lockedEdges = new Map<Edge, boolean>();
  for (const e of g.edges) {
    guard.step();
    if (e.points.length < 2) continue;
    fixedPoints.add(e.points[0] as Point);
    fixedPoints.add(e.points[e.points.length - 1] as Point);
    let locked =
      e.isCurve ||
      isLoop(e) ||
      g.nodeToTree.has(e.from) ||
      g.nodeToTree.has(e.to) ||
      (isSpecialEdgeForBalancing(g, e) && !hasFixedBalancingPorts(e));
    for (let i = 1; i < e.points.length; i++) {
      guard.step();
      const a = e.points[i - 1] as Point;
      const b = e.points[i] as Point;
      if ((a.x !== b.x && a.y !== b.y) || (a.x === b.x && a.y === b.y)) locked = true;
    }
    lockedEdges.set(e, locked);
  }
  return { fixedPoints, lockedEdges };
}

/** Collinear segments that overlap within the spacing buffer are one component. */
function components(segments: readonly EdgeSegment[], horizontal: boolean, guard: RouteWorkGuard) {
  const parent = segments.map((_, i) => i);
  for (const [i, s] of segments.entries()) {
    for (let j = 0; j < i; j++) {
      guard.step();
      const other = segments[j] as EdgeSegment;
      if (
        channelCoordinate(s.start, horizontal) === channelCoordinate(other.start, horizontal) &&
        segmentOverlaps(s, other, horizontal, SEGMENT_SPACING_BUFFER)
      ) {
        parent[channelRoot(parent, i)] = channelRoot(parent, j);
      }
    }
  }
  return parent;
}

/** An end of the segment is at a corner of a 1x1 node. */
function touchesUnitNode(g: Graph, s: EdgeSegment, guard: RouteWorkGuard): boolean {
  let touches = false;
  for (const n of g.nodes) {
    guard.step();
    if (n.width !== 1 || n.height !== 1) continue;
    const topLeft = n.topLeft as Point;
    for (const p of [s.start, s.end]) {
      if (
        (p.x === topLeft.x || p.x === topLeft.x + 1) &&
        (p.y === topLeft.y || p.y === topLeft.y + 1)
      ) {
        touches = true;
      }
    }
  }
  return touches;
}

function groupsOf(
  g: Graph,
  segments: readonly EdgeSegment[],
  horizontal: boolean,
  guard: RouteWorkGuard
): ChannelGroup[] {
  const { fixedPoints, lockedEdges } = locks(g, guard);
  const parent = components(segments, horizontal, guard);
  const byRoot = new Map<number, ChannelGroup>();
  const groups: ChannelGroup[] = [];
  for (const [i, s] of segments.entries()) {
    guard.step();
    const id = channelRoot(parent, i);
    let group = byRoot.get(id);
    if (group === undefined) {
      group = {
        segments: [],
        position: channelCoordinate(s.start, horizontal),
        lower: 0,
        upper: 0,
        fixed: false,
        nodeClearance: undefined,
      };
      byRoot.set(id, group);
      groups.push(group);
    }
    group.segments.push(s);
    group.fixed =
      group.fixed ||
      (lockedEdges.get(edgeSegmentOwner(s)) ?? false) ||
      fixedPoints.has(s.start) ||
      fixedPoints.has(s.end);
    if (touchesUnitNode(g, s, guard)) group.fixed = true;
  }
  return groups;
}

/**
 * A free group keeps a short gap to a node wall it has, and may close a longer one only to the
 * spacing distance: absolute bounds, apart from the shared gap variable.
 */
function setNodeClearance(
  groups: readonly ChannelGroup[],
  nodeWalls: readonly Segment[],
  guard: RouteWorkGuard
): void {
  for (const group of groups) {
    if (group.fixed) continue;
    const clearance: Range = { start: -Infinity, end: Infinity };
    for (const segment of group.segments) {
      const [lower, upper] = routeSegmentBounds(segment, nodeWalls, SEGMENT_SPACING_BUFFER, guard);
      if (lower !== -Infinity) {
        clearance.start = Math.max(
          clearance.start,
          lower + Math.min(group.position - lower, SEGMENT_SPACING_BUFFER)
        );
      }
      if (upper !== Infinity) {
        clearance.end = Math.min(
          clearance.end,
          upper - Math.min(upper - group.position, SEGMENT_SPACING_BUFFER)
        );
      }
    }
    group.nodeClearance = clearance;
  }
}

/**
 * Each free group's walls on both sides; a group without a real wall on each side, or whose
 * walls do not hold its position, is fixed and becomes a wall. Two passes, as in Go.
 */
function setWalls(groups: readonly ChannelGroup[], fixed: Segment[], guard: RouteWorkGuard): void {
  for (const group of groups) if (group.fixed) fixed.push(...group.segments);
  for (let pass = 0; pass < 2; pass++) {
    for (const group of groups) {
      if (group.fixed) continue;
      setGroupWalls(group, fixed, guard);
      if (!wallsHold(group)) {
        group.fixed = true;
        fixed.push(...group.segments);
      }
    }
  }
}

/** A free group's walls: the nearest fixed segments on each side of every segment. */
function setGroupWalls(
  group: ChannelGroup,
  fixed: readonly Segment[],
  guard: RouteWorkGuard
): void {
  group.lower = -Infinity;
  group.upper = Infinity;
  for (const s of group.segments) {
    const [lo, hi] = routeSegmentBounds(s, fixed, SEGMENT_SPACING_BUFFER, guard);
    group.lower = Math.max(group.lower, lo);
    group.upper = Math.min(group.upper, hi);
  }
}

/** The group has a real wall on each side, and they hold its position between them. */
function wallsHold(group: ChannelGroup): boolean {
  return !(
    Math.abs(group.lower) === Infinity ||
    Math.abs(group.upper) === Infinity ||
    group.lower > group.position ||
    group.upper < group.position ||
    group.lower >= group.upper
  );
}

function soleOwner(a: ChannelGroup, b: ChannelGroup): boolean {
  const owner = edgeSegmentOwner(a.segments[0] as EdgeSegment);
  let sameOwner = true;
  for (const s of a.segments) sameOwner = sameOwner && edgeSegmentOwner(s) === owner;
  for (const s of b.segments) sameOwner = sameOwner && edgeSegmentOwner(s) === owner;
  return sameOwner;
}

/** Whether a segment of `a` overlaps one of `b`; one step for each pair, as in Go. */
function groupsLinked(
  a: ChannelGroup,
  b: ChannelGroup,
  horizontal: boolean,
  buffer: number,
  guard: RouteWorkGuard
): boolean {
  let linked = false;
  for (const s of a.segments) {
    for (const t of b.segments) {
      guard.step();
      linked = linked || segmentOverlaps(s, t, horizontal, buffer);
    }
  }
  return linked;
}

/** The arcs between free groups (sorted by position) that overlap. */
function arcsOf(
  groups: readonly ChannelGroup[],
  horizontal: boolean,
  guard: RouteWorkGuard
): ChannelArc[] {
  const arcs: ChannelArc[] = [];
  for (const [i, a] of groups.entries()) {
    for (let j = i + 1; j < groups.length; j++) {
      const b = groups[j] as ChannelGroup;
      const sameOwner = soleOwner(a, b);
      const buffer = sameOwner ? 0 : SEGMENT_SPACING_BUFFER;
      if (groupsLinked(a, b, horizontal, buffer, guard)) {
        arcs.push({ from: i, to: j, separate: !sameOwner });
      }
    }
  }
  return arcs;
}

/** Go's `buildChannelProblem`: the free channel groups on one axis and their order. */
export function buildChannelProblem(
  g: Graph,
  horizontal: boolean,
  guard: RouteWorkGuard
): ChannelProblem {
  const segments = edgeSegmentsGuarded(g.edges, !horizontal, guard);
  const groups = groupsOf(g, segments, horizontal, guard);
  const fixed = nodeSegmentsGuarded(g.nodes, !horizontal, guard);
  setNodeClearance(groups, fixed, guard);
  setWalls(groups, fixed, guard);
  const free = groups.filter((group) => !group.fixed);
  stableSortRouteValues(free, (a, b) => a.position < b.position, guard);
  return { groups: free, arcs: arcsOf(free, horizontal, guard) };
}
