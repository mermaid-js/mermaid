// Ported from d2 lib/geo/segment.go (d2 411e9ce52): the segment record and `NewSegment`.

import type { Point } from './point.ts';

/** Go's `geo.Segment`: two shared points. */
export interface Segment {
  start: Point;
  end: Point;
}

/** Go's `geo.NewSegment`: keeps the two points, not copies. */
export function newSegment(start: Point, end: Point): Segment {
  return { start, end };
}
