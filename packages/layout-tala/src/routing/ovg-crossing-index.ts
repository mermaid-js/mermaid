// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_crossing_index.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_crossing_index.go (d2 411e9ce52):
// the index of the OVG's grid edges that route search marks as crossed by the routes it has
// made. Each line keeps its edges as intervals sorted by start, with prefix maxima of their
// ends, so a query skips the intervals that end before it.
//
// `ovgRouterShared` here holds what the crossing index shares between flavor routers, and the
// point classes of route_search_index.go (#1475, route-search-index.ts). The route search guard
// is #1475's (route-search-guard.ts): this file needs only its `reserveSort`, `step` and `add`
// (`RouteSearchBudget`).

import { bitsLen } from '../go-math/math-bits.ts';
import { search } from '../go-sort/search.ts';
import { compareNumbers } from '../go-sort/sort.ts';
import { sortFunc } from '../xsort/xsort.ts';
import type { OVG } from './ovg.ts';
import { isHorizontalEdge, isVerticalEdge, sharePoints } from './ovg-edge.ts';
import type { OVGEdge } from './ovg-edge.ts';
import type { OVGPointClasses } from './route-search-index.ts';
import type { WorkBudget } from './work.ts';

/** The part of Go's `routeSearchWorkGuard` the crossing index charges. */
export interface RouteSearchBudget extends WorkBudget {
  /** Go's `reserveSort`: one step for fewer than two values, else n log n units. */
  reserveSort(length: number): void;
}

/** Go's `gridInterval`. */
export interface GridInterval {
  readonly edge: OVGEdge;
  readonly start: number;
  readonly end: number;
  maxEnd: number;
}

/** Go's `gridLine`. */
export interface GridLine {
  readonly coordinate: number;
  readonly intervals: GridInterval[];
}

/** Go's `gridLines`. */
export type GridLines = readonly GridLine[];

/**
 * Go's `ovgEdgeSlot` (route_search_index.go): the edge's position in `edges`, or -1 when the
 * edge is not the one there.
 */
export function ovgEdgeSlot(edges: readonly OVGEdge[], edge: OVGEdge): number {
  const i = edge.index;
  return i < edges.length && edges[i] === edge ? i : -1;
}

/** Go's `ovgCrossingIndex`. */
export class OVGCrossingIndex {
  readonly horizontal: GridLines;
  readonly vertical: GridLines;
  /** The OVG's edges when the index was made (a copy); a crossed one is marked by position. */
  readonly edges: readonly OVGEdge[];
  readonly crossedSlots: boolean[];
  crossedOther: Set<OVGEdge> | undefined;

  /** Go's `newCrossingIndexState`. */
  constructor(ovg: OVG, horizontal: GridLines, vertical: GridLines) {
    this.horizontal = horizontal;
    this.vertical = vertical;
    // Go keeps the slice header of this moment: an edge the OVG gains later has no slot, and
    // the maps answer for it (#1475). A copy is that header.
    this.edges = [...ovg.edges];
    this.crossedSlots = Array.from({ length: ovg.edges.length }, () => false);
  }

  /** Go's `markCrossed`. */
  markCrossed(edge: OVGEdge): void {
    const slot = ovgEdgeSlot(this.edges, edge);
    if (slot >= 0) {
      this.crossedSlots[slot] = true;
      return;
    }
    (this.crossedOther ??= new Set()).add(edge);
  }

  /** Go's `isCrossed`. */
  isCrossed(edge: OVGEdge): boolean {
    const slot = ovgEdgeSlot(this.edges, edge);
    if (slot >= 0) return this.crossedSlots[slot] === true;
    return this.crossedOther?.has(edge) === true;
  }

  /**
   * Go's `add`: marks the grid edges that the route segment overlaps on its own line
   * (positive length) or crosses, other than those it shares an end point with.
   */
  add(segment: OVGEdge, guard: RouteSearchBudget): void {
    let axis = segment.from.point.y;
    let a = segment.from.point.x;
    let b = segment.to.point.x;
    let parallel = this.horizontal;
    let perpendicular = this.vertical;
    if (isVerticalEdge(segment)) {
      axis = segment.from.point.x;
      a = segment.from.point.y;
      b = segment.to.point.y;
      [parallel, perpendicular] = [perpendicular, parallel];
    } else if (!isHorizontalEdge(segment)) {
      return;
    }
    const start = Math.min(a, b);
    const end = Math.max(a, b);
    visitGridLines(parallel, { first: axis, last: axis, start, end }, guard, (_, i) => {
      if (start < i.end && i.start < end && !sharePoints(i.edge, segment)) this.markCrossed(i.edge);
    });
    const across = { first: start, last: end, start: axis, end: axis };
    visitGridLines(perpendicular, across, guard, (_, i) => {
      if (!sharePoints(i.edge, segment)) this.markCrossed(i.edge);
    });
  }
}

/**
 * Go's `indexGridLines`: the lines of a map of edges by coordinate, each with its intervals
 * sorted by start and their running maximum end, the lines sorted by coordinate.
 */
