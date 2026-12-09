// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_edge_set.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_edge_set.go (d2 411e9ce52): a set
// of OVG edges, vertical ones by x and horizontal ones by y, each line sorted by where its
// edges start, that answers crossing and overlap queries. Route search (#1475) keeps the
// segments of the routes it has made in one.

import { search, searchFloat64s } from '../go-sort/search.ts';
import { intersects } from './geometry.ts';
import { isHorizontalEdge, isVerticalEdge, sharePoints } from './ovg-edge.ts';
import type { OVGEdge } from './ovg-edge.ts';
import type { OVGNode } from './ovg-node.ts';
import { chargeSkippedRouteWork } from './work.ts';
import type { WorkBudget } from './work.ts';

/** The low end of an edge along its line. */
function minCoord(e: OVGEdge, isVertical: boolean): number {
  if (isVertical) return e.from.point.y < e.to.point.y ? e.from.point.y : e.to.point.y;
  return e.from.point.x < e.to.point.x ? e.from.point.x : e.to.point.x;
}

/**
 * Go's `ovgEdgeSet` (`newOvgEdgeSet` is `new OVGEdgeSet()`). Go keeps edges by value: two edges with the same ends, length and index
 * are one member, and the set holds copies.
 */
export class OVGEdgeSet {
  readonly horizontalEdges = new Map<number, OVGEdge[]>();
  readonly verticalEdges = new Map<number, OVGEdge[]>();
  readonly horizontals: number[] = [];
  readonly verticals: number[] = [];
  private readonly members = new Map<OVGNode, Map<OVGNode, OVGEdge[]>>();

  /** Whether an equal edge (by value) is in the set. */
  has(edge: OVGEdge): boolean {
    const same = this.members.get(edge.from)?.get(edge.to) ?? [];
    return same.some((e) => e.distance === edge.distance && e.index === edge.index);
  }

  private remember(edge: OVGEdge): void {
    let byTo = this.members.get(edge.from);
    if (byTo === undefined) {
      byTo = new Map();
      this.members.set(edge.from, byTo);
    }
    const same = byTo.get(edge.to);
    if (same === undefined) byTo.set(edge.to, [edge]);
    else same.push(edge);
  }

  /** Go's `insertSortedFloat64`: inserts a line position once, keeping the order. */
  private static insertSortedFloat64(slice: number[], val: number): void {
    const i = searchFloat64s(slice, val);
    if (i < slice.length && slice[i] === val) return;
    slice.splice(i, 0, val);
  }

  /** Go's `insertSortedEdge`: inserts before the first edge that starts at or after it. */
  private static insertSortedEdge(edges: OVGEdge[], edge: OVGEdge, isVertical: boolean): void {
    const edgeMin = minCoord(edge, isVertical);
    const i = search(edges.length, (j) => minCoord(edges[j] as OVGEdge, isVertical) >= edgeMin);
    edges.splice(i, 0, edge);
  }

  /** Go's `add`: adds a copy of the edge, if no equal edge is in the set. */
  add(edge: OVGEdge): void {
    if (this.has(edge)) return;
    const copy = { ...edge };
    this.remember(copy);
    if (isVerticalEdge(edge)) {
      const x = edge.from.point.x;
      let line = this.verticalEdges.get(x);
      if (line === undefined) {
        line = [];
        this.verticalEdges.set(x, line);
        OVGEdgeSet.insertSortedFloat64(this.verticals, x);
      }
      OVGEdgeSet.insertSortedEdge(line, copy, true);
    } else if (isHorizontalEdge(edge)) {
      const y = edge.from.point.y;
      let line = this.horizontalEdges.get(y);
      if (line === undefined) {
        line = [];
        this.horizontalEdges.set(y, line);
        OVGEdgeSet.insertSortedFloat64(this.horizontals, y);
      }
      OVGEdgeSet.insertSortedEdge(line, copy, false);
    }
  }

  /**
   * Go's `addGuarded`: charges the lookup and every shift of the sorted lists first, so that a
   * failed charge leaves the set as it was.
   */
  addGuarded(edge: OVGEdge, guard: WorkBudget): void {
    guard.step();
    if (this.has(edge)) return;
    if (isVerticalEdge(edge)) {
      const line = this.verticalEdges.get(edge.from.point.x);
      if (line === undefined) guard.add(this.verticals.length + 1);
      guard.add((line?.length ?? 0) + 1);
    } else if (isHorizontalEdge(edge)) {
      const line = this.horizontalEdges.get(edge.from.point.y);
      if (line === undefined) guard.add(this.horizontals.length + 1);
      guard.add((line?.length ?? 0) + 1);
    }
    this.add(edge);
  }

  /** Go's `intersectsWithGuarded`. */
  intersectsWithGuarded(edge: OVGEdge, guard: WorkBudget): boolean {
    return this.intersectsWithChecked(edge, guard);
  }

