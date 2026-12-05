// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/hierarchy_fan_clearance.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/hierarchy_fan_clearance.go
// (d2 411e9ce52): what the refinements of a selected layout share (`fanMarkerPitch`,
// `fanCornerRadius`, `hierarchyMarkerBox`, `markerClearanceBox`, `fanObstacles` with
// `hierarchyRouteObstacles` and its `clear` method, `automaticFanFace`, `freeFanEdge`,
// `fanEndpoint`, `fanFace`, `fanFaceSpan` and `fanCornerBounds`). The fan-port stage itself is in
// hierarchy-fan-clearance.ts. Go's `fanObstacles` is a value whose methods take a copy; here it
// is a plain record, and a caller that narrows its graph makes a new one.

import type { Box } from '../geo/box.ts';
import { boxesOverlap } from '../geo/box.ts';
import { Orientation } from '../geo/orientation.ts';
import { isVertical } from '../geo/orientation-methods.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { hasTableColumn } from '../layoutgraph/edge-arrows.ts';
import { NO_ARROWHEAD, TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import type { Arrowhead } from '../layoutgraph/edge-style.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { isContainerNode, isDescendantOf } from '../layoutgraph/node-geometry.ts';
import { arrowheadTo } from '../layoutgraph/node-placement-access.ts';
import { shapeType } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { SHAPE_TYPES } from '../nodeshape/shape-types.ts';
import { segmentIntersectsBox } from './geometry.ts';
import { channelInventoryIsClosed } from './nudge-channels.ts';
import { captureRouteMutations } from './route-stage-guard.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';
import { shortcutLabelBoxes } from './shortcut-routes-clearance.ts';
import { shortcutOrthogonal } from './shortcut-routes-geometry.ts';

/**
 * Go's `fanMarkerPitch`. A default 2px-stroke D2 triangle is 10 by 12px; a 16px square on the
 * approach side allows for its border and clearance from neighbours.
 */
export const FAN_MARKER_PITCH = 16.0;

/** Go's `fanCornerRadius`: D2's default connection border radius. */
export const FAN_CORNER_RADIUS = 10.0;

/** A marker's box, or none for an end without one, and whether the model supports the end. */
export type MarkerClearance = [box: Box | undefined, supported: boolean];

/** Go's `points[i]`, which panics past the route's end. */
export function routePoint(points: readonly Point[], i: number): Point {
  const p = points[i];
  if (p === undefined) throw new GoPanic(`TALA route point ${i} is out of range`);
  return p;
}

/** Go's `hierarchyMarkerBox`: the marker at `n`'s end of `e`. */
export function hierarchyMarkerBox(e: Edge, n: Node, tip: Point, next: Point): MarkerClearance {
  return markerClearanceBox(e, arrowheadTo(e, n), tip, next);
}

/**
 * Go's `markerClearanceBox`: a 16px square on the approach side of a default triangle. Another
 * stroke width, another arrowhead or a diagonal approach is not modelled.
 */
export function markerClearanceBox(
  e: Edge,
  arrow: Arrowhead,
  tip: Point,
  next: Point
): MarkerClearance {
  if (e.style.strokeWidth !== undefined && e.style.strokeWidth !== '2') return [undefined, false];
  if (arrow === '' || arrow === NO_ARROWHEAD) return [undefined, true];
  if (arrow !== TRIANGLE_ARROWHEAD) return [undefined, false];
  const dx = next.x - tip.x;
  const dy = next.y - tip.y;
  let x = tip.x;
  let y = tip.y;
  if (dx === 0 && dy !== 0) {
    x -= FAN_MARKER_PITCH / 2;
    if (dy < 0) y -= FAN_MARKER_PITCH;
  } else if (dy === 0 && dx !== 0) {
    y -= FAN_MARKER_PITCH / 2;
    if (dx < 0) x -= FAN_MARKER_PITCH;
  } else {
    return [undefined, false];
  }
  return [{ topLeft: newPoint(x, y), width: FAN_MARKER_PITCH, height: FAN_MARKER_PITCH }, true];
}

/**
 * The painted shaft of segment a→b: the supported 2px stroke occupies 1px on either side of
 * its axis. Go writes this box inline in `clearHierarchyCorridor`, `edgeLabelInk` and
 * `laneLabelsClear`.
 */
export function shaftBox(a: Point, b: Point): Box {
  return {
    topLeft: newPoint(Math.min(a.x, b.x) - 1, Math.min(a.y, b.y) - 1),
    width: Math.abs(b.x - a.x) + 2,
    height: Math.abs(b.y - a.y) + 2,
  };
}

/** Go's `fanObstacles`: the graph whose ink a change must clear, its label boxes and the guard. */
export interface FanObstacles {
  readonly g: Graph;
  readonly labels: readonly Box[];
  readonly guard: RouteWorkGuard;
}

/** Go's `&layoutgraph.Graph{Nodes: nodes, Edges: edges}`: a bare graph of obstacles. */
export function obstacleGraph(nodes: Node[], edges: Edge[]): Graph {
  const g = newGraph();
  g.nodes = nodes;
  g.edges = edges;
  return g;
}

function modelledRoute(e: Edge): boolean {
  if (
    isLoop(e) ||
    e.isCurve ||
    !shortcutOrthogonal(e.points) ||
    (e.style.borderRadius !== undefined && e.style.borderRadius !== '10')
  ) {
    return false;
  }
  for (const n of [e.from, e.to]) {
    const [p, q] = fanEndpoint(e, n);
    if (!hierarchyMarkerBox(e, n, p, q)[1]) return false;
  }
  return true;
}

/**
 * Go's `hierarchyRouteObstacles`. The clearance checks model rectilinear shafts, ordinary
 * triangle markers and positioned labels. Ink of another shape, or an owner outside the
 * graph, vetoes the trial: then there are no obstacles.
 */
export function hierarchyRouteObstacles(g: Graph, guard: RouteWorkGuard): FanObstacles | undefined {
  for (const e of g.edges) {
    guard.step();
    if (!modelledRoute(e)) return undefined;
  }
  const snapshot = captureRouteMutations(g, [], guard);
  if (!channelInventoryIsClosed(g, snapshot, guard)) return undefined;
  const labels = shortcutLabelBoxes(g, guard, true);
  return { g, labels, guard };
}

/** Go's `automaticFanFace`: a hierarchy leaf of a plain rectangular shape. */
export function automaticFanFace(n: Node): boolean {
  const type = shapeType(n);
  return (
    n.hierarchy !== undefined &&
    !isContainerNode(n) &&
    !n.isInvisible &&
    !n.is3D &&
    !n.isMultiple &&
    (type === '' || type === SHAPE_TYPES.Square || type === SHAPE_TYPES.RealSquare)
  );
}

/** Go's `freeFanEdge`: a visible edge without labels or columns inside one hierarchy. */
export function freeFanEdge(e: Edge): boolean {
  return (
    !e.isInvisible &&
    !isLoop(e) &&
    !hasTableColumn(e) &&
    e.label === undefined &&
    e.sourceArrowheadLabel === undefined &&
    e.targetArrowheadLabel === undefined &&
    e.from.hierarchy !== undefined &&
    e.from.hierarchy === e.to.hierarchy
  );
}

/** Go's `fanEndpoint`: the route's point at `n` and the one after it. */
export function fanEndpoint(e: Edge, n: Node): [tip: Point, next: Point] {
  const ps = e.points;
  if (e.from === n) return [routePoint(ps, 0), routePoint(ps, 1)];
  const i = ps.length - 1;
  return [routePoint(ps, i), routePoint(ps, i - 1)];
}

/** Go's `fanFace`: the side of `n` that p→q leaves perpendicularly, or `NONE`. */
export function fanFace(n: Node, p: Point, q: Point): Orientation {
  const topLeft = n.topLeft as Point;
  if (p.x === q.x && p.y === topLeft.y && q.y < p.y) return Orientation.Top;
  if (p.x === q.x && p.y === topLeft.y + n.height && q.y > p.y) return Orientation.Bottom;
  if (p.y === q.y && p.x === topLeft.x && q.x < p.x) return Orientation.Left;
  if (p.y === q.y && p.x === topLeft.x + n.width && q.x > p.x) return Orientation.Right;
  return Orientation.NONE;
}

/** Go's `fanFaceSpan`: the extent of `face` along it. */
export function fanFaceSpan(n: Node, face: Orientation): [lo: number, hi: number] {
  const topLeft = n.topLeft as Point;
  if (isVertical(face)) return [topLeft.x, topLeft.x + n.width];
  return [topLeft.y, topLeft.y + n.height];
}

/** Containing walls stay untouched when the entire changed strip is inside. */
function strictlyInsideContainer(strip: Box, n: Node, a: Node, b: Node | undefined): boolean {
  const s = strip.topLeft as Point;
  const t = n.topLeft as Point;
  return (
    isContainerNode(n) &&
    isDescendantOf(a, n) &&
    (b === undefined || isDescendantOf(b, n)) &&
    s.x > t.x &&
    s.y > t.y &&
    s.x + strip.width < t.x + n.width &&
    s.y + strip.height < t.y + n.height
  );
}

function routeEntersStrip(e: Edge, strip: Box): boolean {
  for (let i = 1; i < e.points.length; i++) {
    if (segmentIntersectsBox(e.points[i - 1], e.points[i], strip)) return true;
    const corner = fanCornerBounds(e.points, i);
    if (corner !== undefined && boxesOverlap(corner, strip)) return true;
  }
  for (const n of [e.from, e.to]) {
    const [p, q] = fanEndpoint(e, n);
    const [box] = hierarchyMarkerBox(e, n, p, q);
    if (box !== undefined && boxesOverlap(box, strip)) return true;
  }
  return false;
}

/**
 * Go's `(fanObstacles).clear`: no node other than `a` and `b`, no label, and no route outside
 * `ignore` (its shafts, rounded corners and markers) touches `strip`.
 */
export function fanObstaclesClear(
  env: FanObstacles,
  strip: Box,
  a: Node,
  b: Node | undefined,
  ignore: ReadonlySet<Edge>
): boolean {
  for (const n of env.g.nodes) {
    env.guard.step();
    if (n !== a && n !== b && boxesOverlap(n, strip)) {
      if (strictlyInsideContainer(strip, n, a, b)) continue;
      return false;
    }
  }
  for (const box of env.labels) {
    env.guard.step();
    if (boxesOverlap(box, strip)) return false;
  }
  for (const e of env.g.edges) {
    env.guard.add(e.points.length + 2);
    if (ignore.has(e)) continue;
    if (routeEntersStrip(e, strip)) return false;
  }
  return true;
}

/**
 * Go's `fanCornerBounds`. The SVG draws a rounded turn inside the quadrant between its two
 * legs. A short intermediate segment can combine both turns into a single cubic, whose control
 * points can also enter the adjacent quadrant.
 */
export function fanCornerBounds(points: readonly Point[], i: number): Box | undefined {
  if (i <= 0 || i >= points.length - 1) return undefined;
  const p = routePoint(points, i - 1);
  const c = routePoint(points, i);
  const q = routePoint(points, i + 1);
  if (p.x === q.x || p.y === q.y) return undefined;
  const r = FAN_CORNER_RADIUS;
  const shortBefore = i > 1 && Math.abs(p.x - c.x) + Math.abs(p.y - c.y) < 2 * r;
  const shortAfter = i < points.length - 2 && Math.abs(q.x - c.x) + Math.abs(q.y - c.y) < 2 * r;
  if (shortBefore || shortAfter) {
    return { topLeft: newPoint(c.x - r - 1, c.y - r - 1), width: 2 * r + 2, height: 2 * r + 2 };
  }
  let x = c.x;
  let y = c.y;
  if (p.x < c.x || q.x < c.x) x -= r;
  if (p.y < c.y || q.y < c.y) y -= r;
  return { topLeft: newPoint(x - 1, y - 1), width: r + 2, height: r + 2 };
}
