// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph (d2 411e9ce52): `EdgeSegment` of
// edge.go, `NewEdgeSegment` of packing_access.go and `(*EdgeSegment).Owner` of
// routing_access.go (#1477, for route balancing and channel nudging).

import type { Point } from '../geo/point.ts';
import type { Segment } from '../geo/segment.ts';
import type { Edge } from './edge.ts';

/**
 * Go's `EdgeSegment`: a `geo.Segment` (embedded, so the record is a segment itself) and the
 * edge it belongs to. Its points are the route's own point objects.
 */
export interface EdgeSegment extends Segment {
  readonly edge: Edge;
}

/** Go's `NewEdgeSegment`: keeps the two points, not copies. */
export function newEdgeSegment(start: Point, end: Point, edge: Edge): EdgeSegment {
  return { start, end, edge };
}

/** Go's `(*EdgeSegment).Owner`. */
export function edgeSegmentOwner(segment: EdgeSegment): Edge {
  return segment.edge;
}
