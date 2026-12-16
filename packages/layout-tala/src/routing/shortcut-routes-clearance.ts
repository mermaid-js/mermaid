// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/shortcut_routes.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/shortcut_routes.go (d2 411e9ce52): the
// clearances a new shortcut leg keeps (`shortcutWallClearance`, `shortcutParallelClearance`)
// and the label obstacles (`shortcutLabelBoxes`).

import type { Box } from '../geo/box.ts';
import type { Point } from '../geo/point.ts';
import { UNSET } from '../label/position.ts';
import { positionArrowheadLabel } from '../labeling/arrowhead.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import { isImage } from '../layoutgraph/labeling-access.ts';
import { iconSize, labelTopLeft } from '../layoutgraph/node-fit.ts';
import { routeLabelBox } from './labeled-lanes-box.ts';
import { channelCoordinate } from './nudge-channels.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';
import { SHORTCUT_EPSILON } from './shortcut-routes-geometry.ts';
import { SEGMENT_SPACING_BUFFER } from './tuning.ts';
import { arrowheadBox } from '../quality/labels.ts';

/** A segment's span along `horizontal`'s axis. */
function span(a: Point, b: Point, horizontal: boolean): [lo: number, hi: number] {
  const p = channelCoordinate(a, horizontal);
  const q = channelCoordinate(b, horizontal);
  return [Math.min(p, q), Math.max(p, q)];
}

/** The least gap the old route kept to `wall` on the new leg's side, over the node's span. */
function oldWallGap(
  before: readonly Point[],
  wall: number,
  position: number,
  nodeSpan: [number, number],
  horizontal: boolean,
  guard: RouteWorkGuard
): number {
  let minimum = SEGMENT_SPACING_BUFFER;
  for (let j = 1; j < before.length; j++) {
    guard.step();
    const u = before[j - 1] as Point;
    const v = before[j] as Point;
    const oldPosition = channelCoordinate(u, !horizontal);
    if (
      oldPosition !== channelCoordinate(v, !horizontal) ||
      (oldPosition - wall) * (position - wall) < 0
    ) {
      continue;
    }
    const [oldLo, oldHi] = span(u, v, horizontal);
    if (spansOverlap([oldLo, oldHi], nodeSpan)) {
      minimum = Math.min(minimum, Math.abs(oldPosition - wall));
    }
  }
  return minimum;
}

/** A new leg: its axis, its position across it and its span along it. */
interface Leg {
  readonly horizontal: boolean;
  readonly position: number;
  readonly span: [lo: number, hi: number];
}

function legOf(a: Point, b: Point): Leg {
  const horizontal = a.y === b.y;
  return { horizontal, position: channelCoordinate(a, !horizontal), span: span(a, b, horizontal) };
}

/** How much the two spans share (negative when apart). */
function sharedLength(a: readonly [number, number], b: readonly [number, number]): number {
  return Math.min(a[1], b[1]) - Math.max(a[0], b[0]);
}

/** The two spans share more than `SHORTCUT_EPSILON`. */
function spansOverlap(a: readonly [number, number], b: readonly [number, number]): boolean {
  return sharedLength(a, b) > SHORTCUT_EPSILON;
}

/** The two spans share at most `SHORTCUT_EPSILON` (not `!spansOverlap`, as Go tests it). */
function spansApart(a: readonly [number, number], b: readonly [number, number]): boolean {
  return sharedLength(a, b) <= SHORTCUT_EPSILON;
}

/** The leg keeps its clearance to both walls of `n` that run along it. */
function nodeWallsClear(
  leg: Leg,
  n: Node,
  before: readonly Point[],
  guard: RouteWorkGuard
): boolean {
  const { horizontal, position } = leg;
  const topLeft = n.topLeft as Point;
  const nlo = channelCoordinate(topLeft, horizontal);
  const nhi = horizontal ? nlo + n.width : nlo + n.height;
  const wall = horizontal ? topLeft.y : topLeft.x;
  const walls = horizontal ? [wall, wall + n.height] : [wall, wall + n.width];
  if (spansApart(leg.span, [nlo, nhi])) return true;
  for (const side of walls) {
    const gap = Math.abs(position - side);
    if (gap >= SEGMENT_SPACING_BUFFER - SHORTCUT_EPSILON) continue;
    const minimum = oldWallGap(before, side, position, [nlo, nhi], horizontal, guard);
    if (gap + SHORTCUT_EPSILON < minimum) return false;
  }
  return true;
}

/**
 * Go's `shortcutWallClearance`: a new parallel leg keeps min(the old gap, 40) to every node
 * wall it runs along, container walls included; 40 where the old route had no leg on that
 * side.
 */
