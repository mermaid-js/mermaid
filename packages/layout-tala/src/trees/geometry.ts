// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/trees/geometry.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/trees/geometry.go (d2 411e9ce52): the
// constants, the walks and moves of a tree (`levelsByDepth`, `offsetSubtree`,
// `shiftSubtreeHorizontally`, `treePlacementDescendants`, `moveTreeNodeWithChildren`,
// `moveTreeNodeAbsWithChildren`), the orientation transforms (`swapDimensions`, `flip`,
// `setOrientation`), `childrenCenterX`, `centerAlignChildren` and `validateBottomOrientation`.
// `layoutTree` and its spacing are in geometry-layout.ts, `positionEdgeLabels` in
// geometry-labels.ts.
//
// Go's `guard.Check()` and `guard.Finish()` only poll the context, which the port does not
// have, so they are gone.

import type { Orientation } from '../geo/orientation.ts';
import { round } from '../go-math/index.ts';
import { InvariantError } from '../invariant/errors.ts';
import { TREE_PARENT_SPACING } from '../layoutgraph/geometry-policy.ts';
import { isClusterVessel, isContainerNode } from '../layoutgraph/node-geometry.ts';
import { translate } from '../layoutgraph/node-overlap.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { Tree } from '../layoutgraph/tree.ts';
import type { WorkGuard } from '../limits/work.ts';
import { pushTreesBackward, treePreprocessBadState } from './preprocess-helpers.ts';
import { requireTopLeft } from './types.ts';

/** Go's `siblingSpacing`: the gap between two trees on one rank. */
export const SIBLING_SPACING = 50.0;
/** Go's `directionPenalty`: what an orientation against the container's direction costs. */
export const DIRECTION_PENALTY = 2 * TREE_PARENT_SPACING;

/** Go's `levelsByDepth`: the trees of each depth below `t`, breadth first (`t` is depth 0). */
export function levelsByDepth(t: Tree | undefined, guard: WorkGuard): Map<number, Tree[]> {
  if (t === undefined) throw treePreprocessBadState('tree placement cannot traverse a nil tree');
  const queue: { tree: Tree; level: number }[] = [{ tree: t, level: 0 }];
  const seen = new Set<Tree>();
  const treeLevels = new Map<number, Tree[]>();
  // The loop reaches the entries it appends: an array's iterator reads its length each step.
  for (const current of queue) {
    guard.step();
    if (seen.has(current.tree)) {
      throw treePreprocessBadState('tree placement encountered a repeated tree node');
    }
    seen.add(current.tree);
    const level = treeLevels.get(current.level);
    if (level === undefined) treeLevels.set(current.level, [current.tree]);
    else level.push(current.tree);
    for (const child of current.tree.children) {
      guard.step();
      queue.push({ tree: child, level: current.level + 1 });
    }
  }
  return treeLevels;
}

/** Go's `shiftSubtreeHorizontally`. */
export function shiftSubtreeHorizontally(t: Tree, delta: number, guard: WorkGuard): void {
  offsetSubtree(t, delta, 0, guard);
}

/** Go's `childrenCenterX`: the mean of the children's centre x. */
export function childrenCenterX(t: Tree, guard: WorkGuard): number {
  if (t.children.length === 0) {
    throw treePreprocessBadState('tree placement cannot center a leaf');
  }
  let centerX = 0.0;
  for (const child of t.children) {
    guard.step();
    const topLeft = child.node.topLeft;
    if (topLeft === undefined) {
      throw treePreprocessBadState('tree placement encountered an incomplete child');
    }
    centerX += topLeft.x + child.node.width / 2;
  }
  centerX /= t.children.length;
  return centerX;
}

/** Go's `centerAlignChildren`: moves the root's children so that they centre on the root. */
export function centerAlignChildren(t: Tree, guard: WorkGuard): void {
  const childrenCenter = childrenCenterX(t, guard);
  const xOffset = round(requireTopLeft(t.node).x + t.node.width / 2 - childrenCenter);
  for (const child of t.children) {
    guard.step();
    offsetSubtree(child, xOffset, 0, guard);
  }
}

/**
 * Go's `treePlacementDescendants`: the guarded `Graph.AllDescendantNodes` of tree placement.
 * The push order is that helper's, so both move nodes in the same order.
 */
function treePlacementDescendants(node: Node | undefined, guard: WorkGuard): Node[] {
  const graph = node?.graph;
  if (node === undefined || graph === undefined) {
    throw treePreprocessBadState('tree placement cannot move a node without graph ownership');
  }
  const seen = new Set<Node>([node]);
  const stack: Node[] = [];
  const pushChildren = (parent: Node): void => {
    const sequence = graph.sequences.get(parent);
    if (sequence !== undefined) pushNodesBackward(stack, sequence.nodes, guard);
    if (isClusterVessel(parent)) {
      const cluster = graph.clusters.get(parent);
      if (cluster !== undefined) pushNodesBackward(stack, cluster.nodes, guard);
    }
    if (isContainerNode(parent)) {
      pushNodesBackward(stack, graph.containers.get(parent) ?? [], guard);
    }
  };
  pushChildren(node);
  const descendants: Node[] = [];
  while (stack.length > 0) {
    guard.step();
    const current = stack.pop();
    if (current === undefined) {
      throw treePreprocessBadState('tree placement encountered a nil graph descendant');
    }
    if (seen.has(current)) continue;
    seen.add(current);
    descendants.push(current);
    pushChildren(current);
  }
  return descendants;
}

