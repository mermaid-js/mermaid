// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/score.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/score.go (d2 411e9ce52): the packing
// score (`packingScore`, `compare`, `usable`, `worstPackingScore`), the packing frame
// (`packingFrame`, `newPackingFrame`, `canCompareDecorations`, `score`, `forCandidates`), the
// tiles (`plainTile`, `captionTile`) and the decoration counts (`decorationGroup`,
// `packedDecoration`, `newDecorationGroup`, `decorationComparisons`, `count`,
// `countDecorationBodyOverlaps`, `decorationOverlapCount`). `captionTile` came with #1471, for
// `CombineSubgraphs`; the rest with #1473.

import type { Box } from '../geo/box.ts';
import { boxesOverlap } from '../geo/box.ts';
import type { Point } from '../geo/point.ts';
import { pow } from '../go-math/index.ts';
import { isOutside } from '../label/geometry.ts';
import type { Position } from '../label/position.ts';
import { NODE_GAP } from '../layoutgraph/geometry-gaps.ts';
import {
  containerPadding,
  hasIconDecoration,
  iconSize,
  labelTopLeft,
} from '../layoutgraph/node-fit.ts';
import { isContainerNode } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { WorkGuard } from '../limits/work.ts';
import { isRectangular } from '../shape/fit.ts';
import { packBoundingBox, packFixedBoundingBox } from './bounds.ts';
import { SUBGRAPH_SQUARE_DAMPENER } from './binpack-constants.ts';

/**
 * Go's `packingScore`: readability and an attainable authored frame come before compactness,
 * as separate criteria, so that the size of the coordinates cannot change their priority.
 */
export interface PackingScore {
  decorationBodyOverlaps: number;
  decorationPairs: number;
  excessArea: number;
  footprint: number;
}

/** Go's `cmp.Compare`: a NaN is below every other value and equal to a NaN. */
function goCompare(a: number, b: number): number {
  const aNaN = Number.isNaN(a);
  const bNaN = Number.isNaN(b);
  if (aNaN && bNaN) return 0;
  if (aNaN || a < b) return -1;
  if (bNaN || a > b) return 1;
  return 0;
}

/** Go's `(packingScore).compare`. */
export function compareScores(s: PackingScore, t: PackingScore): number {
  return (
    goCompare(s.decorationBodyOverlaps, t.decorationBodyOverlaps) ||
    goCompare(s.decorationPairs, t.decorationPairs) ||
    goCompare(s.excessArea, t.excessArea) ||
    goCompare(s.footprint, t.footprint)
  );
}

/** Go's `==` on two scores: every field equal (a NaN equals nothing). */
export function sameScore(s: PackingScore, t: PackingScore): boolean {
  return (
    s.decorationBodyOverlaps === t.decorationBodyOverlaps &&
    s.decorationPairs === t.decorationPairs &&
    s.excessArea === t.excessArea &&
    s.footprint === t.footprint
  );
}

/** Go's `(packingScore).usable`. */
export function usableScore(s: PackingScore): boolean {
  return s.footprint < Infinity && s.excessArea < Infinity;
}

/** Go's `math.MaxInt`, which no count reaches. */
const MAX_INT = Number.MAX_SAFE_INTEGER;

/** Go's `worstPackingScore`. */
export const WORST_PACKING_SCORE: Readonly<PackingScore> = Object.freeze({
  decorationBodyOverlaps: MAX_INT,
  decorationPairs: MAX_INT,
  excessArea: Infinity,
  footprint: Infinity,
});

/** Go's `packedDecoration`: a measured caption or icon that keeps its offset from its owner. */
export interface PackedDecoration {
  owner: Node;
  offset: Point;
  width: number;
  height: number;
}

/** Go's `decorationGroup`. */
export interface DecorationGroup {
  bodies: Node[];
  decorations: PackedDecoration[];
}