export function shortcutWallClearance(
  g: Graph,
  before: readonly Point[],
  a: Point,
  b: Point,
  guard: RouteWorkGuard
): boolean {
  const leg = legOf(a, b);
  for (const n of g.nodes) {
    guard.step();
    if (!nodeWallsClear(leg, n, before, guard)) return false;
  }
  return true;
}

/** The least positive gap the old route kept to the other leg at `wall`, over its span. */
function oldParallelGap(
  e: Edge,
  wall: number,
  otherSpan: [number, number],
  horizontal: boolean,
  guard: RouteWorkGuard
): number {
  let minimum = SEGMENT_SPACING_BUFFER;
  for (let k = 1; k < e.points.length; k++) {
    guard.step();
    const u = e.points[k - 1] as Point;
    const v = e.points[k] as Point;
    const oldPosition = channelCoordinate(u, !horizontal);
    if (oldPosition !== channelCoordinate(v, !horizontal)) continue;
    const [oldLo, oldHi] = span(u, v, horizontal);
    const oldGap = Math.abs(oldPosition - wall);
    if (oldGap > SHORTCUT_EPSILON && spansOverlap([oldLo, oldHi], otherSpan)) {
      minimum = Math.min(minimum, oldGap);
    }
  }
  return minimum;
}

/** The leg keeps its clearance to the other route's segment `c`-`d`, when that runs along it. */
function parallelLegClear(leg: Leg, e: Edge, c: Point, d: Point, guard: RouteWorkGuard): boolean {
  const { horizontal, position } = leg;
  const wall = channelCoordinate(c, !horizontal);
  if (wall !== channelCoordinate(d, !horizontal)) return true;
  const otherSpan = span(c, d, horizontal);
  if (spansApart(leg.span, otherSpan)) return true;
  const gap = Math.abs(position - wall);
  if (gap <= SHORTCUT_EPSILON || gap >= SEGMENT_SPACING_BUFFER - SHORTCUT_EPSILON) return true;
  return !(gap + SHORTCUT_EPSILON < oldParallelGap(e, wall, otherSpan, horizontal, guard));
}

/**
 * Go's `shortcutParallelClearance`: against each parallel leg of another route it runs along,
 * a new leg keeps min(the old positive gap, 40); 40 where there was none. Exact shared
 * geometry is `shortcutContactsPreserved`'s.
 */
export function shortcutParallelClearance(
  g: Graph,
  e: Edge,
  a: Point,
  b: Point,
  guard: RouteWorkGuard
): boolean {
  const leg = legOf(a, b);
  for (const other of g.edges) {
    if (other === e) continue;
    for (let j = 1; j < other.points.length; j++) {
      guard.step();
      const c = other.points[j - 1] as Point;
      const d = other.points[j] as Point;
      if (!parallelLegClear(leg, e, c, d, guard)) return false;
    }
  }
  return true;
}

function nodeLabelBoxes(g: Graph, boxes: Box[], guard: RouteWorkGuard): void {
  for (const n of g.nodes) {
    guard.add(1 + 4 * g.nodes.length);
    if (n.isInvisible) continue;
    if (n.label !== undefined && n.label.position !== UNSET) {
      const { position, width, height } = n.label;
      boxes.push({ topLeft: labelTopLeft(n, position, width, height), width, height });
    }
    if (n.icon !== undefined && !isImage(n)) {
      const size = iconSize(n, n.icon.position);
      boxes.push({
        topLeft: labelTopLeft(n, n.icon.position, size, size),
        width: size,
        height: size,
      });
    }
  }
}

/**
 * Go's `shortcutLabelBoxes`: the boxes of every visible node label and icon, edge label and
 * arrowhead label. With `includePaint`, edge labels have their painted margin.
 */
export function shortcutLabelBoxes(g: Graph, guard: RouteWorkGuard, includePaint: boolean): Box[] {
  const boxes: Box[] = [];
  nodeLabelBoxes(g, boxes, guard);
  for (const e of g.edges) {
    guard.add(1 + 3 * e.points.length);
    if (e.isInvisible || e.points.length < 2) continue;
    if (e.label !== undefined && e.label.position !== UNSET) {
      boxes.push(routeLabelBox(e, includePaint));
    }
    if (e.sourceArrowheadLabel !== undefined) {
      boxes.push(arrowheadBox(positionArrowheadLabel(e, false, e.points)));
    }
    if (e.targetArrowheadLabel !== undefined) {
      boxes.push(arrowheadBox(positionArrowheadLabel(e, true, e.points)));
    }
  }
  return boxes;
}
