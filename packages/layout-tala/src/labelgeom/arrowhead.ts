// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/labelgeom/arrowhead.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/labelgeom/arrowhead.go (d2 411e9ce52):
// `ArrowheadTopLeft`, with what it calls of d2's d2target/d2target.go: `BaseConnection`'s
// stroke width, `(*Connection).GetArrowheadLabelPosition`, `(Arrowhead).Dimensions` and the
// constants they read. Only labelgeom calls d2target, so the part TALA needs lives here.

import type { Point } from '../geo/point.ts';
import { routeLength } from '../geo/route.ts';
import { getUnitNormalVector } from '../geo/vector.ts';
import { getPointOnRoute, UNLOCKED_TOP } from '../label/edge-positions.ts';
import { PADDING } from '../label/position.ts';

/** d2target's `MIN_ARROWHEAD_STROKE_WIDTH` and `ARROWHEAD_PADDING`. */
const MIN_ARROWHEAD_STROKE_WIDTH = 2;
const ARROWHEAD_PADDING = 2;
/** d2target's `BaseConnection().StrokeWidth`. */
const BASE_STROKE_WIDTH = 2;
/** d2target's `NoArrowhead`. */
const NO_ARROWHEAD = 'none';

/** d2target's base sizes and stroke multipliers of each arrowhead: width, height, ×width, ×height. */
const ARROWHEAD_DIMENSIONS: Readonly<Record<string, readonly [number, number, number, number]>> = {
  arrow: [4, 4, 4, 4],
  triangle: [4, 4, 3, 4],
  'unfilled-triangle': [7, 7, 3, 4],
  line: [0, 0, 5, 8],
  'filled-diamond': [11, 7, 5.5, 3.5],
  diamond: [11, 9, 5.5, 4.5],
  cross: [7, 7, 5, 5],
  'filled-circle': [8, 8, 5, 5],
  circle: [8, 8, 5, 5],
  'filled-box': [6, 6, 5, 5],
  box: [6, 6, 5, 5],
  'cf-one': [9, 9, 4.5, 4.5],
  'cf-many': [9, 9, 4.5, 4.5],
  'cf-one-required': [9, 9, 4.5, 4.5],
  'cf-many-required': [9, 9, 4.5, 4.5],
};

/** d2target's `(Arrowhead).Dimensions`: the height, the size of an arrowhead drawn on its side. */
function arrowheadHeight(arrowhead: string, strokeWidth: number): number {
  const [, baseHeight, , heightMultiplier] = ARROWHEAD_DIMENSIONS[arrowhead] ?? [0, 0, 0, 0];
  const clippedStrokeWidth = Math.max(MIN_ARROWHEAD_STROKE_WIDTH, strokeWidth);
  return baseHeight + clippedStrokeWidth * heightMultiplier;
}

/**
 * Go's `labelgeom.ArrowheadTopLeft`: the renderer's top-left for an arrowhead label. D2 keeps
 * rendered text sizes as integers, so the sizes are truncated, as TALA's output has always
 * had them. `arrowheads` are the edge's source and target arrowheads (Go's two string
 * parameters); `strokeWidth` is the edge's own, when it has one.
 */
export function arrowheadTopLeft(
  route: readonly Point[],
  isTarget: boolean,
  arrowheads: { readonly source: string; readonly target: string },
  labelWidth: number,
  labelHeight: number,
  strokeWidth?: number
): Point {
  const width = Math.trunc(labelWidth);
  const height = Math.trunc(labelHeight);
  // The start and end of the segment with the arrowhead.
  const index = isTarget ? route.length - 2 : 0;
  const start = route[index] as Point;
  const end = route[index + 1] as Point;
  // End to start, for a normal towards the unlocked top position.
  const normal = getUnitNormalVector(end.x, end.y, start.x, start.y);
  // How far back from the very end the label moves to fit.
  const shift =
    Math.abs(normal.x) * (height / 2 + PADDING) + Math.abs(normal.y) * (width / 2 + PADDING);
  const length = routeLength(route);
  let position: number;
  if (isTarget) {
    position = 1;
    if (length > 0) position -= shift / length;
  } else {
    position = 0;
    if (length > 0) position = shift / length;
  }
  const rendered = strokeWidth ?? BASE_STROKE_WIDTH;
  const labelTL = getPointOnRoute(UNLOCKED_TOP, route, rendered, position, width, height)
    .point as Point;
  let arrowSize = 0;
  if (isTarget && arrowheads.target !== NO_ARROWHEAD) {
    arrowSize = arrowheadHeight(arrowheads.target, rendered);
  } else if (arrowheads.source !== NO_ARROWHEAD) {
    arrowSize = arrowheadHeight(arrowheads.source, rendered);
  }
  if (arrowSize > 0) {
    // The label already clears the stroke and padding; move further only for a larger arrow.
    const offset = arrowSize / 2 + ARROWHEAD_PADDING - rendered / 2 - PADDING;
    if (offset > 0) {
      labelTL.x += normal.x * offset;
      labelTL.y += normal.y * offset;
    }
  }
  return labelTL;
}
