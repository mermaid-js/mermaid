// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/node.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/node.go (d2 411e9ce52): the node
// spacing and overlap tests (`deltaToCounted`, `deltaTo`, `orientationAtPoint`,
// `doesOverlapCalc`, `boxesOverlapWithPadding`, `DoesOverlapExact`, `doesOverlap`,
// `Surrounds`) and the moves (`translate`, `moveNodeWithChildren`, `moveNodeAbsWithChildren`).
// `adjacent` and `area` are in node-geometry.ts (#1470). `Translate` and `MoveAbsWithChildren`, Go's
// exported names for two of the moves, are in hierarchy_access.go and placement_access.go.

import { getOpposite } from '../geo/orientation-methods.ts';
import { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { KIND_TYPES } from '../nodeshape/shape.ts';
import { NODE_GAP, TABLE_NODE_GAP } from './geometry-gaps.ts';
import { CONNECTED_NODE_GAP } from './geometry-policy.ts';
import { forEachDescendant } from './graph-walk.ts';
import { adjacent } from './node-geometry.ts';
import type { Node, Spacing } from './node.ts';

const TABLE_KIND = KIND_TYPES.indexOf('Table');

function zeroSpacing(spacing: Spacing): boolean {
  return spacing.top === 0 && spacing.bottom === 0 && spacing.left === 0 && spacing.right === 0;
}

/**
 * Go's `(*Node).orientationAtPoint`: where `node`, placed at `point`, lies relative to `other`
 * (`Left` when `node` is left of `other`).
 */
export function orientationAtPoint(node: Node, other: Node, point: Point): Orientation {
  const o = other.topLeft;
  if (o === undefined) return Orientation.NONE;
  if (point.y + node.height < o.y) {
    if (point.x + node.width < o.x) return Orientation.TopLeft;
    if (o.x + other.width < point.x) return Orientation.TopRight;
    return Orientation.Top;
  }
  if (o.y + other.height < point.y) {
    if (point.x + node.width < o.x) return Orientation.BottomLeft;
    if (o.x + other.width < point.x) return Orientation.BottomRight;
    return Orientation.Bottom;
  }
  if (o.x + other.width < point.x) return Orientation.Right;
  if (point.x + node.width < o.x) return Orientation.Left;
  return Orientation.NONE;
}

type Side = keyof Spacing;

/** For each orientation, the margin Go reads for the width and the one for the height. */
const MARGIN_SIDES: Readonly<Record<Orientation, readonly [Side | undefined, Side | undefined]>> = {
  [Orientation.Bottom]: [undefined, 'bottom'],
  [Orientation.Top]: [undefined, 'top'],
  [Orientation.Right]: ['right', undefined],
  [Orientation.Left]: ['left', undefined],
  [Orientation.BottomLeft]: ['left', 'bottom'],
  [Orientation.BottomRight]: ['right', 'bottom'],
  [Orientation.TopLeft]: ['left', 'top'],
  [Orientation.TopRight]: ['right', 'top'],
  [Orientation.NONE]: [undefined, undefined],
};

/** The margins of `margin` that face `side`, as Go's integer conversions take them. */
function marginTowards(margin: Spacing, side: Orientation): { width: number; height: number } {
  const [w, h] = MARGIN_SIDES[side];
  return {
    width: w === undefined ? 0 : Math.trunc(margin[w]),
    height: h === undefined ? 0 : Math.trunc(margin[h]),
  };
}

/** The result of `deltaToCounted`: the spacing and the per-edge work units Go charges for it. */
export interface CountedDelta {
  delta: number;
  units: number;
}

/** The gaps before orientation: by connection, table shapes and the edges' label room. */
function baseDeltas(n1: Node, n2: Node): { horizontal: number; vertical: number } {
  let maxEdgeWidth = Number.MIN_SAFE_INTEGER;
  let maxEdgeHeight = Number.MIN_SAFE_INTEGER;
  let isConnected = false;
  for (const edge of n1.edges) {
    if (adjacent(n1, edge) !== n2) continue;
    isConnected = true;
    if (edge.minWidth > maxEdgeWidth) maxEdgeWidth = edge.minWidth;
    if (edge.minHeight > maxEdgeHeight) maxEdgeHeight = edge.minHeight;
  }
  let horizontal = isConnected ? CONNECTED_NODE_GAP : NODE_GAP;
  let vertical = horizontal;
  if (n1.shape.kind === TABLE_KIND || n2.shape.kind === TABLE_KIND) horizontal = TABLE_NODE_GAP;
  if (maxEdgeHeight > vertical) vertical = maxEdgeHeight;
  if (maxEdgeWidth > horizontal) horizontal = maxEdgeWidth;
  return { horizontal, vertical };
}

const hasLoops = (node: Node): boolean =>
  node.loopOffsets !== undefined && node.loopOffsets.size > 0;

/** The gap the loops of either node need, facing each other at `o`. */
function loopDelta(n1: Node, n2: Node, o: Orientation): number {
  let loopDeltas = NODE_GAP;
  if (hasLoops(n1)) loopDeltas += Math.trunc(n1.loopOffsets?.get(getOpposite(o)) ?? 0);
  if (hasLoops(n2)) loopDeltas += Math.trunc(n2.loopOffsets?.get(o) ?? 0);
  return loopDeltas;
}

/**
 * Go's `(*Node).deltaToCounted`: the gap `n1`, placed at `atPoint`, must keep from `n2`, and
 * one work unit for each edge of `n1` it inspects. Go's error for an edge without ends cannot
 * happen here: an edge always has both.
 */
export function deltaToCounted(n1: Node, n2: Node, atPoint: Point): CountedDelta {
  const units = n1.edges.length;
  let { horizontal, vertical } = baseDeltas(n1, n2);
  const n1Loops = hasLoops(n1);
  const n2Loops = hasLoops(n2);
  if (
    horizontal === vertical &&
    !n1Loops &&
    !n2Loops &&
    zeroSpacing(n1.margin) &&
    zeroSpacing(n2.margin)
  ) {
    return { delta: horizontal, units };
  }
  const o = orientationAtPoint(n1, n2, atPoint);
  if (n1Loops || n2Loops) {
    const loopDeltas = loopDelta(n1, n2, o);
    if (loopDeltas > horizontal) horizontal = loopDeltas;
    if (loopDeltas > vertical) vertical = loopDeltas;
  }
  const n1Label = marginTowards(n1.margin, getOpposite(o));
  const n2Label = marginTowards(n2.margin, o);
  if (horizontal < n1Label.width + n2Label.width) horizontal = n1Label.width + n2Label.width;
  if (vertical < n1Label.height + n2Label.height) vertical = n1Label.height + n2Label.height;
  if (o === Orientation.Top || o === Orientation.Bottom) return { delta: vertical, units };
  if (o === Orientation.Left || o === Orientation.Right) return { delta: horizontal, units };
  return { delta: horizontal < vertical ? horizontal : vertical, units };
}

/** Go's `(*Node).deltaTo`. */
export function deltaTo(n1: Node, n2: Node, atPoint: Point): number {
  return deltaToCounted(n1, n2, atPoint).delta;
}

/**
 * Go's `boxesOverlapWithPadding`: the interiors overlap, a gap below `padding` counting as an
 * overlap. Both boxes are placed.
 */
export function boxesOverlapWithPadding(
  a: { readonly topLeft: Point; readonly width: number; readonly height: number },
  b: { readonly topLeft: Point; readonly width: number; readonly height: number },
  padding: number
): boolean {
  const aRight = a.topLeft.x + a.width;
  const bRight = b.topLeft.x + b.width;
  if (a.topLeft.x >= bRight + padding || b.topLeft.x >= aRight + padding) return false;
  const aBottom = a.topLeft.y + a.height;
  const bBottom = b.topLeft.y + b.height;
  return a.topLeft.y < bBottom + padding && b.topLeft.y < aBottom + padding;
}

function placed(node: Node): { topLeft: Point; width: number; height: number } {
  const topLeft = node.topLeft;
  if (topLeft === undefined) throw new GoPanic(`TALA node ${String(node.id)} has no position`);
  return { topLeft, width: node.width, height: node.height };
}

/** Go's `(*Node).doesOverlapCalc`. */
export function doesOverlapCalc(n1: Node, n2: Node, delta: number): boolean {
  return boxesOverlapWithPadding(placed(n1), placed(n2), delta);
}

/** Go's `(*Node).DoesOverlapExact`: the boxes overlap without any gap. */
export function doesOverlapExact(n1: Node, n2: Node): boolean {
  return doesOverlapCalc(n1, n2, 0);
}

/** Go's `(*Node).doesOverlap`: the boxes overlap with `n1`'s gap to `n2`. */
export function doesOverlap(n1: Node, n2: Node): boolean {
  return doesOverlapCalc(n1, n2, deltaTo(n1, n2, placed(n1).topLeft));
}

/** Go's `(*Node).Surrounds`: `other` lies strictly inside `node`; no node surrounds all. */
export function surrounds(node: Node | undefined, other: Node, withPadding: number): boolean {
  if (node === undefined) return true;
  const a = placed(node).topLeft;
  const b = placed(other).topLeft;
  return (
    a.x + withPadding < b.x &&
    a.x + node.width - withPadding > b.x + other.width &&
    a.y + withPadding < b.y &&
    a.y + node.height - withPadding > b.y + other.height
  );
}

/** Go's `(*Node).translate`, exported as `Translate`. */
export function translate(node: Node, dx: number, dy: number): void {
  const topLeft = placed(node).topLeft;
  topLeft.x += dx;
  topLeft.y += dy;
}

/** Go's `(*Node).moveNodeWithChildren`: moves `node` and every descendant. */
export function moveNodeWithChildren(node: Node, dx: number, dy: number): void {
  if (dx === 0 && dy === 0) return;
  translate(node, dx, dy);
  const graph = node.graph;
  if (graph === undefined) throw new GoPanic(`TALA node ${String(node.id)} has no graph`);
  forEachDescendant(graph, node, true, (child) => translate(child, dx, dy));
}

/**
 * Go's `(*Node).moveNodeAbsWithChildren`, exported as `MoveAbsWithChildren`: moves `node` to
 * `(x, y)` with its descendants.
 */
export function moveNodeAbsWithChildren(node: Node, x: number, y: number): void {
  const topLeft = placed(node).topLeft;
  if (topLeft.x === x && topLeft.y === y) return;
  moveNodeWithChildren(node, x - topLeft.x, y - topLeft.y);
}