export function indexGridLines(
  lines: ReadonlyMap<number, readonly OVGEdge[]>,
  vertical: boolean,
  guard: RouteSearchBudget
): GridLine[] {
  guard.reserveSort(lines.size);
  const index: GridLine[] = [];
  for (const [coordinate, edges] of lines) {
    guard.reserveSort(edges.length);
    const intervals = edges.map((edge): GridInterval => {
      guard.step();
      const a = vertical ? edge.from.point.y : edge.from.point.x;
      const b = vertical ? edge.to.point.y : edge.to.point.x;
      return { edge, start: Math.min(a, b), end: Math.max(a, b), maxEnd: 0 };
    });
    sortFunc(intervals, (x, y) => compareNumbers(x.start, y.start));
    let maxEnd = -Infinity;
    for (const interval of intervals) {
      guard.step();
      maxEnd = Math.max(maxEnd, interval.end);
      interval.maxEnd = maxEnd;
    }
    index.push({ coordinate, intervals });
  }
  sortFunc(index, (x, y) => compareNumbers(x.coordinate, y.coordinate));
  return index;
}

/** Go's `ovgRouterShared`: the grid lines the flavor routers of one OVG share. */
export interface OVGRouterShared {
  ovg: OVG | undefined;
  edgeCount: number;
  horizontal: GridLines;
  vertical: GridLines;
  /** What `indexGridLines` charged for both line sets. */
  units: number;
  /** The OVG's point classes (route-search-index.ts), made by the first router that asks. */
  classes?: OVGPointClasses | undefined;
}

/** Go's zero `ovgRouterShared`: what the routers of one routing call share, still empty. */
export function newOVGRouterShared(): OVGRouterShared {
  return { ovg: undefined, edgeCount: 0, horizontal: [], vertical: [], units: 0 };
}

/** Go's `routeSortUnits`: what `reserveSort` charges. */
export function routeSortUnits(length: number): number {
  if (length < 2) return 1;
  return length * bitsLen(length - 1);
}

/** Go's `gridLinesUnits`: what `indexGridLines` charged for `lines`. */
export function gridLinesUnits(lines: GridLines): number {
  let units = routeSortUnits(lines.length);
  for (const line of lines) {
    units += routeSortUnits(line.intervals.length) + 2 * line.intervals.length;
  }
  return units;
}

/**
 * Go's `newSharedOVGCrossingIndex`: the index for one of several routers of one unchanged
 * OVG. The first builds the lines; the others reuse them and are charged the same work at
 * once, which fails exactly when building would.
 */
export function newSharedOVGCrossingIndex(
  ovg: OVG,
  shared: OVGRouterShared | undefined,
  guard: RouteSearchBudget
): OVGCrossingIndex {
  if (shared === undefined) return newOVGCrossingIndex(ovg, guard);
  if (shared.ovg !== ovg || shared.edgeCount !== ovg.edges.length) {
    const index = newOVGCrossingIndex(ovg, guard);
    // Go replaces the whole struct here, which also clears its point classes.
    shared.classes = undefined;
    shared.ovg = ovg;
    shared.edgeCount = ovg.edges.length;
    shared.horizontal = index.horizontal;
    shared.vertical = index.vertical;
    shared.units = gridLinesUnits(index.horizontal) + gridLinesUnits(index.vertical);
    return index;
  }
  guard.add(shared.units);
  return new OVGCrossingIndex(ovg, shared.horizontal, shared.vertical);
}

/** Go's `newOVGCrossingIndex`. */
export function newOVGCrossingIndex(ovg: OVG, guard: RouteSearchBudget): OVGCrossingIndex {
  const h = indexGridLines(ovg.horizontalEdges, false, guard);
  const v = indexGridLines(ovg.verticalEdges, true, guard);
  return new OVGCrossingIndex(ovg, h, v);
}

/** The lines `first` to `last`, and the stretch `start` to `end` along them. */
export interface GridRange {
  readonly first: number;
  readonly last: number;
  readonly start: number;
  readonly end: number;
}

/**
 * Go's `(gridLines).visit`: every interval of the lines from `first` to `last` that meets the
 * range `start` to `end` (closed).
 */
export function visitGridLines(
  lines: GridLines,
  { first, last, start, end }: GridRange,
  guard: RouteSearchBudget,
  match: (coordinate: number, interval: GridInterval) => void
): void {
  guard.add(bitsLen(lines.length));
  const i = search(lines.length, (k) => (lines[k] as GridLine).coordinate >= first);
  for (const line of lines.slice(i)) {
    guard.step();
    if (line.coordinate > last) break;
    const { intervals } = line;
    guard.add(bitsLen(intervals.length));
    const j = search(intervals.length, (k) => (intervals[k] as GridInterval).maxEnd >= start);
    for (const interval of intervals.slice(j)) {
      guard.step();
      if (interval.start > end) break;
      if (interval.end >= start) match(line.coordinate, interval);
    }
  }
}
