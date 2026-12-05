// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/shape/shape.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/shape/shape.go (d2 411e9ce52): `(*shape).Perimeter`, `ellipsePerimeter`,
// `c4PersonPerimeter` (shape_c4_person.go) and `TraceToShapeBorder` (#1477, for routing's
// `TraceEdgesToShapeBorder`).
//
// d2's `TraceToShapeBorder` traces the outline with a `borderTracer` when the shape is one of
// d2's own (`borderOutline`, an unexported interface), and searches `Perimeter()` otherwise.
// TALA passes its `*nodeshape.Shape`, which embeds d2's `Shape` interface: an embedded
// interface promotes only the interface's methods, so TALA's shape has no `traceBorder`, and
// d2 always takes the `Perimeter()` search for it. That search is what is ported; the tracer
// is not (d2's outline_test.go checks that the two agree).
// cspell:ignore Intersectable intersectable

import { newEllipse } from '../geo/ellipse.ts';
import { intersections } from '../geo/intersectable.ts';
import type { Intersectable } from '../geo/intersectable.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { addLength, addVector, truncateFloat32, vectorTo } from '../geo/point-vector.ts';
import { euclideanDistance } from '../geo/route.ts';
import { round } from '../go-math/index.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { isRectangular } from './fit.ts';
import type { FitShape } from './fit.ts';
import {
  c4BodyPath,
  calloutPath,
  cloudPath,
  cylinderOuterPath,
  diamondPath,
  documentPath,
  hexagonPath,
  packagePath,
  pageOuterPath,
  parallelogramPath,
  personPath,
  queueOuterPath,
  stepPath,
  storedDataPath,
} from './outline-paths.ts';
import type { OutlineBox } from './outline-paths.ts';

const HEAD_RADIUS_FACTOR = 0.22;

function boxCenter(box: OutlineBox): Point {
  return newPoint(box.topLeft.x + box.width / 2, box.topLeft.y + box.height / 2);
}

/** Go's `ellipsePerimeter`, of the circle and the oval. */
function ellipsePerimeter(box: OutlineBox): Intersectable[] {
  return [{ kind: 'ellipse', ellipse: newEllipse(boxCenter(box), box.width / 2, box.height / 2) }];
}

/** Go's `c4PersonPerimeter`: the body's outline and the head's circle. */
function c4PersonPerimeter(box: OutlineBox): Intersectable[] {
  const width = box.width;
  const body = c4BodyPath(box).path;
  const headRadius = width * HEAD_RADIUS_FACTOR;
  const headCenter = newPoint(box.topLeft.x + width / 2, box.topLeft.y + headRadius);
  return [...body, { kind: 'ellipse', ellipse: newEllipse(headCenter, headRadius, headRadius) }];
}

/** Each kind's `perimeter`, or its `path`'s `Path`; the rest have no perimeter (Go's nil). */
const PERIMETERS: ReadonlyMap<string, (box: OutlineBox) => Intersectable[]> = new Map<
  string,
  (box: OutlineBox) => Intersectable[]
>([
  ['Callout', (box) => calloutPath(box).path],
  ['Circle', ellipsePerimeter],
  ['Cloud', (box) => cloudPath(box).path],
  ['Cylinder', (box) => cylinderOuterPath(box).path],
  ['Diamond', (box) => diamondPath(box).path],
  ['Document', (box) => documentPath(box).path],
  ['Hexagon', (box) => hexagonPath(box).path],
  ['Oval', ellipsePerimeter],
  ['Package', (box) => packagePath(box).path],
  ['Page', (box) => pageOuterPath(box).path],
  ['Parallelogram', (box) => parallelogramPath(box).path],
  ['Person', (box) => personPath(box).path],
  ['C4Person', c4PersonPerimeter],
  ['Queue', (box) => queueOuterPath(box).path],
  ['Step', (box) => stepPath(box).path],
  ['StoredData', (box) => storedDataPath(box).path],
]);

function placedBox(shape: FitShape): OutlineBox {
  const { topLeft, width, height } = shape.box;
  if (topLeft === undefined) throw new GoPanic('TALA shape outline needs a placed box');
  return { topLeft, width, height };
}

/** Go's `(*shape).Perimeter`: the pieces of the shape's border. */
export function perimeter(shape: FitShape): Intersectable[] {
  return PERIMETERS.get(shape.type)?.(placedBox(shape)) ?? [];
}

/**
 * Go's `shape.TraceToShapeBorder`: `rectBorderPoint`, the end of a route on the shape's box,
 * moved along the line from `prevPoint` to the shape's own border. A rectangular shape (and
 * the empty type) returns `rectBorderPoint` itself; any other returns a new point, rounded to
 * whole units, which is `rectBorderPoint`'s value when the line meets no border. That value
 * is cut to float32 in place first, as Go's `TruncateFloat32` cuts the point it returns.
 */
export function traceToShapeBorder(
  shape: FitShape,
  rectBorderPoint: Point,
  prevPoint: Point
): Point {
  if (shape.type === '' || isRectangular(shape)) return rectBorderPoint;
  const box = placedBox(shape);
  const scaleSize = prevPoint.x === rectBorderPoint.x ? box.height : box.width;
  const vector = addLength(vectorTo(prevPoint, rectBorderPoint), scaleSize);
  let closestD = Infinity;
  let closestPoint = rectBorderPoint;
  const extendedSegment = { start: prevPoint, end: addVector(prevPoint, vector) };
  for (const piece of perimeter(shape)) {
    for (const point of intersections(piece, extendedSegment)) {
      const d = euclideanDistance(rectBorderPoint.x, rectBorderPoint.y, point.x, point.y);
      if (d < closestD) {
        closestD = d;
        closestPoint = point;
      }
    }
  }
  truncateFloat32(closestPoint);
  return newPoint(round(closestPoint.x), round(closestPoint.y));
}
