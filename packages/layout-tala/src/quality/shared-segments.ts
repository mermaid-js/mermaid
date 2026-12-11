// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/quality/labels.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/quality/labels.go (d2 411e9ce52):
// `findSharedSegments` and `sortSharedSegments`, the stretches several routes run along, which
// the completed-layout score keeps edge labels off.
//
// Go groups the segments in maps keyed by their coordinate and walks the maps in Go's random
// order; the caller only counts overlaps with the result, so no order of the groups is Go's
// more than another. The port walks them in insertion order.

import { copyPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { newSegment } from '../geo/segment.ts';
import type { Segment } from '../geo/segment.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { WorkGuard } from '../limits/work.ts';

type Groups = Map<number, Segment[]>;

const append = (groups: Groups, key: number, segment: Segment): void => {
  const group = groups.get(key);
  if (group === undefined) groups.set(key, [segment]);
  else group.push(segment);
};

/** The axis-parallel segments of every route, by the coordinate they run at, low end first. */
function groupSegments(edges: readonly Edge[], guard: WorkGuard): [Groups, Groups] {
  const vertical: Groups = new Map();
  const horizontal: Groups = new Map();
  for (const edge of edges) {
    guard.step();
    for (let i = 0; i < edge.points.length - 1; i++) {
      guard.step();
      const segment = newSegment(
        copyPoint(edge.points[i] as Point),
        copyPoint(edge.points[i + 1] as Point)
      );
      const { start, end } = segment;
      if (start.x === end.x) {
        if (end.y < start.y) [end.y, start.y] = [start.y, end.y];
        append(vertical, start.x, segment);
      } else if (start.y === end.y) {
        if (end.x < start.x) [end.x, start.x] = [start.x, end.x];
        append(horizontal, start.y, segment);
      }
    }
  }
  return [vertical, horizontal];
}

/** The overlaps of one group's segments, which all run at one coordinate. */
function addGroup(
  shared: Segment[],
  segments: Segment[],
  horizontal: boolean,
  guard: WorkGuard
): void {
  const coordinate = (point: Point): number => (horizontal ? point.x : point.y);
  const setCoordinate = (point: Point, value: number): void => {
    if (horizontal) point.x = value;
    else point.y = value;
  };
  sortSharedSegments(segments, coordinate, guard);
  let previous = segments[0] as Segment;
  let overlap: Segment | undefined;
  for (let i = 1; i < segments.length; i++) {
    guard.step();
    const current = segments[i] as Segment;
    if (coordinate(previous.end) > coordinate(current.start)) {
      const minimumOverlap = Math.min(coordinate(previous.end), coordinate(current.end));
      if (overlap === undefined) {
        overlap = newSegment(copyPoint(current.start), copyPoint(current.start));
        setCoordinate(overlap.end, minimumOverlap);
      } else {
        setCoordinate(overlap.end, Math.max(coordinate(overlap.end), minimumOverlap));
      }
    } else if (overlap !== undefined) {
      shared.push(overlap);
      overlap = undefined;
    }
    if (coordinate(current.end) > coordinate(previous.end)) previous = current;
  }
  if (overlap !== undefined) shared.push(overlap);
}

/** Go's `findSharedSegments`: the stretches where two or more routes run on one line. */
export function findSharedSegments(edges: readonly Edge[], guard: WorkGuard): Segment[] {
  guard.step();
  const [vertical, horizontal] = groupSegments(edges, guard);
  const shared: Segment[] = [];
  for (const [groups, isHorizontal] of [
    [vertical, false],
    [horizontal, true],
  ] as const) {
    for (const segments of groups.values()) {
      guard.step();
      if (segments.length === 1) continue;
      addGroup(shared, segments, isHorizontal, guard);
    }
  }
  return shared;
}

interface Merge {
  readonly items: Segment[];
  readonly buffer: Segment[];
  readonly less: (left: Segment, right: Segment) => boolean;
  readonly guard: WorkGuard;
}

/** One merge of the runs `[start, middle)` and `[middle, end)`, a step for each element. */
function mergeRuns(m: Merge, start: number, middle: number, end: number): void {
  const { items, buffer, guard } = m;
  let left = start;
  let right = middle;
  let output = start;
  while (left < middle && right < end) {
    guard.step();
    if (m.less(items[right] as Segment, items[left] as Segment)) {
      buffer[output] = items[right++] as Segment;
    } else {
      buffer[output] = items[left++] as Segment;
    }
    output++;
  }
  while (left < middle) {
    guard.step();
    buffer[output++] = items[left++] as Segment;
  }
  while (right < end) {
    guard.step();
    buffer[output++] = items[right++] as Segment;
  }
}

/**
 * Go's `sortSharedSegments`: a bottom-up merge sort by start, then end, that charges every
 * element it moves.
 */
export function sortSharedSegments(
  segments: Segment[],
  coordinate: (point: Point) => number,
  guard: WorkGuard
): void {
  if (segments.length < 2) return;
  const less = (left: Segment, right: Segment): boolean =>
    coordinate(left.start) === coordinate(right.start)
      ? coordinate(left.end) < coordinate(right.end)
      : coordinate(left.start) < coordinate(right.start);
  let items = segments;
  // Sized, with holes: each merge pass writes every slot before the next pass reads it.
  let buffer: Segment[] = [];
  buffer.length = segments.length;
  for (let width = 1; width < items.length; ) {
    for (let start = 0; start < items.length; start += 2 * width) {
      const middle = Math.min(start + width, items.length);
      const end = Math.min(start + 2 * width, items.length);
      mergeRuns({ items, buffer, less, guard }, start, middle, end);
    }
    [items, buffer] = [buffer, items];
    if (width > Math.floor(items.length / 2)) break;
    width *= 2;
  }
  if (items !== segments) for (let i = 0; i < items.length; i++) segments[i] = items[i] as Segment;
}