function pushNodesBackward(stack: Node[], nodes: readonly Node[], guard: WorkGuard): void {
  for (let i = nodes.length - 1; i >= 0; i--) {
    guard.step();
    stack.push(nodes[i] as Node);
  }
}

/** Go's `moveTreeNodeWithChildren`: moves `node` and every node inside it. */
function moveTreeNodeWithChildren(
  node: Node | undefined,
  dx: number,
  dy: number,
  guard: WorkGuard
): void {
  if (node?.topLeft === undefined) {
    throw treePreprocessBadState('tree placement cannot move an incomplete node');
  }
  if (dx === 0 && dy === 0) return;
  const descendants = treePlacementDescendants(node, guard);
  guard.step();
  translate(node, dx, dy);
  for (const descendant of descendants) {
    guard.step();
    if (descendant.topLeft === undefined) {
      throw treePreprocessBadState('tree placement encountered a descendant without a position');
    }
    translate(descendant, dx, dy);
  }
}

/** Go's `moveTreeNodeAbsWithChildren`: moves `node` to (`x`, `y`) with every node inside it. */
export function moveTreeNodeAbsWithChildren(
  node: Node | undefined,
  x: number,
  y: number,
  guard: WorkGuard
): void {
  const topLeft = node?.topLeft;
  if (node === undefined || topLeft === undefined) {
    throw treePreprocessBadState('tree placement cannot move an incomplete node');
  }
  if (topLeft.x === x && topLeft.y === y) return;
  moveTreeNodeWithChildren(node, x - topLeft.x, y - topLeft.y, guard);
}

/**
 * Walks `t` depth first, as Go's stack walks do: each tree once, its children pushed backward.
 * `requirePosition` adds Go's check that the tree's node is placed.
 */
function walkSubtree(
  t: Tree,
  guard: WorkGuard,
  requirePosition: boolean,
  visit: (current: Tree) => void
): void {
  const stack: Tree[] = [t];
  const seen = new Set<Tree>();
  while (stack.length > 0) {
    guard.step();
    const current = stack.pop() as Tree;
    if (requirePosition && current.node.topLeft === undefined) {
      throw treePreprocessBadState('tree placement encountered an incomplete tree');
    }
    if (seen.has(current)) {
      throw treePreprocessBadState('tree placement encountered a repeated tree node');
    }
    seen.add(current);
    visit(current);
    pushTreesBackward(stack, current.children, guard);
  }
}

/** Go's `offsetSubtree`: moves every node of `t` by (`xOffset`, `yOffset`). */
export function offsetSubtree(t: Tree, xOffset: number, yOffset: number, guard: WorkGuard): void {
  walkSubtree(t, guard, false, (current) => {
    moveTreeNodeWithChildren(current.node, xOffset, yOffset, guard);
  });
}

/**
 * Go's `swapDimensions`: swaps x and y, and width and height, of every node of `t`, so that the
 * code that lays a tree out to the bottom can lay it out to the right.
 */
export function swapDimensions(t: Tree, guard: WorkGuard): void {
  walkSubtree(t, guard, true, (current) => {
    const node = current.node;
    const topLeft = requireTopLeft(node);
    moveTreeNodeAbsWithChildren(node, topLeft.y, topLeft.x, guard);
    const width = node.width;
    node.width = node.height;
    node.height = width;
  });
}

/** Go's `flip`: mirrors every node of `t` through the origin, keeping its size. */
export function flip(t: Tree, guard: WorkGuard): void {
  walkSubtree(t, guard, true, (current) => {
    const node = current.node;
    const topLeft = requireTopLeft(node);
    moveTreeNodeAbsWithChildren(node, -(topLeft.x + node.width), -(topLeft.y + node.height), guard);
  });
}

/** Go's `setOrientation`: sets the orientation of every tree of `t`. */
export function setOrientation(t: Tree, o: Orientation, guard: WorkGuard): void {
  walkSubtree(t, guard, false, (current) => {
    current.orientation = o;
  });
}

/** Go's `validateBottomOrientation`: every node of `t` is below its parent. */
export function validateBottomOrientation(t: Tree, guard: WorkGuard): void {
  walkSubtree(t, guard, true, (current) => {
    const parent = current.parent;
    if (parent === undefined) return;
    const parentTopLeft = parent.node.topLeft;
    if (parentTopLeft === undefined) {
      throw treePreprocessBadState('tree placement encountered an incomplete parent');
    }
    if (requireTopLeft(current.node).y < parentTopLeft.y + parent.node.height) {
      throw new InvariantError(`tree node ${String(current.node.id)} is not in Bottom orientation`);
    }
  });
}