/** Go's `decorationComparisons`. */
export interface DecorationComparisons {
  first: DecorationGroup;
  second: DecorationGroup;
  split: boolean;
}

/** Go's `packingFrame`. */
export interface PackingFrame {
  useCanvasBounds: boolean;
  decoratedCanvas: boolean;
  horizontal: boolean;
  desired: number;
  reserved: number;
  gridWidth: number;
  gridHeight: number;
  decorations: DecorationComparisons;
}

const EMPTY_GROUP: DecorationGroup = { bodies: [], decorations: [] };

/** Go's `(packedDecoration).box`. */
function decorationBox(c: PackedDecoration): Box {
  const topLeft = c.owner.topLeft as Point;
  return {
    topLeft: { x: topLeft.x + c.offset.x, y: topLeft.y + c.offset.y },
    width: c.width,
    height: c.height,
  };
}

/** Go's `plainTile`. */
export function plainTile(n: Node): boolean {
  return n.icon === undefined && n.nears.size === 0 && captionTile(n);
}

/**
 * Go's `captionTile`: a lone rectangular tile whose fixed caption moves with it, also when it
 * carries an icon or moves beside a near peer in the same rigid component.
 */
export function captionTile(n: Node): boolean {
  return (
    !isContainerNode(n) &&
    n.edges.length === 0 &&
    n.hierarchy === undefined &&
    n.cluster === undefined &&
    n.sequence === undefined &&
    !n.isInvisible &&
    !n.is3D &&
    !n.isMultiple &&
    isRectangular(n.shape)
  );
}

/** Go's `(packingFrame).canCompareDecorations`. */
function canCompareDecorations(frame: PackingFrame, n: Node): boolean {
  return captionTile(n) && (frame.decoratedCanvas || (n.icon === undefined && n.nears.size === 0));
}

function hasFixedOutsideLabel(n: Node): boolean {
  return n.label !== undefined && n.label.positionFixed && isOutside(n.label.position);
}

function hasFixedOutsideIcon(n: Node): boolean {
  return (
    hasIconDecoration(n) &&
    n.icon !== undefined &&
    n.icon.positionFixed &&
    isOutside(n.icon.position)
  );
}

/** Go's `(packingFrame).newDecorationGroup`. */
function newDecorationGroup(
  frame: PackingFrame,
  nodes: readonly Node[],
  root: Node | undefined,
  guard: WorkGuard
): DecorationGroup {
  const group: DecorationGroup = { bodies: [], decorations: [] };
  for (const n of nodes) {
    guard.step();
    if (n.container !== root || !canCompareDecorations(frame, n)) continue;
    group.bodies.push(n);
    const add = (position: Position, width: number, height: number): void => {
      const p = labelTopLeft(n, position, width, height);
      const topLeft = n.topLeft as Point;
      group.decorations.push({
        owner: n,
        offset: { x: p.x - topLeft.x, y: p.y - topLeft.y },
        width,
        height,
      });
    };
    if (hasFixedOutsideLabel(n) && n.label !== undefined) {
      add(n.label.position, n.label.width, n.label.height);
    }
    if (hasFixedOutsideIcon(n) && n.icon !== undefined) {
      const size = Math.ceil(iconSize(n, n.icon.position));
      add(n.icon.position, size, size);
    }
  }
  return group;
}

/** Part of Go's `newPackingFrame`: whether an edgeless canvas may compare decorations. */
function decoratedCanvasHolds(children: readonly Node[], guard: WorkGuard): boolean {
  let unplaced = 0;
  for (const n of children) {
    guard.step();
    const l = n.label;
    if (l !== undefined && !l.positionFixed && (l.width > n.width || l.height > n.height)) {
      unplaced++;
      if (unplaced > 1 || hasFixedOutsideIcon(n)) return false;
    }
  }
  return true;
}

