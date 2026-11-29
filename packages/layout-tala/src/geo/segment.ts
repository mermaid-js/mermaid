// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/geo/segment.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/geo/segment.go (d2 411e9ce52): the segment record, `NewSegment` and
// `Overlaps` (#1477).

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

/**
 * Go's `(Segment).Overlaps` (#1477): the two segments' spans on the other axis (y when
 * `isHorizontal`) overlap, or come closer than `buffer`.
 */
export function segmentOverlaps(
  s: Segment,
  other: Segment,
  isHorizontal: boolean,
  buffer: number
): boolean {
  if (isHorizontal) {
    if (Math.min(s.start.y, s.end.y) - Math.max(other.start.y, other.end.y) >= buffer) return false;
    if (Math.min(other.start.y, other.end.y) - Math.max(s.start.y, s.end.y) >= buffer) return false;
    return true;
  }
  if (Math.min(s.start.x, s.end.x) - Math.max(other.start.x, other.end.x) >= buffer) return false;
  if (Math.min(other.start.x, other.end.x) - Math.max(s.start.x, s.end.x) >= buffer) return false;
  return true;
}
