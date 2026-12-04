// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/tree.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/tree.go and tree_access.go
// (d2 411e9ce52): the tree record, `NewTree` and `buildNodeToTreeGuarded`. Finding and placing
// trees comes with #1469.

import { InvariantError } from '../invariant/errors.ts';
import type { Orientation } from '../geo/orientation.ts';
import type { Edge } from './edge.ts';
import type { Node } from './node.ts';
import { sortNodesById } from './node.ts';
import type { WorkStepper } from './work.ts';

/** Go's `layoutgraph.Tree`: a node of a subgraph without cycles, pruned and placed as a tree. */
export interface Tree {
  node: Node;
  parent: Tree | undefined;
  children: Tree[];
  /** The edge that joins this tree to its parent, or its root to the sentinel. */
  sentinelEdge: Edge | undefined;
  orientation: Orientation;
}

/** Go's `NewTree`. Go's zero orientation is `TopLeft` (0). */
export function newTree(node: Node): Tree {
  return { node, parent: undefined, children: [], sentinelEdge: undefined, orientation: 0 };
}

/**
 * Go's `(*Graph).buildNodeToTreeGuarded`: the tree of every node in `trees`, walked from each
 * sentinel in id order. A node in two trees keeps the last one walked.
 */
export function buildNodeToTree(
  trees: ReadonlyMap<Node | undefined, Tree[]>,
  guard: WorkStepper
): Map<Node, Tree> {
  const nodeToTree = new Map<Node, Tree>();
  const order = [...trees.keys()];
  for (const _ of order) guard.step();
  sortNodesById(order);
  for (const rootSentinel of order) {
    guard.step();
    for (const root of trees.get(rootSentinel) ?? []) walkTree(root, nodeToTree, guard);
  }
  return nodeToTree;
}

function walkTree(root: Tree, nodeToTree: Map<Node, Tree>, guard: WorkStepper): void {
  const queue = [root];
  const seen = new Set<Tree>();
  // The loop reaches the trees it appends: an array's iterator reads its length each step.
  for (const current of queue) {
    guard.step();
    if (seen.has(current)) {
      throw new InvariantError('tree preprocessing encountered a repeated tree node');
    }
    seen.add(current);
    nodeToTree.set(current.node, current);
    for (const child of current.children) {
      guard.step();
      queue.push(child);
    }
  }
}