/** Part of Go's `newPackingFrame`: a child the cropped canvas cannot protect. */
function breaksCanvasBounds(child: Node): boolean {
  const l = child.label;
  return (
    !plainTile(child) ||
    (l !== undefined && (isOutside(l.position) || l.width > child.width || l.height > child.height))
  );
}

/** Part of Go's `newPackingFrame`: the canvas bounds and the decoration group. */
function frameDecorations(
  frame: PackingFrame,
  root: Node | undefined,
  children: readonly Node[],
  guard: WorkGuard
): void {
  for (const child of children) {
    guard.step();
    if (frame.useCanvasBounds && breaksCanvasBounds(child)) frame.useCanvasBounds = false;
    if (hasFixedOutsideLabel(child) && canCompareDecorations(frame, child)) {
      const group = newDecorationGroup(frame, children, root, guard);
      frame.decorations = { first: group, second: group, split: false };
      break;
    }
  }
}

/** Part of Go's `newPackingFrame`: the room a row or column of plain tiles needs. */
function neededExtent(
  frame: PackingFrame,
  children: readonly Node[],
  both: boolean,
  guard: WorkGuard
): number | undefined {
  let needed = (children.length - 1) * NODE_GAP;
  const first = children[0] as Node;
  for (const child of children) {
    guard.step();
    if (
      !plainTile(child) ||
      child.fixedTopLeft !== undefined ||
      (child.label !== undefined && isOutside(child.label.position))
    ) {
      return undefined;
    }
    if (both && (child.width !== first.width || child.height !== first.height)) return undefined;
    needed += frame.horizontal ? child.width : child.height;
  }
  return needed;
}

/** Part of Go's `newPackingFrame`: the reserved extent or the grid of the desired frame. */
function desiredFrame(
  frame: PackingFrame,
  root: Node,
  children: readonly Node[],
  guard: WorkGuard
): void {
  const both = root.desiredWidth !== undefined && root.desiredHeight !== undefined;
  if (root.graph === undefined || !isRectangular(root.shape) || children.length < 2) return;
  const needed = neededExtent(frame, children, both, guard);
  if (needed === undefined) return;
  const padding = containerPadding(root.graph, root, false);
  if (both) {
    const first = children[0] as Node;
    const width = (root.desiredWidth as number) - padding.left - padding.right;
    const height = (root.desiredHeight as number) - padding.top - padding.bottom;
    const columns = Math.floor((width + NODE_GAP) / (first.width + NODE_GAP));
    const rows = Math.floor((height + NODE_GAP) / (first.height + NODE_GAP));
    if (columns >= 1 && rows >= 1 && columns * rows >= children.length) {
      frame.gridWidth = width;
      frame.gridHeight = height;
    }
    return;
  }
  const available = frame.horizontal
    ? frame.desired - padding.left - padding.right
    : frame.desired - padding.top - padding.bottom;
  if (needed <= available) frame.reserved = available;
}

/** Go's `newPackingFrame`. */
export function newPackingFrame(
  root: Node | undefined,
  children: readonly Node[],
  edgeless: boolean,
  guard: WorkGuard
): PackingFrame {
  const frame: PackingFrame = {
    useCanvasBounds: root === undefined,
    decoratedCanvas: root === undefined && edgeless,
    horizontal: false,
    desired: 0,
    reserved: 0,
    gridWidth: 0,
    gridHeight: 0,
    decorations: { first: EMPTY_GROUP, second: EMPTY_GROUP, split: false },
  };
  // Fixed decorations are enough to compare these positions only while unplaced captions
  // cannot compete for room round several tiles.
  if (frame.decoratedCanvas) frame.decoratedCanvas = decoratedCanvasHolds(children, guard);
  frameDecorations(frame, root, children, guard);
  if (root === undefined || (root.desiredWidth === undefined && root.desiredHeight === undefined)) {
    return frame;
  }
  const both = root.desiredWidth !== undefined && root.desiredHeight !== undefined;
  if (!both) {
    frame.horizontal = root.desiredWidth !== undefined;
    frame.desired = (frame.horizontal ? root.desiredWidth : root.desiredHeight) as number;
  }
  desiredFrame(frame, root, children, guard);
  return frame;
}

