// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/geo/segment.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/geo/segment.go (d2 411e9ce52): Go's `Intersectable` interface, as a
// union of the three pieces a shape's perimeter is made of, with `(Segment).Intersections`
// (#1477). Go dispatches on the piece's type; `intersections` does the same.
// cspell:ignore Intersectable intersectable

import { bezierIntersections } from './bezier-intersections.ts';
import { ellipseIntersections } from './ellipse.ts';
import type { Ellipse } from './ellipse.ts';
import { intersectionPoint } from './intersections.ts';
import type { Point } from './point.ts';
import type { Segment } from './segment.ts';

/** Go's `geo.Intersectable`: a `*geo.Segment`, a `*geo.BezierCurve` or a `*geo.Ellipse`. */
export type Intersectable =
  | { readonly kind: 'segment'; readonly segment: Segment }
  | { readonly kind: 'bezier'; readonly points: readonly Point[] }
  | { readonly kind: 'ellipse'; readonly ellipse: Ellipse };

/** Go's `(Segment).Intersections`: `IntersectionPoint` of the two, if they meet. */
export function segmentIntersections(segment: Segment, other: Segment): Point[] {
  const point = intersectionPoint(segment.start, segment.end, other.start, other.end);
  return point === undefined ? [] : [point];
}

/** Go's `Intersections` of the piece, on its dynamic type. */
export function intersections(piece: Intersectable, segment: Segment): Point[] {
  switch (piece.kind) {
    case 'segment':
      return segmentIntersections(piece.segment, segment);
    case 'bezier':
      return bezierIntersections(piece.points, segment);
    case 'ellipse':
      return ellipseIntersections(piece.ellipse, segment);
  }
}
