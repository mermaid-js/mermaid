// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/quality/labels.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/quality/labels.go (d2 411e9ce52): the box
// helpers (`labelBox`, the overlap counts and areas, `boxOverlapsLine`, `segmentsIntersect`).
// `scoreExistingLabelPlacements` is in label-scoring.ts and `findSharedSegments` in
// shared-segments.ts (#1479).

import type { Box } from '../geo/box.ts';
import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { edgeLabelTopLeft } from '../layoutgraph/edge-labels.ts';
import type { Label } from '../layoutgraph/label.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { WorkGuard } from '../limits/work.ts';
import { sortOrdered } from '../xsort/index.ts';
import { orientation } from './crossings.ts';
import { NilDereferenceError } from './errors.ts';
import type { PositionedArrowheadLabel } from '../labeling/arrowhead.ts';

/**
 * Go's `geo.Box` as the quality code holds it: its `TopLeft` is a pointer and may be nil. A
 * placed node, an icon and an arrowhead label always have one; an edge label's box has none
 * when the label's position is not an edge position (`labelBox`).
 */
export interface QualityBox extends Box {
  topLeft: Point | undefined;
}

/** The corner of `box`. Go dereferences the pointer, and panics on a nil one; the port throws. */
export function corner(box: QualityBox): Point {
  if (box.topLeft === undefined) {
    throw new NilDereferenceError('TALA quality read a box with a nil corner');
  }
  return box.topLeft;
}

/**
 * Go's `labelBox`: the edge label's box. Its corner is nil, as in Go, when the label's
 * position is not an edge position; only a later read of the corner fails.
 */
export function labelBox(edge: Edge): QualityBox {
  const label = edge.label as Label;
  return {
    topLeft: edgeLabelTopLeft(edge, label.position, label.width, label.height),
    width: label.width,
    height: label.height,
  };
}

/** Go's `boxesOverlapWithPadding`. */
export function boxesOverlapWithPadding(
  first: QualityBox,
  second: QualityBox,
  padding: number
): boolean {
  const a = corner(first);
  const b = corner(second);
  const firstRight = a.x + first.width;
  const secondRight = b.x + second.width;
  if (a.x >= secondRight + padding || b.x >= firstRight + padding) return false;
  const firstBottom = a.y + first.height;
  const secondBottom = b.y + second.height;
  return a.y < secondBottom + padding && b.y < firstBottom + padding;
}

/** Go's `boxCovers`: `inner` lies inside `outer`, borders included. */
export function boxCovers(outer: QualityBox, inner: QualityBox): boolean {
  const i = corner(inner);
  const o = corner(outer);
  return (
    i.x >= o.x &&
    i.y >= o.y &&
    i.x + inner.width <= o.x + outer.width &&
    i.y + inner.height <= o.y + outer.height
  );
}

/** Go's `nodeOverlapCount`: the nodes whose box is within `padding` of `box`. */
export function nodeOverlapCount(
  box: QualityBox,
  nodes: readonly Node[],
  padding: number,
  guard: WorkGuard
): number {
  let count = 0;
  for (const node of nodes) {
    guard.step();
    if (boxesOverlapWithPadding(box, node, padding)) count++;
  }
  return count;
}

/** Go's `partialNodeOverlapCount`: as `nodeOverlapCount`, without the nodes that cover `box`. */
export function partialNodeOverlapCount(
  box: QualityBox,
  nodes: readonly Node[],
  padding: number,
  guard: WorkGuard
): number {
  let count = 0;
  for (const node of nodes) {
    guard.step();
    if (boxesOverlapWithPadding(box, node, padding) && !boxCovers(node, box)) count++;
  }
  return count;
}

/** Go's `boxOverlapCount`. */
export function boxOverlapCount(
  box: QualityBox,
  others: readonly QualityBox[],
  padding: number,
  guard: WorkGuard
): number {
  let count = 0;
  for (const other of others) {
    guard.step();
    if (boxesOverlapWithPadding(box, other, padding)) count++;
  }
  return count;
}

/**
 * Go's `nodeOverlapArea`: the area of `box` that nodes within `padding` take. A node that is
 * not a container also costs the whole box. With `partial`, a node that covers the box is left
 * out.
 */
