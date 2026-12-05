// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/labeling/placement.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/labeling/placement.go (d2 411e9ce52):
// `findSharedSegmentsChecked`, the stretches of route that several edges run along together.
//
// Go groups the segments in maps keyed by coordinate and ranges over them, in Go's random map
// order; a JavaScript map gives insertion order, one of the orders Go allows. Placement only
// counts overlaps with the shared stretches, so their order does not change a layout.

import { copyPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { newSegment } from '../geo/segment.ts';
import type { Segment } from '../geo/segment.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { sortSharedSegmentGroup } from './guard.ts';

/**
 * The box round a shared stretch that labels keep off: the stretch, `clearance` to each side of
 * its line. Go builds it in `labeling` (placement.go) and again in `quality` (labels.go).
 */
export function sharedSegmentBox(
  segment: Segment,
  clearance: number
): { topLeft: Point; width: number; height: number } {
  const topLeft = copyPoint(segment.start);
  let width = segment.end.x - segment.start.x;
  let height = segment.end.y - segment.start.y;
  if (segment.end.x === segment.start.x) {
    width = 2 * clearance;
    topLeft.x -= clearance;
  } else {
    height = 2 * clearance;
    topLeft.y -= clearance;
  }
  return { topLeft, width, height };
}

/** A unit of work, or nothing to charge. */
export type Step = (() => void) | undefined;

/**
 * The segment from `a` to `b`, top to bottom or left to right, and the line it lies on;
 * `undefined` for a point or a slanted segment.
 */
function orientedSegment(a: Point, b: Point): { segment: Segment; vertical: boolean } | undefined {
  const segment = newSegment(copyPoint(a), copyPoint(b));
  const { start, end } = segment;
  if (start.x === end.x && start.y === end.y) return undefined;
  if (start.x === end.x) {
    if (end.y < start.y) [end.y, start.y] = [start.y, end.y];
    return { segment, vertical: true };
  }
  if (start.y === end.y) {
    if (end.x < start.x) [end.x, start.x] = [start.x, end.x];
    return { segment, vertical: false };
  }
  return undefined;
}

function addToGroup(map: Map<number, Segment[]>, key: number, segment: Segment): void {
  const list = map.get(key);
  if (list === undefined) map.set(key, [segment]);
  else list.push(segment);
}

/** Each axis-aligned segment of the routes, grouped by the line it lies on. */
function groupSegments(
  edges: readonly Edge[],
  step: Step
): { vertical: Map<number, Segment[]>; horizontal: Map<number, Segment[]> } {
  const vertical = new Map<number, Segment[]>();
  const horizontal = new Map<number, Segment[]>();
  for (const edge of edges) {
    step?.();
    for (let i = 0; i < edge.points.length - 1; i++) {
      step?.();
      const oriented = orientedSegment(edge.points[i] as Point, edge.points[i + 1] as Point);
      if (oriented === undefined) continue;
      if (oriented.vertical) addToGroup(vertical, oriented.segment.start.x, oriented.segment);
      else addToGroup(horizontal, oriented.segment.start.y, oriented.segment);
    }
  }
  return { vertical, horizontal };
}

/** The shared stretches of one line's segments, sorted by start. */
function sharedOfGroup(
  segments: Segment[],
  isHorizontal: boolean,
  out: Segment[],
  step: Step
): void {
  const coordinate = (p: Point): number => (isHorizontal ? p.x : p.y);
  const setCoordinate = (p: Point, v: number): void => {
    if (isHorizontal) p.x = v;
    else p.y = v;
  };
  sortSharedSegmentGroup(segments, coordinate, step);
  let prev = segments[0] as Segment;
  let shared: Segment | undefined;
  for (let i = 1; i < segments.length; i++) {
    step?.();
    const curr = segments[i] as Segment;
    if (coordinate(prev.end) > coordinate(curr.start)) {
      // A long trunk can hold disjoint shared stretches; keep the corridor between them free.
      if (shared !== undefined && coordinate(curr.start) > coordinate(shared.end)) {
        out.push(shared);
        shared = undefined;
      }
      if (shared === undefined) {
        shared = newSegment(copyPoint(curr.start), copyPoint(curr.start));
        setCoordinate(shared.end, Math.min(coordinate(prev.end), coordinate(curr.end)));
      } else {
        // Extend the ongoing overlap.
        const minOverlap = Math.min(coordinate(prev.end), coordinate(curr.end));
        setCoordinate(shared.end, Math.max(coordinate(shared.end), minOverlap));
      }
    } else if (shared !== undefined) {
      // No overlap to extend: close it.
      out.push(shared);
      shared = undefined;
    }
    // Keep prev as the longest segment.
    if (coordinate(curr.end) > coordinate(prev.end)) prev = curr;
  }
  if (shared !== undefined) out.push(shared);
}

/**
 * Go's `findSharedSegmentsChecked`: the longest vertical and horizontal stretches that more
 * than one segment covers, vertical lines first. `step` charges a unit of work.
 */
export function findSharedSegmentsChecked(edges: readonly Edge[], step: Step): Segment[] {
  step?.();
  const { vertical, horizontal } = groupSegments(edges, step);
  const shared: Segment[] = [];
  for (const [segmentsByCoord, isHorizontal] of [
    [vertical, false],
    [horizontal, true],
  ] as const) {
    for (const segments of segmentsByCoord.values()) {
      step?.();
      if (segments.length === 1) continue;
      sharedOfGroup(segments, isHorizontal, shared, step);
    }
  }
  return shared;
}
