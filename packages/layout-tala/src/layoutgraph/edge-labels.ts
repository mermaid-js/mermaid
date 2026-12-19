// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph (d2 411e9ce52): an edge's label
// geometry. From edge.go: `edgeStrokeWidth`, `LabelTopLeft`, `ArrowheadLabelTopLeft`,
// `isClusterEdge` and `boundingBoxValues`; `IsClusterEdge` is labeling_access.go's name.

import type { Point } from '../geo/point.ts';
import { round } from '../go-math/index.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { getPointOnRoute } from '../label/edge-positions.ts';
import { UNSET } from '../label/position.ts';
import type { Position } from '../label/position.ts';
import { arrowheadTopLeft } from '../labelgeom/arrowhead.ts';
import type { Edge } from './edge.ts';
import type { Label } from './label.ts';

/** Go's `edgeStrokeWidth`: the stroke TALA places edge labels for. */
export const EDGE_STROKE_WIDTH = 3.0;

/**
 * Go's `(*Edge).LabelTopLeft`: the top-left of a label of this size at `position` on the
 * edge's route, at the edge's label percentage for an unlocked position. `undefined` for a
 * position that is not an edge position, where Go returns nil.
 */
export function edgeLabelTopLeft(
  edge: Edge,
  position: Position,
  width: number,
  height: number
): Point | undefined {
  return getPointOnRoute(
    position,
    edge.points,
    EDGE_STROKE_WIDTH,
    edge.labelPercentage,
    width,
    height
  ).point;
}

/** Go's `strconv.Atoi`, for a stroke width written in the style: an integer or nothing. */
function atoi(value: string | undefined): number | undefined {
  if (value === undefined || !/^[+-]?\d+$/.test(value)) return undefined;
  const n = Number(value);
  // Go's int is 64 bits; a width beyond 2^53 is not a width any diagram has.
  return Number.isSafeInteger(n) ? n : undefined;
}

/**
 * Go's `(*Edge).ArrowheadLabelTopLeft`: the arrowhead label's top-left on `route`, TALA's
 * normalized route. D2 places the text on the authored side of the line, so an edge turned
 * round for layout is measured along the authored direction. `route` is not changed.
 */
export function arrowheadLabelTopLeft(
  edge: Edge,
  route: readonly Point[],
  isTarget: boolean,
  value: Label
): Point {
  let source = edge.sourceArrowhead;
  let target = edge.targetArrowhead;
  let onTarget = isTarget;
  let points = route;
  if (edge.reversedForLayout) {
    onTarget = !isTarget;
    [source, target] = [target, source];
    points = [...route].reverse();
  }
  return arrowheadTopLeft(
    points,
    onTarget,
    { source, target },
    value.width,
    value.height,
    atoi(edge.style.strokeWidth)
  );
}

/** Go's `(*Edge).isClusterEdge` (exported as `IsClusterEdge`): an end is in a cluster. */
export function isClusterEdge(edge: Edge | undefined): boolean {
  return edge !== undefined && (edge.from.cluster !== undefined || edge.to.cluster !== undefined);
}

function grow(
  bounds: { tl: Point; br: Point },
  topLeft: Point,
  width: number,
  height: number
): void {
  bounds.tl.x = Math.min(bounds.tl.x, topLeft.x);
  bounds.tl.y = Math.min(bounds.tl.y, topLeft.y);
  bounds.br.x = Math.max(bounds.br.x, topLeft.x + width);
  bounds.br.y = Math.max(bounds.br.y, topLeft.y + height);
}

/**
 * Go's `(*Edge).boundingBoxValues`: the box around the route, its label and its arrowhead
 * labels, rounded. An edge without points gives Go's inverted infinite box.
 */
export function edgeBoundingBoxValues(edge: Edge): { tl: Point; br: Point } {
  const bounds = { tl: { x: Infinity, y: Infinity }, br: { x: -Infinity, y: -Infinity } };
  for (const p of edge.points) {
    bounds.tl.x = Math.min(bounds.tl.x, p.x);
    bounds.tl.y = Math.min(bounds.tl.y, p.y);
    bounds.br.x = Math.max(bounds.br.x, p.x);
    bounds.br.y = Math.max(bounds.br.y, p.y);
  }
  const label = edge.label;
  if (label !== undefined && edge.points.length !== 0 && label.position !== UNSET) {
    const topLeft = edgeLabelTopLeft(edge, label.position, label.width, label.height);
    // Go dereferences the nil point of a position that is not an edge position, and panics.
    if (topLeft === undefined) {
      throw new GoPanic(`TALA edge ${String(edge.id)} has a label position that is not on an edge`);
    }
    grow(bounds, topLeft, label.width, label.height);
  }
  if (edge.points.length > 0) {
    for (const [value, isTarget] of [
      [edge.sourceArrowheadLabel, false],
      [edge.targetArrowheadLabel, true],
    ] as const) {
      if (value === undefined) continue;
      grow(
        bounds,
        arrowheadLabelTopLeft(edge, edge.points, isTarget, value),
        value.width,
        value.height
      );
    }
  }
  return {
    tl: { x: round(bounds.tl.x), y: round(bounds.tl.y) },
    br: { x: round(bounds.br.x), y: round(bounds.br.y) },
  };
}