export function nodeOverlapArea(
  box: QualityBox,
  nodes: readonly Node[],
  padding: number,
  partial: boolean,
  guard: WorkGuard
): number {
  let area = 0;
  for (const node of nodes) {
    guard.step();
    if (!boxesOverlapWithPadding(box, node, padding) || (partial && boxCovers(node, box))) {
      continue;
    }
    if (padding === 0 || boxesOverlapWithPadding(box, node, 0)) area += boxOverlapArea(box, node);
    if (!node.isContainer) area += box.width * box.height;
  }
  return area;
}

/** Go's `edgeOverlapCount`: the route segments within `padding` of `box`. */
export function edgeOverlapCount(
  box: QualityBox,
  edges: readonly Edge[],
  padding: number,
  guard: WorkGuard
): number {
  let count = 0;
  for (const edge of edges) {
    for (let i = 1; i < edge.points.length; i++) {
      guard.step();
      if (boxOverlapsLine(box, edge.points[i - 1] as Point, edge.points[i] as Point, padding)) {
        count++;
      }
    }
  }
  return count;
}

/** Go's `boxOverlapArea`: the area between the middle two of the four borders on each axis. */
export function boxOverlapArea(first: QualityBox, second: QualityBox): number {
  const a = corner(first);
  const b = corner(second);
  const xs = [a.x, a.x + first.width, b.x, b.x + second.width];
  const ys = [a.y, a.y + first.height, b.y, b.y + second.height];
  sortOrdered(xs);
  sortOrdered(ys);
  return ((xs[2] as number) - (xs[1] as number)) * ((ys[2] as number) - (ys[1] as number));
}

/** Go's `boxOverlapsLine`: the segment touches `box` grown by `padding`. */
export function boxOverlapsLine(
  box: QualityBox,
  first: Point,
  second: Point,
  padding: number
): boolean {
  const tl = corner(box);
  const contains = (point: Point): boolean =>
    tl.x - padding <= point.x &&
    tl.x + box.width + padding >= point.x &&
    tl.y - padding <= point.y &&
    tl.y + box.height + padding >= point.y;
  if (contains(first) || contains(second)) return true;
  const left = tl.x - padding;
  const right = tl.x + box.width + padding;
  const top = tl.y - padding;
  const bottom = tl.y + box.height + padding;
  const topLeft = { x: left, y: top };
  const topRight = { x: right, y: top };
  const bottomRight = { x: right, y: bottom };
  const bottomLeft = { x: left, y: bottom };
  return (
    segmentsIntersect(topLeft, topRight, first, second) ||
    segmentsIntersect(topRight, bottomRight, first, second) ||
    segmentsIntersect(bottomRight, bottomLeft, first, second) ||
    segmentsIntersect(bottomLeft, topLeft, first, second)
  );
}

const straddlesLine = (first: number, second: number): boolean =>
  first === 0 || second === 0 || first < 0 !== second < 0;

function closedIntervalsOverlap(
  firstStart: number,
  firstEnd: number,
  secondStart: number,
  secondEnd: number
): boolean {
  return (
    Math.min(firstStart, firstEnd) <= Math.max(secondStart, secondEnd) &&
    Math.min(secondStart, secondEnd) <= Math.max(firstStart, firstEnd)
  );
}

/** Go's `segmentsIntersect`: the closed segments share a point. */
export function segmentsIntersect(
  firstStart: Point,
  firstEnd: Point,
  secondStart: Point,
  secondEnd: Point
): boolean {
  const secondStartSide = orientation(firstStart, firstEnd, secondStart);
  const secondEndSide = orientation(firstStart, firstEnd, secondEnd);
  const firstStartSide = orientation(secondStart, secondEnd, firstStart);
  const firstEndSide = orientation(secondStart, secondEnd, firstEnd);
  if (secondStartSide === 0 && secondEndSide === 0 && firstStartSide === 0 && firstEndSide === 0) {
    return (
      closedIntervalsOverlap(firstStart.x, firstEnd.x, secondStart.x, secondEnd.x) &&
      closedIntervalsOverlap(firstStart.y, firstEnd.y, secondStart.y, secondEnd.y)
    );
  }
  return (
    straddlesLine(secondStartSide, secondEndSide) && straddlesLine(firstStartSide, firstEndSide)
  );
}

/**
 * The box of an arrowhead label as `PositionArrowheadLabel` returns it. Go reads the box of the
 * returned value unchecked; the caller checked that the edge has the label.
 */
export function arrowheadBox(label: PositionedArrowheadLabel | undefined): QualityBox {
  const placed = label as PositionedArrowheadLabel;
  return { topLeft: placed.topLeft, width: placed.width, height: placed.height };
}