  /**
   * Go's `intersectsWithChecked`: whether the edge overlaps an edge of its own line or crosses
   * one of the other direction, not counting edges it shares an end point with.
   */
  intersectsWithChecked(edge: OVGEdge, guard: WorkBudget | undefined): boolean {
    if (isHorizontalEdge(edge)) {
      return this.query(edge, false, guard);
    }
    if (isVerticalEdge(edge)) return this.query(edge, true, guard);
    return false;
  }

  private query(edge: OVGEdge, vertical: boolean, guard: WorkBudget | undefined): boolean {
    const axes = vertical ? VERTICAL : HORIZONTAL;
    let lo = axes.along(edge.from.point);
    let hi = axes.along(edge.to.point);
    if (hi < lo) [lo, hi] = [hi, lo];
    const at = axes.across(edge.from.point);
    const ownLines = vertical ? this.verticalEdges : this.horizontalEdges;
    // Overlaps on the edge's own line, which is sorted by where its edges start.
    const own = { lines: ownLines, at, lo, hi };
    if (overlapsOnLine(edge, own, axes.along, guard)) return true;
    const others = vertical ? this.horizontals : this.verticals;
    const otherLines = vertical ? this.horizontalEdges : this.verticalEdges;
    // The lines are sorted: charge the skipped prefix as the scan would, then start at the
    // first line that can cross the edge.
    const start = search(others.length, (i) => !((others[i] as number) < lo));
    chargeSkippedRouteWork(guard, start);
    for (const lineCoordinate of others.slice(start)) {
      guard?.step();
      if (lineCoordinate < lo) continue;
      if (hi < lineCoordinate) break;
      const line = { lines: otherLines, at: lineCoordinate, lo: at, hi: at };
      if (crossesOnLine(edge, line, axes.across, guard)) return true;
    }
    return false;
  }

  /** Go's `overlappingEdgesGuarded`. */
  overlappingEdgesGuarded(edge: OVGEdge, guard: WorkBudget): OVGEdge[] {
    return this.overlappingEdgesChecked(edge, guard);
  }

  /** Go's `overlappingEdgesChecked`: the edges of the edge's line that touch it. */
  overlappingEdgesChecked(edge: OVGEdge, guard: WorkBudget | undefined): OVGEdge[] {
    let maybeOverlap: readonly OVGEdge[] = [];
    if (isVerticalEdge(edge)) maybeOverlap = this.verticalEdges.get(edge.from.point.x) ?? [];
    else if (isHorizontalEdge(edge)) {
      maybeOverlap = this.horizontalEdges.get(edge.from.point.y) ?? [];
    }
    const overlapping: OVGEdge[] = [];
    for (const e of maybeOverlap) {
      guard?.step();
      if (intersects(edge.from.point, edge.to.point, e.from.point, e.to.point)) {
        overlapping.push(e);
      }
    }
    return overlapping;
  }
}

type Axis = (p: { x: number; y: number }) => number;

const VERTICAL = { along: (p: { y: number }) => p.y, across: (p: { x: number }) => p.x };
const HORIZONTAL = { along: (p: { x: number }) => p.x, across: (p: { y: number }) => p.y };

/** One line of a set to scan: its edges by coordinate, the line, and the query's range on it. */
interface LineScan {
  readonly lines: ReadonlyMap<number, readonly OVGEdge[]>;
  readonly at: number;
  readonly lo: number;
  readonly hi: number;
}

/**
 * The overlap scan of `intersectsWithChecked`: an edge of the query's own line that overlaps
 * it with positive length, not sharing an end. The line is sorted by start, so the scan stops
 * at the first edge that starts at or after the query's end.
 */
function overlapsOnLine(
  edge: OVGEdge,
  { lines, at, lo, hi }: LineScan,
  along: Axis,
  guard: WorkBudget | undefined
): boolean {
  for (const e of lines.get(at) ?? []) {
    guard?.step();
    const [start, end] = ordered(along(e.from.point), along(e.to.point));
    if (hi <= start) break;
    if (end <= lo) continue;
    if (!sharePoints(edge, e)) return true;
  }
  return false;
}

/**
 * The crossing scan of `intersectsWithChecked` on one line of the other direction: an edge
 * whose closed span holds the query's coordinate `lo` (= `hi`), not sharing an end.
 */
function crossesOnLine(
  edge: OVGEdge,
  { lines, at, lo }: LineScan,
  across: Axis,
  guard: WorkBudget | undefined
): boolean {
  for (const e of lines.get(at) ?? []) {
    guard?.step();
    const [start, end] = ordered(across(e.from.point), across(e.to.point));
    if (lo < start) break;
    if (end < lo) continue;
    if (!sharePoints(edge, e)) return true;
  }
  return false;
}

/** Go's branch on `e.From < e.To`: an edge's ends along an axis, low first. */
function ordered(a: number, b: number): [number, number] {
  return a < b ? [a, b] : [b, a];
}
