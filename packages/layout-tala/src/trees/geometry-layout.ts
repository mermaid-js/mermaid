// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/trees/geometry.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/trees/geometry.go (d2 411e9ce52):
// `layoutTree` (split into its steps), `spacingToChildren`, `decorationOverhang`,
// `treeDecorationOverhang`, `spaceChildrenEvenly`, `totalChildrenSpacing`, `spacingBefore`,
// `levelLefts` and `levelRights`: the layout of a tree to the bottom.

import { Orientation } from '../geo/orientation.ts';
import { isHorizontal, isVertical } from '../geo/orientation-methods.ts';
import { round } from '../go-math/index.ts';
import { getPointOnBox, isOutside } from '../label/geometry.ts';
import type { LabelBox } from '../label/geometry.ts';
import { PADDING } from '../label/position.ts';
import type { Position } from '../label/position.ts';
import type { Arrowhead } from '../layoutgraph/edge-style.ts';
import { labelMinDimensions } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { MIN_ARROWHEAD_CLEARANCE, TREE_PARENT_SPACING } from '../layoutgraph/geometry-policy.ts';
import type { Icon, Label } from '../layoutgraph/label.ts';
import { hasIconDecoration, iconSize } from '../layoutgraph/node-fit.ts';
import { containerDirection } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { Tree } from '../layoutgraph/tree.ts';
import type { WorkGuard } from '../limits/work.ts';
import {
  childrenCenterX,
  levelsByDepth,
  moveTreeNodeAbsWithChildren,
  shiftSubtreeHorizontally,
  SIBLING_SPACING,
} from './geometry.ts';
import { treePreprocessBadState } from './preprocess-helpers.ts';
import { requireTopLeft } from './types.ts';

/**
 * Go's `decorationOverhang`: how far a node's outside label and icon reach past its body, in
 * the bottom-oriented frame of construction. Icons and text stay upright in the diagram.
 */