/** Go's `countDecorationBodyOverlaps`. */
function countDecorationBodyOverlaps(
  decorations: readonly PackedDecoration[],
  bodies: readonly Node[],
  guard: WorkGuard
): number {
  let count = 0;
  for (const owner of decorations) {
    guard.step();
    const caption = decorationBox(owner);
    for (const body of bodies) {
      guard.step();
      if (body === owner.owner) continue;
      if (boxesOverlap(caption, body)) count++;
    }
  }
  return count;
}

/** Go's `(decorationComparisons).count`. */
function countBodyOverlaps(pairs: DecorationComparisons, guard: WorkGuard): number {
  const count = countDecorationBodyOverlaps(pairs.first.decorations, pairs.second.bodies, guard);
  if (!pairs.split) return count;
  return count + countDecorationBodyOverlaps(pairs.second.decorations, pairs.first.bodies, guard);
}

/**
 * Go's `(decorationComparisons).decorationOverlapCount`: each pair of measured exterior
 * rectangles once. During a trial, pairs on the same stationary or moving part cannot change.
 */
function decorationOverlapCount(pairs: DecorationComparisons, guard: WorkGuard): number {
  let hits = 0;
  pairs.first.decorations.forEach((a, i) => {
    guard.step();
    const caption = decorationBox(a);
    const others = pairs.split ? pairs.second.decorations : pairs.second.decorations.slice(i + 1);
    for (const b of others) {
      guard.step();
      if (a.owner !== b.owner && boxesOverlap(caption, decorationBox(b))) hits++;
    }
  });
  return hits;
}

/** Go's `(packingFrame).score`. */
export function frameScore(
  frame: PackingFrame,
  nodes: readonly Node[],
  guard: WorkGuard
): PackingScore {
  const bounds = frame.useCanvasBounds ? packBoundingBox : packFixedBoundingBox;
  const { tl, br } = bounds(nodes, guard);
  let width = br.x - tl.x;
  let height = br.y - tl.y;
  let excessArea = 0;
  if (frame.gridWidth > 0) {
    excessArea =
      Math.max(width, frame.gridWidth) * Math.max(height, frame.gridHeight) -
      frame.gridWidth * frame.gridHeight;
  }
  let shortfall = 0;
  if (frame.reserved > 0) {
    if (frame.horizontal) width = Math.max(width, frame.reserved);
    else height = Math.max(height, frame.reserved);
  } else if (frame.desired > 0) {
    shortfall = Math.max(0, frame.desired - (frame.horizontal ? width : height));
  }
  const footprint =
    width * height +
    pow(width - height, 2) * SUBGRAPH_SQUARE_DAMPENER +
    pow(shortfall, 2) * SUBGRAPH_SQUARE_DAMPENER;
  const decorationBodyOverlaps = countBodyOverlaps(frame.decorations, guard);
  const decorationPairs = decorationOverlapCount(frame.decorations, guard);
  return { decorationBodyOverlaps, decorationPairs, excessArea, footprint };
}

/**
 * Go's `(packingFrame).forCandidates`: bodies already packed keep their relative positions, so
 * among translations only the overlaps between the moving and the stationary set can change.
 */
export function frameForCandidates(
  frame: PackingFrame,
  packed: readonly Node[],
  moving: readonly Node[],
  root: Node | undefined,
  guard: WorkGuard
): PackingFrame {
  if (frame.decorations.first.decorations.length === 0) return frame;
  const stationary = newDecorationGroup(frame, packed, root, guard);
  const translated = newDecorationGroup(frame, moving, root, guard);
  return { ...frame, decorations: { first: stationary, second: translated, split: true } };
}
