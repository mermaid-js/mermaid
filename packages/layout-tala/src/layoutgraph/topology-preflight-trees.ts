// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/topology_preflight.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/topology_preflight.go
// (d2 411e9ce52): the tree checks of `validateEngineGraphWith`: child links, parent links, the
// ownership of the installed forest, a root's placement parent and the `NodeToTree` aliases.

import { MAX_ENGINE_TREE_DEPTH } from '../limits/work.ts';
import type { Graph } from './graph.ts';
import type { Node } from './node.ts';
import { TopologyError } from './topology-preflight-errors.ts';
import type { Tree } from './tree.ts';
import type { WorkStepper } from './work.ts';

const UNSEEN = 0;
const OPEN = 1;
const DONE = 2;

const depthError = (): TopologyError =>
  new TopologyError(`TALA engine tree depth exceeds limit ${MAX_ENGINE_TREE_DEPTH}`);

interface TreeFrame {
  readonly tree: Tree;
  index: number;
}

/** The height of a tree whose children are all closed, checked against the depth limit. */
function closedHeight(tree: Tree, treeHeight: ReadonlyMap<Tree, number>): number {
  let height = 1;
  for (const child of tree.children) {
    const childHeight = (treeHeight.get(child) ?? 0) + 1;
    if (childHeight > height) height = childHeight;
  }
  if (height > MAX_ENGINE_TREE_DEPTH) throw depthError();
  return height;
}

/** The stack loop of Go's child-link walk, from one tree no earlier walk has seen. */
function walkTreeChildLinks(
  start: Tree,
  treeColor: Map<Tree, number>,
  treeHeight: Map<Tree, number>,
  guard: WorkStepper
): void {
  treeColor.set(start, OPEN);
  const stack: TreeFrame[] = [{ tree: start, index: 0 }];
  for (let frame = stack.at(-1); frame !== undefined; frame = stack.at(-1)) {
    const child = frame.tree.children[frame.index];
    if (child === undefined) {
      treeHeight.set(frame.tree, closedHeight(frame.tree, treeHeight));
      treeColor.set(frame.tree, DONE);
      stack.pop();
      continue;
    }
    frame.index++;
    guard.step();
    const color = treeColor.get(child) ?? UNSEEN;
    if (color === OPEN) throw new TopologyError('TALA engine tree child cycle detected');
    if (color !== UNSEEN) continue;
    treeColor.set(child, OPEN);
    stack.push({ tree: child, index: 0 });
  }
}

/** Go's walk of the child links: no cycle, and no tree deeper than the limit. */
function validateTreeChildLinks(trees: readonly Tree[], guard: WorkStepper): void {
  const treeColor = new Map<Tree, number>();
  const treeHeight = new Map<Tree, number>();
  for (const start of trees) {
    if ((treeColor.get(start) ?? UNSEEN) !== UNSEEN) continue;
    walkTreeChildLinks(start, treeColor, treeHeight, guard);
  }
}

/** The end of Go's parent-link walk: the depth of each tree on the path, from the top down. */
function settleTreeParentDepths(
  path: readonly Tree[],
  above: number,
  parentDepth: Map<Tree, number>,
  parentState: Map<Tree, number>
): void {
  let depth = above;
  for (let i = path.length - 1; i >= 0; i--) {
    const p = path[i] as Tree;
    depth++;
    if (depth > MAX_ENGINE_TREE_DEPTH) throw depthError();
    parentDepth.set(p, depth);
    parentState.set(p, DONE);
  }
}

/** Go's walk of the parent links, which may be stale where the child links are not. */
function validateTreeParentLinks(trees: readonly Tree[], guard: WorkStepper): void {
  const parentState = new Map<Tree, number>();
  const parentDepth = new Map<Tree, number>();
  for (const start of trees) {
    if (parentState.get(start) === DONE) continue;
    const path: Tree[] = [];
    let current: Tree | undefined = start;
    while (current !== undefined && (parentState.get(current) ?? UNSEEN) === UNSEEN) {
      guard.step();
      parentState.set(current, OPEN);
      path.push(current);
      current = current.parent;
    }
    if (current !== undefined && parentState.get(current) === OPEN) {
      throw new TopologyError('TALA engine tree parent cycle detected');
    }
    const above = current === undefined ? 0 : (parentDepth.get(current) ?? 0);
    settleTreeParentDepths(path, above, parentDepth, parentState);
  }
}

/** The installed forest: each tree's owner (none for a root) and the tree of each node. */
interface Forest {
  readonly ownedTrees: Map<Tree, Tree | undefined>;
  readonly treeByNode: Map<Node, Tree>;
}

interface TreeOwnershipFrame {
  readonly tree: Tree;
  readonly parent: Tree | undefined;
}