interface DecorationOverhang {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

type Overhangs = Map<Tree, DecorationOverhang> | undefined;

const noOverhang = (): DecorationOverhang => ({ left: 0, right: 0, top: 0, bottom: 0 });

/** Go's `overhangs[t]` on a map that may be nil: the zero overhang when absent. */
function overhangOf(overhangs: Overhangs, t: Tree): DecorationOverhang {
  return overhangs?.get(t) ?? ZERO_OVERHANG;
}

const ZERO_OVERHANG: Readonly<DecorationOverhang> = Object.freeze(noOverhang());

/** What `spacingToChildren` learns of the arrowhead captions of a row of children. */
interface CaptionRow {
  annotated: number;
  firstTarget: boolean;
  firstArrow: Arrowhead;
  firstHeight: number;
  widest: number;
  maxBodyWidth: number;
  narrowest: number;
  uniform: boolean;
}

/** The caption part of Go's loop in `spacingToChildren`, for one child of a vertical row. */
function noteCaption(row: CaptionRow, c: Tree, edge: Edge, childRankHeight: number): void {
  const target = edge.to === c.node;
  let caption = edge.sourceArrowheadLabel;
  let other = edge.targetArrowheadLabel;
  let head = edge.sourceArrowhead;
  if (target) {
    caption = edge.targetArrowheadLabel;
    other = edge.sourceArrowheadLabel;
    head = edge.targetArrowhead;
  }
  if (caption === undefined) return;
  const authoredTarget = target !== edge.reversedForLayout;
  if (row.annotated === 0) {
    row.firstTarget = authoredTarget;
    row.firstArrow = head;
    row.firstHeight = caption.height;
  }
  row.uniform =
    row.uniform &&
    authoredTarget === row.firstTarget &&
    head === row.firstArrow &&
    row.firstHeight === caption.height &&
    c.node.height === childRankHeight &&
    c.children.length === 0 &&
    other === undefined &&
    edge.label === undefined &&
    edge.d2Id !== undefined &&
    edge.style.strokeWidth === undefined;
  row.narrowest = Math.min(row.narrowest, caption.width);
  row.widest = Math.max(row.widest, caption.width);
  row.maxBodyWidth = Math.max(row.maxBodyWidth, c.node.width);
  row.annotated++;
}

/** The upright label size of Go's loop in `spacingToChildren`, for one child. */
function uprightLabelSize(t: Tree, c: Tree, edge: Edge, childRankHeight: number): number {
  let labelSize = edge.minHeight;
  if (isHorizontal(t.orientation)) {
    labelSize = edge.minWidth;
  } else if (
    t.children.length > 1 &&
    c.node.height === childRankHeight &&
    edge.d2Id !== undefined &&
    (edge.sourceArrowheadLabel !== undefined || edge.targetArrowheadLabel !== undefined)
  ) {
    // On a shorter child, a wide endpoint caption can cross the body of a taller sibling
    // centred on the same rank. Keep its larger clearance. Keep a minimum given apart from the
    // D2 label size.
    let height = 0;
    if (edge.label !== undefined) height = Math.trunc(edge.label.height);
    const { minHeight: automatic, branchHeight: upright } = labelMinDimensions(edge, 0, height);
    if (edge.minHeight === automatic) labelSize = upright;
  }
  return labelSize;
}

/**
 * Go's `spacingToChildren`: the gap below `t` that its edge labels need, and the pitch of a
 * compact row of captioned children (0 for none).
 */
function spacingToChildren(
  t: Tree,
  childRankHeight: number,
  guard: WorkGuard
): { spacing: number; pitch: number } {
  const row: CaptionRow = {
    annotated: 0,
    firstTarget: false,
    firstArrow: '',
    firstHeight: 0,
    widest: 0,
    maxBodyWidth: 0,
    narrowest: Infinity,
    uniform: true,
  };
  let maxLabelSize = 0.0;
  let maxUpright = 0.0;
  for (const c of t.children) {
    guard.step();
    if (c.sentinelEdge === undefined) {
      throw treePreprocessBadState('tree placement encountered an incomplete child edge');
    }
    const edge = c.sentinelEdge;
    maxLabelSize = Math.max(maxLabelSize, edge.minHeight);
    if (isVertical(t.orientation) && t.children.length > 1) {
      noteCaption(row, c, edge, childRankHeight);
    }
    maxUpright = Math.max(maxUpright, uprightLabelSize(t, c, edge, childRankHeight));
  }
  // A compact row keeps every upright caption on the same side of its terminal port. The
  // padding absorbs the width difference if placement mirrors the order. A sparse or uneven
  // row can require a staggered leaf.
  let pitch = 0.0;
  if (
    row.annotated > 1 &&
    row.annotated === t.children.length &&
    row.uniform &&
    row.widest - row.narrowest <= PADDING &&
    row.narrowest > row.maxBodyWidth + SIBLING_SPACING
  ) {
    pitch = row.widest + 2 * PADDING;
  }
  // Horizontal flow also evaluates provisional vertical placements. Its chosen orientation
  // relies on the upright height of those alternatives.
  const horizontalFlow = t.node.graph !== undefined && isHorizontal(containerDirection(t.node));
  if (row.annotated <= 1 || pitch > 0 || horizontalFlow) maxLabelSize = maxUpright;
  if (maxLabelSize === 0) return { spacing: TREE_PARENT_SPACING, pitch };
  const labelSpacingWithArrowheads = maxLabelSize + 2 * MIN_ARROWHEAD_CLEARANCE;
  if (t.children.length === 1) {
    // Room for the label between the two arrowhead clearances.
    return { spacing: Math.max(TREE_PARENT_SPACING, labelSpacingWithArrowheads), pitch };
  }
  // Half the parent spacing above the branch, then room for the labels beside the branches.
  return {
    spacing:
      TREE_PARENT_SPACING / 2 + Math.max(TREE_PARENT_SPACING / 2, labelSpacingWithArrowheads),
    pitch,
  };
}

function outsideLabel(n: Node): Label | undefined {
  return n.label !== undefined && isOutside(n.label.position) ? n.label : undefined;
}

function outsideIcon(n: Node): Icon | undefined {
  const icon = n.icon;
  return hasIconDecoration(n) && icon !== undefined && isOutside(icon.position) ? icon : undefined;
}

function orientedTreeBox(n: Node, orientation: Orientation): LabelBox {
  if (isHorizontal(orientation))
    return { topLeft: { x: 0, y: 0 }, width: n.height, height: n.width };
  return { topLeft: { x: 0, y: 0 }, width: n.width, height: n.height };
}

function extendOverhang(
  o: DecorationOverhang,
  box: LabelBox,
  p: Position,
  w: number,
  h: number
): void {
  const tl = getPointOnBox(p, box, PADDING, w, h);
  o.left = Math.max(o.left, -tl.x);
  o.right = Math.max(o.right, tl.x + w - box.width);
  o.top = Math.max(o.top, -tl.y);
  o.bottom = Math.max(o.bottom, tl.y + h - box.height);
}

function collectOverhangs(
  n: Node,
  box: LabelBox,
  label: Label | undefined,
  icon: Icon | undefined
): DecorationOverhang {
  const o = noOverhang();
  if (label !== undefined) extendOverhang(o, box, label.position, label.width, label.height);
  if (icon !== undefined) {
    const size = Math.ceil(iconSize(n, icon.position));
    extendOverhang(o, box, icon.position, size, size);
  }
  return o;
}

function orientOverhang(o: DecorationOverhang, orientation: Orientation): void {
  if (isHorizontal(orientation)) {
    const { left, right, top, bottom } = o;
    o.left = top;
    o.right = bottom;
    o.top = left;
    o.bottom = right;
  }
  if (orientation === Orientation.Top || orientation === Orientation.Left) {
    const { left, top } = o;
    o.left = o.right;
    o.right = left;
    o.top = o.bottom;
    o.bottom = top;
  }
}

/** Go's `treeDecorationOverhang`. */
function treeDecorationOverhang(t: Tree): DecorationOverhang {
  const n = t.node;
  const label = outsideLabel(n);
  const icon = outsideIcon(n);
  if (label === undefined && icon === undefined) return noOverhang();
  const o = collectOverhangs(n, orientedTreeBox(n, t.orientation), label, icon);
  orientOverhang(o, t.orientation);
  return o;
}

function isZeroOverhang(o: DecorationOverhang): boolean {
  return o.left === 0 && o.right === 0 && o.top === 0 && o.bottom === 0;
}

/** Go's `rank` in `layoutTree`: a level's body height and its reach above and below centre. */
interface Rank {
  height: number;
  aboveCenter: number;
  belowCenter: number;
}

/** Step 1 of Go's `layoutTree`: the ranks, and the overhang of each decorated node. */
function measureRanks(
  treeLevels: Map<number, Tree[]>,
  guard: WorkGuard
): { ranks: Rank[]; overhangs: Overhangs } {
  const ranks: Rank[] = [];
  let overhangs: Overhangs;
  for (let level = 0; level < treeLevels.size; level++) {
    const r: Rank = { height: 0, aboveCenter: 0, belowCenter: 0 };
    ranks.push(r);
    for (const member of treeLevels.get(level) ?? []) {
      guard.step();
      const o = treeDecorationOverhang(member);
      if (!isZeroOverhang(o)) {
        overhangs ??= new Map();
        overhangs.set(member, o);
      }
      const h = member.node.height;
      r.height = Math.max(r.height, h);
      r.aboveCenter = Math.max(r.aboveCenter, h / 2 + o.top);
      r.belowCenter = Math.max(r.belowCenter, h / 2 + o.bottom);
    }
  }
  return { ranks, overhangs };
}

/** Step 1.1 of Go's `layoutTree`: the spacing above each level, and the caption pitches. */
function measureLevelSpacings(
  treeLevels: Map<number, Tree[]>,
  ranks: readonly Rank[],
  guard: WorkGuard
): { levelSpacings: Map<number, number>; captionPitches: Map<Tree, number> | undefined } {
  const levelSpacings = new Map<number, number>();
  let captionPitches: Map<Tree, number> | undefined;
  for (let level = 0; level < treeLevels.size - 1; level++) {
    for (const levelNode of treeLevels.get(level) ?? []) {
      guard.step();
      const below = ranks[level + 1] as Rank;
      const { spacing, pitch } = spacingToChildren(levelNode, below.height, guard);
      if (pitch > 0) {
        captionPitches ??= new Map();
        captionPitches.set(levelNode, pitch);
      }
      levelSpacings.set(level + 1, Math.max(levelSpacings.get(level + 1) ?? 0, spacing));
    }
  }
  return { levelSpacings, captionPitches };
}

/** Step 2 of Go's `layoutTree`: centres every node on its level's centre line. */
function placeLevelsVertically(
  treeLevels: Map<number, Tree[]>,
  ranks: readonly Rank[],
  levelSpacings: Map<number, number>,
  guard: WorkGuard
): void {
  const first = ranks[0] as Rank;
  let levelBottom = Math.ceil(first.belowCenter - first.height / 2);
  for (let level = 1; level < treeLevels.size; level++) {
    const r = ranks[level] as Rank;
    const levelTop =
      levelBottom + (levelSpacings.get(level) ?? 0) + Math.ceil(r.aboveCenter - r.height / 2);
    for (const levelNode of treeLevels.get(level) ?? []) {
      guard.step();
      const centerOffset = round((r.height - levelNode.node.height) / 2);
      moveTreeNodeAbsWithChildren(
        levelNode.node,
        requireTopLeft(levelNode.node).x,
        levelTop + centerOffset,
        guard
      );
    }
    levelBottom = levelTop + r.height + Math.ceil(r.belowCenter - r.height / 2);
  }
}

/** What step 3 of Go's `layoutTree` reads for every level. */
interface LevelContext {
  treeLevels: Map<number, Tree[]>;
  overhangs: Overhangs;
  captionPitches: Map<Tree, number> | undefined;
  guard: WorkGuard;
}

/** Steps 3b of Go's `layoutTree`: spaces a parent's children and centres it over them. */
function placeParent(
  ctx: LevelContext,
  levelNode: Tree,
  nextPosition: number,
  shiftSubsequentLevelNodes: (dx: number) => void
): void {
  const { overhangs, guard } = ctx;
  // 3b 1. Space the children evenly on the level below.
  const spacingBeforeShift = totalChildrenSpacing(levelNode, guard);
  spaceChildrenEvenly(levelNode, overhangs, guard);
  const spacingAfter = totalChildrenSpacing(levelNode, guard);
  const totalShift = spacingAfter - spacingBeforeShift;
  // 3b 1a. If that moved the children, move the level nodes after them too.
  if (totalShift > 0) shiftSubsequentLevelNodes(totalShift);
  // 3b 2. Centre over the children.
  const siblingCenter = childrenCenterX(levelNode, guard);
  const node = levelNode.node;
  moveTreeNodeAbsWithChildren(
    node,
    round(siblingCenter - node.width / 2),
    requireTopLeft(node).y,
    guard
  );
  // 3b 3. If centring left the node short of the desired spacing, move its whole subtree to
  // reach it (the centring stays).
  const positionDiff = nextPosition - requireTopLeft(node).x;
  if (positionDiff > 0) {
    shiftSubtreeHorizontally(levelNode, positionDiff, guard);
    shiftSubsequentLevelNodes(positionDiff);
  }
}

/** Step 3 of Go's `layoutTree` for one level: the x of each of its nodes. */
function placeLevelHorizontally(ctx: LevelContext, level: number): void {
  const { treeLevels, overhangs, captionPitches, guard } = ctx;
  const levelNodes = treeLevels.get(level) ?? [];
  // nextPosition moves along the x axis as each node of this level is placed.
  let nextPosition = 0.0;
  let firstSubsequentChild = 0;
  for (const [i, levelNode] of levelNodes.entries()) {
    guard.step();
    if (i > 0) {
      const prior = levelNodes[i - 1] as Tree;
      if (prior.parent === levelNode.parent) {
        const parent = levelNode.parent;
        const pitch = parent === undefined ? 0 : (captionPitches?.get(parent) ?? 0);
        nextPosition += Math.max(
          0,
          pitch - (prior.node.width + levelNode.node.width) / 2 - SIBLING_SPACING
        );
      }
    }
    nextPosition += overhangOf(overhangs, levelNode).left;
    if (levelNode.children.length === 0) {
      // 3a. Set the position from nextPosition.
      const node = levelNode.node;
      moveTreeNodeAbsWithChildren(node, nextPosition, requireTopLeft(node).y, guard);
    } else {
      // Breadth-first level order keeps each parent's children contiguous.
      firstSubsequentChild += levelNode.children.length;
      const from = firstSubsequentChild;
      const shiftSubsequentLevelNodes = (dx: number): void => {
        const next = treeLevels.get(level + 1) ?? [];
        for (let j = from; j < next.length; j++) {
          guard.step();
          shiftSubtreeHorizontally(next[j] as Tree, dx, guard);
        }
      };
      placeParent(ctx, levelNode, nextPosition, shiftSubsequentLevelNodes);
    }
    // 3c. The next position on this level is siblingSpacing past the end of this node.
    const node = levelNode.node;
    nextPosition =
      requireTopLeft(node).x +
      node.width +
      overhangOf(overhangs, levelNode).right +
      SIBLING_SPACING;
  }
}

/**
 * Go's `layoutTree`: lays `t` out to the bottom. Bodies are centred on each rank, keeping any
 * decoration that reaches past the largest body on either side of it.
 */
export function layoutTree(t: Tree, guard: WorkGuard): void {
  const treeLevels = levelsByDepth(t, guard);
  const { ranks, overhangs } = measureRanks(treeLevels, guard);
  // 1.1. Edge labels may need more room, so the spacing of a level follows its largest label.
  const { levelSpacings, captionPitches } = measureLevelSpacings(treeLevels, ranks, guard);
  // 2. On each level, centre every node on the level's centre line.
  placeLevelsVertically(treeLevels, ranks, levelSpacings, guard);
  // 3. The x of every node, level by level from the bottom up.
  const ctx: LevelContext = { treeLevels, overhangs, captionPitches, guard };
  for (let level = treeLevels.size - 1; level > 0; level--) placeLevelHorizontally(ctx, level);
}

/** Go's `spaceChildrenEvenly`: gives every pair of `t`'s children the widest gap among them. */
function spaceChildrenEvenly(t: Tree, overhangs: Overhangs, guard: WorkGuard): void {
  const children = t.children;
  let maxSpacing = SIBLING_SPACING;
  const childrenSpacing: number[] = [0];
  // 1. The widest gap between two siblings.
  for (let i = 1; i < children.length; i++) {
    guard.step();
    const left = children[i - 1] as Tree;
    const right = children[i] as Tree;
    const s =
      requireTopLeft(right.node).x -
      overhangOf(overhangs, right).left -
      (requireTopLeft(left.node).x + left.node.width + overhangOf(overhangs, left).right);
    maxSpacing = Math.max(maxSpacing, s);
    childrenSpacing.push(s);
  }
  // 1a. Spacing evenly must not need too much room.
  for (let i = 1; i < children.length; i++) {
    guard.step();
    const shiftAmount = maxSpacing - (childrenSpacing[i] as number);
    if (shiftAmount === 0) continue;
    const before = spacingBefore(t, overhangs, i, guard);
    // Spacing evenly would add too much room: keep the spacing as it is.
    if (before + shiftAmount > 10 * SIBLING_SPACING) return;
    // The next child has less room after the shift.
    if (i + 1 < children.length) {
      childrenSpacing[i + 1] = (childrenSpacing[i + 1] as number) - shiftAmount;
    }
  }
  // 2. Space all siblings with the widest gap.
  for (let i = 1; i < children.length; i++) {
    guard.step();
    const shiftAmount = maxSpacing - (childrenSpacing[i] as number);
    if (shiftAmount > 0) shiftSubtreeHorizontally(children[i] as Tree, shiftAmount, guard);
  }
}

/** Go's `totalChildrenSpacing`: the gaps between `t`'s children, summed. */
function totalChildrenSpacing(t: Tree, guard: WorkGuard): number {
  const children = t.children;
  let spacing = 0.0;
  for (let i = 1; i < children.length; i++) {
    guard.step();
    const current = (children[i] as Tree).node;
    const prior = (children[i - 1] as Tree).node;
    spacing += requireTopLeft(current).x - (requireTopLeft(prior).x + prior.width);
  }
  return spacing;
}

/**
 * Go's `spacingBefore`: the least room between child `childIndex` and the child before it, on
 * every level of their descendants.
 */
function spacingBefore(
  t: Tree,
  overhangs: Overhangs,
  childIndex: number,
  guard: WorkGuard
): number {
  const rights = levelRights(t.children[childIndex - 1] as Tree, overhangs, guard);
  const lefts = levelLefts(t.children[childIndex] as Tree, overhangs, guard);
  let minSpace = (lefts[0] as number) - (rights[0] as number);
  for (let level = 1; level < lefts.length && level < rights.length; level++) {
    guard.step();
    minSpace = Math.min(minSpace, (lefts[level] as number) - (rights[level] as number));
  }
  return minSpace;
}

/** Go's `levelLefts`: the leftmost x of each level of `t`'s descendants. */
function levelLefts(t: Tree, overhangs: Overhangs, guard: WorkGuard): number[] {
  const levels = levelsByDepth(t, guard);
  const lefts: number[] = [];
  for (let level = 0; level < levels.size; level++) {
    const first = levels.get(level)?.[0];
    const topLeft = first?.node.topLeft;
    if (first === undefined || topLeft === undefined) {
      throw treePreprocessBadState('tree placement encountered an incomplete level');
    }
    guard.step();
    lefts.push(topLeft.x - overhangOf(overhangs, first).left);
  }
  return lefts;
}

/** Go's `levelRights`: the rightmost x of each level of `t`'s descendants. */
function levelRights(t: Tree, overhangs: Overhangs, guard: WorkGuard): number[] {
  const levels = levelsByDepth(t, guard);
  const rights: number[] = [];
  for (let level = 0; level < levels.size; level++) {
    const members = levels.get(level) ?? [];
    const last = members[members.length - 1];
    if (last === undefined) {
      throw treePreprocessBadState('tree placement encountered an empty level');
    }
    const topLeft = last.node.topLeft;
    if (topLeft === undefined) {
      throw treePreprocessBadState('tree placement encountered an incomplete level');
    }
    guard.step();
    rights.push(topLeft.x + last.node.width + overhangOf(overhangs, last).right);
  }
  return rights;
}
