// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/trees/preprocess_helpers.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/trees/preprocess_helpers.go (d2 411e9ce52):
// what tree placement calls of the preprocessing helpers: `treePreprocessBadState`,
// `dominantTreeEdgeDirection`, `removeTreeChild`, `addTreeChild`, `treeSize`,
// `treeDescendants`, `rootsByTreeDirection`, `reconnectTreeGuarded` and
// `isIsolatedTreeGuarded` (#1471), and the rest of the file (#1469): `treeContainerRDFSOrder`,
// `treeFringeNodes`, `filterTerminalTrees`, `countTreeDirections`, `candidateTreeRoots`,
// `treeEndOfLine`, `reverseTreeChain`, `treeBranches`, `removeNodeFromGraph`,
// `removeEdgeFromNode`, `disconnectTreeEdge`, `removeNodeFromContainer` and
// `buildNodeToTreeGuarded`.

import { InvariantError } from '../invariant/errors.ts';
import { addNodeToContainer, addNodeUnchecked } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { adjacent, isClusterVessel, isContainerNode } from '../layoutgraph/node-geometry.ts';
import { addEdgeToNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { buildNodeToTree } from '../layoutgraph/tree.ts';
import type { Tree } from '../layoutgraph/tree.ts';
import type { WorkGuard } from '../limits/work.ts';
import { BIDIRECTIONAL, INWARDS, OUTWARDS, treeEdgeDirection, UNDIRECTED } from './types.ts';
import type { TreeEdgeDirection } from './types.ts';

/** Go's `treePreprocessBadState`: an invariant error. Go formats the reason with `Errorf`. */
export function treePreprocessBadState(reason: string): InvariantError {
  return new InvariantError(reason);
}

/**
 * Go's `dominantTreeEdgeDirection`: the direction of the first directed sentinel edge in a
 * depth-first walk from `root` (or from its children), else the root's own direction.
 */
export function dominantTreeEdgeDirection(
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
export function removeTreeChild(parent: Tree, child: Tree, guard: WorkGuard): void {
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

/** Pops the next tree of a walk, one unit, and rejects a tree the walk has already seen. */
function takeNextTree(stack: Tree[], seen: Set<Tree>, guard: WorkGuard): Tree {
  guard.step();
  const current = stack.pop() as Tree;
  if (seen.has(current)) {
    throw treePreprocessBadState('tree preprocessing encountered a repeated tree node');
  }
  seen.add(current);
  return current;
}

/** Go's `treeSize`: the number of trees in `root`, root included. */
export function treeSize(root: Tree | undefined, guard: WorkGuard): number {
  if (root === undefined) throw treePreprocessBadState('tree preprocessing cannot size a nil tree');
  const stack: Tree[] = [root];
  const seen = new Set<Tree>();
  let size = 0;
  while (stack.length > 0) {
    const current = takeNextTree(stack, seen, guard);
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
    const current = takeNextTree(stack, seen, guard);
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

/** A step of `treeContainerRdfsOrder`: visit `node`, or emit it after its descendants. */
interface RdfsTask {
  node: Node;
  emit: boolean;
}

/** The cluster vessel part of `treeContainerRdfsOrder`: its members that are containers. */
function pushClusterContainers(
  graph: Graph,
  vessel: Node,
  stack: RdfsTask[],
  guard: WorkGuard
): void {
  const cluster = graph.clusters.get(vessel);
  if (cluster === undefined) {
    throw treePreprocessBadState(`cluster vessel ${String(vessel.id)} has no cluster record`);
  }
  for (const clusterNode of cluster.nodes) {
    guard.step();
    if (isContainerNode(clusterNode)) stack.push({ node: clusterNode, emit: false });
  }
}

/**
 * Go's `treeContainerRDFSOrder`: the containers under `root`, each after its descendants, the
 * bounded iterative form of `containerRDFSOrder`. A cluster vessel's member containers count
 * as its children.
 */
export function treeContainerRdfsOrder(
  graph: Graph,
  root: Node | undefined,
  guard: WorkGuard
): Node[] {
  if (root !== undefined && !isContainerNode(root)) return [];
  const stack: RdfsTask[] = [];
  for (const child of graph.containers.get(root) ?? []) {
    guard.step();
    stack.push({ node: child, emit: false });
  }
  const order: Node[] = [];
  while (stack.length > 0) {
    guard.step();
    const current = stack.pop() as RdfsTask;
    if (current.emit) {
      order.push(current.node);
      continue;
    }
    if (isContainerNode(current.node)) {
      stack.push({ node: current.node, emit: true });
      for (const child of graph.containers.get(current.node) ?? []) {
        guard.step();
        stack.push({ node: child, emit: false });
      }
      continue;
    }
    // Not reached in the pipeline: PreprocessClusters runs after PreprocessTrees, so no cluster
    // vessel exists yet.
    if (isClusterVessel(current.node)) pushClusterContainers(graph, current.node, stack, guard);
  }
  return order;
}

/** Go's `treeFringeNodes`: the nodes with one edge, whose neighbour is in `nodes` too. */
export function treeFringeNodes(nodes: readonly Node[], guard: WorkGuard): Node[] {
  const inSet = new Set<Node>();
  for (const node of nodes) {
    guard.step();
    inSet.add(node);
  }
  const fringeNodes: Node[] = [];
  for (const node of nodes) {
    guard.step();
    if (node.edges.length !== 1) continue;
    const edge = node.edges[0] as Edge;
    if (edge.from !== node && edge.to !== node) {
      throw treePreprocessBadState(`node ${String(node.id)} contains a non-incident fringe edge`);
    }
    if (inSet.has(adjacent(node, edge))) fringeNodes.push(node);
  }
  return fringeNodes;
}

/** Go's `filterTerminalTrees`: the trees whose node is not terminal. */
export function filterTerminalTrees(
  trees: readonly Tree[],
  terminals: ReadonlySet<Node>,
  guard: WorkGuard
): Tree[] {
  const filtered: Tree[] = [];
  for (const tree of trees) {
    guard.step();
    if (!terminals.has(tree.node)) filtered.push(tree);
  }
  return filtered;
}

/** Go's `countTreeDirections`: how many of `trees` have each dominant direction. */
export function countTreeDirections(
  trees: readonly Tree[],
  guard: WorkGuard
): Map<TreeEdgeDirection, number> {
  const directionCounts = new Map<TreeEdgeDirection, number>();
  for (const tree of trees) {
    guard.step();
    const direction = dominantTreeEdgeDirection(tree, true, guard);
    directionCounts.set(direction, (directionCounts.get(direction) ?? 0) + 1);
  }
  return directionCounts;
}

/**
 * Go's `candidateTreeRoots`: the roots whose directions let one of them be the root of a
 * single merged tree.
 */
export function candidateTreeRoots(roots: readonly Tree[], guard: WorkGuard): Tree[] {
  const byDirection = new Map<TreeEdgeDirection, Tree[]>();
  for (const root of roots) {
    guard.step();
    const direction = dominantTreeEdgeDirection(root, false, guard);
    const list = byDirection.get(direction);
    if (list === undefined) byDirection.set(direction, [root]);
    else list.push(root);
  }
  const of = (direction: TreeEdgeDirection): Tree[] => byDirection.get(direction) ?? [];
  const nOutwards = of(OUTWARDS).length;
  const nInwards = of(INWARDS).length;
  const nBidirectional = of(BIDIRECTIONAL).length;
  const nUndirected = of(UNDIRECTED).length;
  const candidates: Tree[] = [];
  const appendRoots = (values: readonly Tree[]): void => {
    for (const value of values) {
      guard.step();
      candidates.push(value);
    }
  };
  if (nOutwards === 1 && 1 + nInwards + nUndirected === roots.length) appendRoots(of(OUTWARDS));
  if (nInwards === 1 && 1 + nOutwards + nUndirected === roots.length) appendRoots(of(INWARDS));
  if (nUndirected > 0 && nOutwards > 1 && nUndirected + nOutwards === roots.length) {
    appendRoots(of(UNDIRECTED));
  }
  if (nUndirected > 0 && nInwards > 1 && nUndirected + nInwards === roots.length) {
    appendRoots(of(UNDIRECTED));
  }
  if (nBidirectional + nUndirected === roots.length) {
    appendRoots(of(BIDIRECTIONAL));
    appendRoots(of(UNDIRECTED));
  }
  return candidates;
}

/**
 * The walk `treeEndOfLine` and `treeBranches` share: down the chain that starts at `root`, one
 * unit per tree, to its last tree (`end`) or to a tree with several children (`branches`).
 */
function walkChain(root: Tree, guard: WorkGuard): { end: Tree | undefined; branches: boolean } {
  const seen = new Set<Tree>();
  let current = root;
  for (;;) {
    guard.step();
    if (seen.has(current)) {
      throw treePreprocessBadState('tree preprocessing encountered a tree cycle');
    }
    seen.add(current);
    if (current.children.length === 0) return { end: current, branches: false };
    if (current.children.length !== 1) return { end: undefined, branches: true };
    current = current.children[0] as Tree;
  }
}

/**
 * Go's `treeEndOfLine`: the last tree of the chain that starts at `root`, or `undefined` where
 * the chain branches.
 */
export function treeEndOfLine(root: Tree, guard: WorkGuard): Tree | undefined {
  return walkChain(root, guard).end;
}

/**
 * Go's `reverseTreeChain`: turns the chain that starts at `root` around, each tree taking the
 * sentinel edge of the child it had.
 */
export function reverseTreeChain(root: Tree | undefined, guard: WorkGuard): void {
  if (root === undefined)
    throw treePreprocessBadState('tree preprocessing cannot reverse a nil tree');
  const chain: Tree[] = [root];
  const seen = new Set<Tree>();
  let current = root;
  while (current.children.length > 0) {
    guard.step();
    if (current.children.length !== 1) {
      throw treePreprocessBadState('tree preprocessing attempted to reverse a branching tree');
    }
    if (seen.has(current))
      throw treePreprocessBadState('tree preprocessing encountered a tree cycle');
    seen.add(current);
    const next = current.children[0] as Tree;
    current.sentinelEdge = next.sentinelEdge;
    next.sentinelEdge = undefined;
    removeTreeChild(current, next, guard);
    chain.push(next);
    current = next;
  }
  for (let i = chain.length - 1; i > 0; i--) {
    addTreeChild(chain[i], chain[i - 1], guard);
  }
}

/** Go's `treeBranches`: whether the chain that starts at `root` reaches a tree with two children. */
export function treeBranches(root: Tree, guard: WorkGuard): boolean {
  return walkChain(root, guard).branches;
}

/** Go's `removeNodeFromGraph`: a new node list without `node`. */
export function removeNodeFromGraph(node: Node, graph: Graph, guard: WorkGuard): void {
  if (graph.nodes.length === 0) {
    throw treePreprocessBadState(`node ${String(node.id)} is missing from the graph`);
  }
  const newNodes: Node[] = [];
  let found = false;
  for (const current of graph.nodes) {
    guard.step();
    if (current === node) {
      found = true;
      continue;
    }
    newNodes.push(current);
  }
  if (!found) throw treePreprocessBadState(`node ${String(node.id)} is missing from the graph`);
  graph.nodes = newNodes;
}

/** Go's `removeEdgeFromNode`: takes the first occurrence of `edge` out of the node's list. */
function removeEdgeFromNode(node: Node, edge: Edge, guard: WorkGuard): void {
  for (let i = 0; i < node.edges.length; i++) {
    guard.step();
    if (node.edges[i] === edge) {
      node.edges.splice(i, 1);
      return;
    }
  }
  throw treePreprocessBadState(`edge ${String(edge.id)} is missing from node ${String(node.id)}`);
}

/** Go's `disconnectTreeEdge`: takes `edge` out of both its nodes and out of the graph. */
export function disconnectTreeEdge(graph: Graph, edge: Edge | undefined, guard: WorkGuard): void {
  if (edge === undefined) {
    throw treePreprocessBadState('tree preprocessing cannot disconnect an incomplete edge');
  }
  removeEdgeFromNode(edge.from, edge, guard);
  if (edge.to !== edge.from) {
    removeEdgeFromNode(edge.to, edge, guard);
  } else {
    // Disconnect historically calls removeEdge for each endpoint even on a self-loop.
    // Preserve the second removal only when a duplicate exists.
    for (const current of edge.to.edges) {
      guard.step();
      if (current === edge) {
        removeEdgeFromNode(edge.to, edge, guard);
        break;
      }
    }
  }
  const newEdges: Edge[] = [];
  let found = false;
  for (const current of graph.edges) {
    guard.step();
    if (current === edge) {
      found = true;
      continue;
    }
    newEdges.push(current);
  }
  if (!found) throw treePreprocessBadState(`edge ${String(edge.id)} is missing from the graph`);
  graph.edges = newEdges;
}

/** Go's `removeNodeFromContainer`: a new child list of `container` without `node`. */
export function removeNodeFromContainer(
  graph: Graph,
  container: Node | undefined,
  node: Node,
  guard: WorkGuard
): void {
  const filtered: Node[] = [];
  let found = false;
  for (const current of graph.containers.get(container) ?? []) {
    guard.step();
    if (current === node) {
      found = true;
      continue;
    }
    filtered.push(current);
  }
  if (!found) {
    throw treePreprocessBadState(`node ${String(node.id)} is missing from its tree container`);
  }
  graph.containers.set(container, filtered);
}

/** Go's `buildNodeToTreeGuarded`: `graph.nodeToTree` from `graph.trees`. */
export function buildNodeToTreeGuarded(graph: Graph, guard: WorkGuard): void {
  graph.nodeToTree = buildNodeToTree(graph.trees, guard);
}
