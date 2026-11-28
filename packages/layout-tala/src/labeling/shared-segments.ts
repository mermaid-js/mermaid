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

type Step = (() => void) | undefined;

/** Each axis-aligned segment of the routes, top to bottom or left to right, by its line. */
function groupSegments(
  edges: readonly Edge[],
  step: Step
): { vertical: Map<number, Segment[]>; horizontal: Map<number, Segment[]> } {
  const vertical = new Map<number, Segment[]>();
  const horizontal = new Map<number, Segment[]>();
  const add = (map: Map<number, Segment[]>, key: number, segment: Segment): void => {
    const list = map.get(key);
    if (list === undefined) map.set(key, [segment]);
    else list.push(segment);
  };
  for (const edge of edges) {
    step?.();
    for (let i = 0; i < edge.points.length - 1; i++) {
      step?.();
      const segment = newSegment(
        copyPoint(edge.points[i] as Point),
        copyPoint(edge.points[i + 1] as Point)
      );
      const { start, end } = segment;
      if (start.x === end.x && start.y === end.y) continue;
      if (start.x === end.x) {
        // Always top to bottom.
        if (end.y < start.y) [end.y, start.y] = [start.y, end.y];
        add(vertical, start.x, segment);
      } else if (start.y === end.y) {
        // Always left to right.
        if (end.x < start.x) [end.x, start.x] = [start.x, end.x];
        add(horizontal, start.y, segment);
      }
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
