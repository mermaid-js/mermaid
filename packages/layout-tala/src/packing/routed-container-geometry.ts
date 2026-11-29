// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/routed_container.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/routed_container.go (d2 411e9ce52):
// the geometry of a routed container's shrink. `routedContainerSide`,
// `routedContainerDefaultEdgeBorderRadius`, `routedContainerMaxBorderRadiusTextBytes`,
// `routedContainerRoutesStayInsideShrink`, `routedContainerRoundedCornersStayInsideShrink`,
// `routedContainerControlHullIsPreserved`, `routedContainerSegmentStaysInsideShrink`,
// `routedContainerSegmentBoxInterval`, `routedContainerEndpointKeepsSides`,
// `routedContainerPointSides`, `routedContainerPointIsFinite`, `routedContainerBoxCovers`,
// `routedContainerBoxIsFinite` and `routedContainerCoordinateIsFinite`.

import type { Box } from '../geo/box.ts';
import type { Point } from '../geo/point.ts';
import { hypot } from '../go-math/index.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { WorkGuard } from '../limits/work.ts';
import { parseGoFloat } from './parse-float.ts';
import { utf8Length } from '../layoutgraph/edge-arrows.ts';

/** Go's `routedContainerSide` bits. */
const TOP = 1;
const LEFT = 2;
const BOTTOM = 4;
const RIGHT = 8;

/**
 * Go's `routedContainerDefaultEdgeBorderRadius`: D2 draws an edge with this corner radius when
 * no style sets one. TALA keeps no style provenance, so the proof counts the renderer's
 * default instead of taking an unset radius for a straight path.
 */
export const ROUTED_CONTAINER_DEFAULT_EDGE_BORDER_RADIUS = 10;
/** Go's `routedContainerMaxBorderRadiusTextBytes`. */
export const ROUTED_CONTAINER_MAX_BORDER_RADIUS_TEXT_BYTES = 64;