/** Takes `frame.tree` into the forest, or throws Go's error for a second owner. */
function ownTree(forest: Forest, frame: TreeOwnershipFrame): void {
  const { tree, parent } = frame;
  if (forest.ownedTrees.has(tree)) {
    if (parent === undefined) {
      throw new TopologyError('TALA engine tree is listed as more than one root');
    }
    if (forest.ownedTrees.get(tree) === parent) {
      throw new TopologyError('TALA engine tree is repeated under one parent');
    }
    throw new TopologyError('TALA engine tree is shared by multiple parents');
  }
  forest.ownedTrees.set(tree, parent);
  const existing = forest.treeByNode.get(tree.node);
  if (existing !== undefined && existing !== tree) {
    throw new TopologyError(`TALA engine node ${String(tree.node.id)} is owned by multiple trees`);
  }
  forest.treeByNode.set(tree.node, tree);
}

/** Takes `root` and every tree under it into the forest; one unit per tree. */
function ownSubtree(forest: Forest, root: Tree, guard: WorkStepper): void {
  const stack: TreeOwnershipFrame[] = [{ tree: root, parent: undefined }];
  for (let frame = stack.pop(); frame !== undefined; frame = stack.pop()) {
    guard.step();
    ownTree(forest, frame);
    const { tree } = frame;
    for (let i = tree.children.length - 1; i >= 0; i--) {
      const child = tree.children[i] as Tree;
      if (child.parent !== tree) {
        throw new TopologyError('TALA engine tree child has an inconsistent parent');
      }
      stack.push({ tree: child, parent: tree });
    }
  }
}

/**
 * Go's forest walk: every tree under `graph.trees` has one owning root or parent, each node
 * has one tree, and each child's parent link is its owner. The inventory keeps each tree
 * once, so without this walk a small DAG of shared subtrees would grow without bound when it
 * is written out as a value tree.
 */
function validateTreeOwnership(graph: Graph, guard: WorkStepper): Forest {
  const forest: Forest = { ownedTrees: new Map(), treeByNode: new Map() };
  for (const roots of graph.trees.values()) {
    for (const root of roots) ownSubtree(forest, root, guard);
  }
  return forest;
}

/** The body of Go's root loop: one root's parent, if it has one; one unit per sibling. */
function validateRootPlacementParent(
  root: Tree,
  ownedTrees: ReadonlyMap<Tree, Tree | undefined>,
  guard: WorkStepper
): void {
  if (root.parent === undefined) return;
  if (ownedTrees.has(root.parent)) {
    throw new TopologyError('TALA engine tree root also has an installed parent');
  }
  let occurrences = 0;
  for (const child of root.parent.children) {
    guard.step();
    if (child === root) occurrences++;
  }
  if (occurrences !== 1) {
    throw new TopologyError('TALA engine tree root has an inconsistent placement parent');
  }
}

/**
 * Go's check of a root with a parent. Tree placement hangs an installed root under a wrapper
 * that is not in `graph.trees`; the wrapper must list the root once. An installed parent
 * would give the root two places in the forest.
 */
function validateRootPlacementParents(
  graph: Graph,
  ownedTrees: ReadonlyMap<Tree, Tree | undefined>,
  guard: WorkStepper
): void {
  for (const roots of graph.trees.values()) {
    for (const root of roots) validateRootPlacementParent(root, ownedTrees, guard);
  }
}

/**
 * Go's check of `NodeToTree`, which a new graph may leave empty. Beside an installed forest
 * it is the exact inverse of each tree's node.
 */
function validateNodeToTree(graph: Graph, forest: Forest): void {
  const { ownedTrees, treeByNode } = forest;
  for (const [node, tree] of graph.nodeToTree) {
    if (tree.node !== node) {
      throw new TopologyError('TALA engine node-to-tree alias does not match the tree node');
    }
    if (ownedTrees.size > 0 && !ownedTrees.has(tree)) {
      throw new TopologyError(
        'TALA engine node-to-tree alias references a tree outside the installed forest'
      );
    }
  }
  if (graph.nodeToTree.size === 0 || ownedTrees.size === 0) return;
  if (graph.nodeToTree.size !== treeByNode.size) {
    throw new TopologyError('TALA engine node-to-tree aliases do not cover the installed forest');
  }
  for (const [node, tree] of treeByNode) {
    if (graph.nodeToTree.get(node) !== tree) {
      throw new TopologyError('TALA engine node-to-tree aliases do not match the installed forest');
    }
  }
}

/**
 * The tree checks of Go's `validateEngineGraphWith`, in Go's order. `trees` is the inventory's
 * tree queue: every tree the graph's tree maps reach. One unit per link walked.
 */
export function validateTreeTopology(
  graph: Graph,
  trees: readonly Tree[],
  guard: WorkStepper
): void {
  validateTreeChildLinks(trees, guard);
  validateTreeParentLinks(trees, guard);
  const forest = validateTreeOwnership(graph, guard);
  validateRootPlacementParents(graph, forest.ownedTrees, guard);
  validateNodeToTree(graph, forest);
}
