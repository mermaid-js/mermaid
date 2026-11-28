// Ported from d2 d2layouts/d2talalayout/internal/trees/preprocess_helpers.go (d2 411e9ce52):
// what tree placement calls of the preprocessing helpers: `treePreprocessBadState`,
// `dominantTreeEdgeDirection`, `removeTreeChild`, `addTreeChild`, `treeSize`,
// `treeDescendants`, `rootsByTreeDirection`, `reconnectTreeGuarded` and
// `isIsolatedTreeGuarded`. The rest of the file comes with `PreprocessTrees` (#1469).

import { InvariantError } from '../invariant/errors.ts';
import { addNodeToContainer, addNodeUnchecked } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { isContainerNode } from '../layoutgraph/node-geometry.ts';
import { addEdgeToNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { Tree } from '../layoutgraph/tree.ts';
import type { WorkGuard } from '../limits/work.ts';
import { treeEdgeDirection, UNDIRECTED } from './types.ts';
import type { TreeEdgeDirection } from './types.ts';

/** Go's `treePreprocessBadState`: an invariant error. Go formats the reason with `Errorf`. */
export function treePreprocessBadState(reason: string): InvariantError {
  return new InvariantError(reason);
}

/**
 * Go's `dominantTreeEdgeDirection`: the direction of the first directed sentinel edge in a
 * depth-first walk from `root` (or from its children), else the root's own direction.
 */
function dominantTreeEdgeDirection(
  root: Tree | undefined,
  includeRoot: boolean,
  guard: WorkGuard
): TreeEdgeDirection {
  if (root?.node === undefined) {
    throw treePreprocessBadState('tree preprocessing encountered an incomplete tree');
  }
  if (root.sentinelEdge === undefined) {
    throw treePreprocessBadState(`tree node ${String(root.node.id)} has no sentinel edge`);
  }
  const stack: Tree[] = [];
  if (includeRoot) {
    stack.push(root);
  } else {
    pushTreesBackward(stack, root.children, guard);
  }
  const seen = new Set<Tree>();
  while (stack.length > 0) {
    guard.step();
    const current = stack.pop() as Tree;
    if (current.sentinelEdge === undefined) {
      throw treePreprocessBadState('tree preprocessing encountered an incomplete tree');
    }
    if (seen.has(current)) {
      throw treePreprocessBadState('tree preprocessing encountered a repeated tree node');
    }
    seen.add(current);
    const direction = treeEdgeDirection(current.node, current.sentinelEdge);
    if (direction !== UNDIRECTED) return direction;
    pushTreesBackward(stack, current.children, guard);
  }
  return treeEdgeDirection(root.node, root.sentinelEdge);
}

/** Go's `slices.Backward` push of a tree's children, one unit per child. */
export function pushTreesBackward(
  stack: Tree[],
  children: readonly Tree[],
  guard: WorkGuard
): void {
  for (let i = children.length - 1; i >= 0; i--) {
    guard.step();
    stack.push(children[i] as Tree);
  }
}

/** Go's `removeTreeChild`: a new child list without `child`. */
function removeTreeChild(parent: Tree, child: Tree, guard: WorkGuard): void {
  const filtered: Tree[] = [];
  for (const current of parent.children) {
    guard.step();
    if (current !== child) filtered.push(current);
  }
  parent.children = filtered;
}

/** Go's `addTreeChild`: moves `child` from its parent, if it has one, to `parent`. */
export function addTreeChild(
  parent: Tree | undefined,
  child: Tree | undefined,
  guard: WorkGuard
): void {
  if (parent === undefined || child === undefined) {
    throw treePreprocessBadState('tree preprocessing cannot connect a nil tree');
  }
  if (child.parent !== undefined) removeTreeChild(child.parent, child, guard);
  guard.step();
  child.parent = parent;
  parent.children.push(child);
}

/** Go's `treeSize`: the number of trees in `root`, root included. */
export function treeSize(root: Tree | undefined, guard: WorkGuard): number {
  if (root === undefined) throw treePreprocessBadState('tree preprocessing cannot size a nil tree');
  const stack: Tree[] = [root];
  const seen = new Set<Tree>();
  let size = 0;
  while (stack.length > 0) {
    guard.step();
    const current = stack.pop() as Tree;
    if (seen.has(current)) {
      throw treePreprocessBadState('tree preprocessing encountered a repeated tree node');
    }
    seen.add(current);
    size++;
    pushTreesBackward(stack, current.children, guard);
  }
  return size;
}

/** Go's `treeDescendants`: `Descendants` with the work charged and a repeat rejected. */
export function treeDescendants(root: Tree | undefined, guard: WorkGuard): Tree[] {
  if (root === undefined) {
    throw treePreprocessBadState('tree preprocessing cannot traverse a nil tree');
  }
  const descendants: Tree[] = [];
  const queue: Tree[] = [root];
  const seen = new Set<Tree>();
  // The loop reaches the trees it appends: an array's iterator reads its length each step.
  for (const current of queue) {
    guard.step();
    if (seen.has(current)) {
      throw treePreprocessBadState('tree preprocessing encountered a repeated tree node');
    }
    seen.add(current);
    for (const child of current.children) {
      guard.step();
      descendants.push(child);
      queue.push(child);
    }
  }
  return descendants;
}

/** Go's `rootsByTreeDirection`: the roots by their dominant direction, children only. */
export function rootsByTreeDirection(
  treeRoots: readonly Tree[],
  guard: WorkGuard
): Map<TreeEdgeDirection, Tree[]> {
  const rootsByDirection = new Map<TreeEdgeDirection, Tree[]>();
  for (const root of treeRoots) {
    guard.step();
    const direction = dominantTreeEdgeDirection(root, false, guard);
    const roots = rootsByDirection.get(direction);
    if (roots === undefined) rootsByDirection.set(direction, [root]);
    else roots.push(root);
  }
  return rootsByDirection;
}

/**
 * Go's `reconnectTreeGuarded`: puts every tree below `tree` back into `graph`, in `container`,
 * with its sentinel edge.
 */
export function reconnectTreeGuarded(
  graph: Graph,
  tree: Tree | undefined,
  container: Node | undefined,
  guard: WorkGuard
): void {
  if (tree === undefined) {
    throw treePreprocessBadState('tree preprocessing cannot reconnect a nil tree');
  }
  const stack: Tree[] = [tree];
  const seen = new Set<Tree>();
  while (stack.length > 0) {
    guard.step();
    const current = stack.pop() as Tree;
    if (seen.has(current)) {
      throw treePreprocessBadState('tree preprocessing encountered a repeated tree node');
    }
    seen.add(current);
    if (current.parent !== undefined) {
      const edge = current.sentinelEdge;
      if (edge === undefined) {
        throw treePreprocessBadState(
          `tree node ${String(current.node.id)} has no complete sentinel edge`
        );
      }
      addNodeUnchecked(graph, current.node);
      addNodeToContainer(graph, container, current.node);
      addEdgeToNode(edge.from, edge);
      addEdgeToNode(edge.to, edge);
      graph.edges.push(edge);
      guard.step();
    }
    pushTreesBackward(stack, current.children, guard);
  }
}

/**
 * Go's `isIsolatedTreeGuarded`: every edge of `node` is the sentinel edge of one of its tree
 * roots. A container is never isolated.
 */
export function isIsolatedTreeGuarded(
  graph: Graph,
  node: Node | undefined,
  guard: WorkGuard
): boolean {
  if (node === undefined) {
    throw treePreprocessBadState('tree preprocessing encountered a nil tree sentinel');
  }
  if (isContainerNode(node)) return false;
  const roots = graph.trees.get(node) ?? [];
  for (const edge of node.edges) {
    guard.step();
    let isToTree = false;
    for (const root of roots) {
      guard.step();
      if (edge === root.sentinelEdge) {
        isToTree = true;
        break;
      }
    }
    if (!isToTree) return false;
  }
  return true;
}