/** A placed box: its sides. */
interface Sides {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function sides(box: Box): Sides {
  const topLeft = box.topLeft as Point;
  return {
    left: topLeft.x,
    top: topLeft.y,
    right: topLeft.x + box.width,
    bottom: topLeft.y + box.height,
  };
}

/** Go's `routedContainerCoordinateIsFinite`. */
function isFinite(value: number): boolean {
  return Number.isFinite(value);
}

/** Go's `routedContainerPointIsFinite`. */
function pointIsFinite(point: Point | undefined): point is Point {
  return point !== undefined && isFinite(point.x) && isFinite(point.y);
}

/** Go's `routedContainerBoxIsFinite`: placed, with a positive finite size and finite sides. */
export function routedContainerBoxIsFinite(box: Box | undefined): boolean {
  const topLeft = box?.topLeft;
  if (box === undefined || topLeft === undefined) return false;
  return (
    box.width > 0 &&
    box.height > 0 &&
    isFinite(topLeft.x) &&
    isFinite(topLeft.y) &&
    isFinite(box.width) &&
    isFinite(box.height) &&
    isFinite(topLeft.x + box.width) &&
    isFinite(topLeft.y + box.height)
  );
}

/** Go's `routedContainerBoxCovers`. */
export function routedContainerBoxCovers(outer: Box, inner: Box): boolean {
  const o = sides(outer);
  const i = sides(inner);
  return i.left >= o.left && i.top >= o.top && i.right <= o.right && i.bottom <= o.bottom;
}

/** Go's `(*geo.Box).Contains`: the closed box holds the point. */
function boxContains(box: Box, p: Point): boolean {
  const s = sides(box);
  return !(p.x < s.left || s.right < p.x || p.y < s.top || s.bottom < p.y);
}

/** Go's `routedContainerPointSides`: the sides of the box the point lies on. */
function pointSides(box: Box, point: Point): number {
  if (!routedContainerBoxIsFinite(box) || !pointIsFinite(point)) return 0;
  const { left, top, right, bottom } = sides(box);
  let result = 0;
  if (point.y === top && point.x >= left && point.x <= right) result |= TOP;
  if (point.x === left && point.y >= top && point.y <= bottom) result |= LEFT;
  if (point.y === bottom && point.x >= left && point.x <= right) result |= BOTTOM;
  if (point.x === right && point.y >= top && point.y <= bottom) result |= RIGHT;
  return result;
}

/**
 * Go's `routedContainerEndpointKeepsSides`: the point is on a side of `original`, and every
 * side it is on stays whole in `proposed`, its two neighbouring sides' lines included.
 */
export function routedContainerEndpointKeepsSides(
  original: Box,
  proposed: Box,
  point: Point
): boolean {
  const on = pointSides(original, point);
  if (on === 0) return false;
  const o = sides(original);
  const p = sides(proposed);
  const keeps = (side: keyof Sides, a: keyof Sides, b: keyof Sides): boolean =>
    p[side] === o[side] && p[a] === o[a] && p[b] === o[b];
  if ((on & TOP) !== 0 && !keeps('top', 'left', 'right')) return false;
  if ((on & LEFT) !== 0 && !keeps('left', 'top', 'bottom')) return false;
  if ((on & BOTTOM) !== 0 && !keeps('bottom', 'left', 'right')) return false;
  return (on & RIGHT) === 0 || keeps('right', 'top', 'bottom');
}

/** Go's `routedContainerControlHullIsPreserved`. */
function controlHullIsPreserved(original: Box, proposed: Box, points: readonly Point[]): boolean {
  let allInsideProposed = true;
  let allLeft = true;
  let allTop = true;
  let allRight = true;
  let allBottom = true;
  const o = sides(original);
  for (const point of points) {
    if (!pointIsFinite(point)) return false;
    allInsideProposed = allInsideProposed && boxContains(proposed, point);
    allLeft = allLeft && point.x < o.left;
    allTop = allTop && point.y < o.top;
    allRight = allRight && point.x > o.right;
    allBottom = allBottom && point.y > o.bottom;
  }
  return allInsideProposed || allLeft || allTop || allRight || allBottom;
}

/** The edge's corner radius, or `undefined` when its style's text is not a usable radius. */
function cornerRadius(edge: Edge): number | undefined {
  let radius = ROUTED_CONTAINER_DEFAULT_EDGE_BORDER_RADIUS;
  const text = edge.style.borderRadius;
  if (text !== undefined) {
    if (utf8Length(text) > ROUTED_CONTAINER_MAX_BORDER_RADIUS_TEXT_BYTES) {
      return undefined;
    }
    const parsed = parseGoFloat(text);
    if (parsed === undefined) return undefined;
    radius = parsed;
  }
  if (!isFinite(radius) || radius < 0) return undefined;
  return radius;
}

/** One corner of Go's `routedContainerRoundedCornersStayInsideShrink`. */
function cornerIsPreserved(
  original: Box,
  proposed: Box,
  [previous, corner, next]: readonly [Point, Point, Point],
  radius: number
): boolean {
  const incomingX = corner.x - previous.x;
  const incomingY = corner.y - previous.y;
  const outgoingX = next.x - corner.x;
  const outgoingY = next.y - corner.y;
  const incomingLength = hypot(incomingX, incomingY);
  const outgoingLength = hypot(outgoingX, outgoingY);
  if (
    !isFinite(incomingLength) ||
    incomingLength <= 0 ||
    !isFinite(outgoingLength) ||
    outgoingLength <= 0
  ) {
    return false;
  }
  if (radius === 0) return true;
  // Short corners take another radius and may join controls across vertices; the proof only
  // admits the normal case.
  if (incomingLength < radius || outgoingLength / 2 < radius) return false;
  const entry = {
    x: corner.x - (incomingX / incomingLength) * radius,
    y: corner.y - (incomingY / incomingLength) * radius,
  };
  const exit = {
    x: corner.x + (outgoingX / outgoingLength) * radius,
    y: corner.y + (outgoingY / outgoingLength) * radius,
  };
  return (
    pointIsFinite(entry) &&
    pointIsFinite(exit) &&
    controlHullIsPreserved(original, proposed, [entry, corner, exit])
  );
}

/**
 * Go's `routedContainerRoundedCornersStayInsideShrink`: the renderer rounds a route's corners
 * with a cubic Bezier inside the entry, corner and exit hull. A hull inside the proposed box
 * is kept; a hull wholly beyond one side of the original box never touched the container.
 * Every other hull, and the renderer's joined curve of short segments, fails closed.
 */
function roundedCornersStayInsideShrink(
  edge: Edge,
  original: Box,
  proposed: Box,
  guard: WorkGuard
): boolean {
  const radius = cornerRadius(edge);
  if (radius === undefined) return false;
  for (let index = 1; index < edge.points.length - 1; index++) {
    guard.step();
    const corner: [Point, Point, Point] = [
      edge.points[index - 1] as Point,
      edge.points[index] as Point,
      edge.points[index + 1] as Point,
    ];
    if (!cornerIsPreserved(original, proposed, corner, radius)) return false;
  }
  return true;
}

/** Go's `routedContainerSegmentBoxInterval`: the Liang-Barsky interval of a segment in a box. */
interface Interval {
  enter: number;
  exit: number;
  intersects: boolean;
  valid: boolean;
}

const MISS: Interval = { enter: 0, exit: 0, intersects: false, valid: true };
const INVALID: Interval = { enter: 0, exit: 0, intersects: false, valid: false };

/** One Liang-Barsky clip of the interval by `p * t <= q`: the interval, or what ends it. */
function clip(
  interval: { enter: number; exit: number },
  p: number,
  q: number
): 'miss' | 'invalid' | undefined {
  if (p === 0) return q < 0 ? 'miss' : undefined;
  const ratio = q / p;
  if (!isFinite(ratio)) return 'invalid';
  if (p < 0) {
    if (ratio > interval.exit) return 'miss';
    if (ratio > interval.enter) interval.enter = ratio;
    return undefined;
  }
  if (ratio < interval.enter) return 'miss';
  if (ratio < interval.exit) interval.exit = ratio;
  return undefined;
}

/** Go's `routedContainerSegmentBoxInterval`. */
function segmentBoxInterval(box: Box, start: Point, end: Point, guard: WorkGuard): Interval {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (!isFinite(dx) || !isFinite(dy)) return INVALID;
  const { left, top, right, bottom } = sides(box);
  const constraints: readonly (readonly [number, number])[] = [
    [-dx, start.x - left],
    [dx, right - start.x],
    [-dy, start.y - top],
    [dy, bottom - start.y],
  ];
  const interval = { enter: 0, exit: 1 };
  for (const [p, q] of constraints) {
    guard.step();
    const ended = clip(interval, p, q);
    if (ended === 'miss') return MISS;
    if (ended === 'invalid') return INVALID;
  }
  return { ...interval, intersects: true, valid: true };
}

/**
 * Go's `routedContainerSegmentStaysInsideShrink`: the part of a straight segment inside the
 * closed original box (Liang-Barsky) lies in the closed proposed box. A segment that misses
 * the original box is unaffected.
 */
export function routedContainerSegmentStaysInsideShrink(
  original: Box,
  proposed: Box,
  start: Point,
  end: Point,
  guard: WorkGuard
): boolean {
  if (
    !routedContainerBoxIsFinite(original) ||
    !routedContainerBoxIsFinite(proposed) ||
    !pointIsFinite(start) ||
    !pointIsFinite(end)
  ) {
    return false;
  }
  if (start.x === end.x && start.y === end.y) return false;
  const inOriginal = segmentBoxInterval(original, start, end, guard);
  if (!inOriginal.valid) return false;
  if (!inOriginal.intersects) return true;
  const inProposed = segmentBoxInterval(proposed, start, end, guard);
  if (!inProposed.valid) return false;
  return (
    inProposed.intersects &&
    inProposed.enter <= inOriginal.enter &&
    inProposed.exit >= inOriginal.exit
  );
}

/**
 * Go's `routedContainerRoutesStayInsideShrink`: the shrink drops no part of an affected route
 * that was inside the original outer box. Each straight segment's part in the original box
 * is a segment whose ends must lie in the proposed box; convexity then holds the rest. This
 * is an outer-box invariant of the engine: TALA does not carry D2's node corner radius, so it
 * claims nothing about a rounded outline. Ends at the root keep their whole side separately.
 */
export function routedContainerRoutesStayInsideShrink(
  edges: readonly Edge[],
  original: Box,
  proposed: Box,
  guard: WorkGuard
): boolean {
  for (const edge of edges) {
    guard.step();
    if (!routeStaysInsideShrink(edge, original, proposed, guard)) return false;
  }
  return true;
}

/** One edge of `routedContainerRoutesStayInsideShrink`. */
function routeStaysInsideShrink(
  edge: Edge,
  original: Box,
  proposed: Box,
  guard: WorkGuard
): boolean {
  if (edge.points.length < 2 || edge.isCurve) return false;
  for (const point of edge.points) {
    guard.step();
    if (!pointIsFinite(point)) return false;
  }
  if (!roundedCornersStayInsideShrink(edge, original, proposed, guard)) return false;
  for (let index = 0; index < edge.points.length - 1; index++) {
    guard.step();
    const start = edge.points[index] as Point;
    const end = edge.points[index + 1] as Point;
    if (!routedContainerSegmentStaysInsideShrink(original, proposed, start, end, guard)) {
      return false;
    }
  }
  return true;
}
