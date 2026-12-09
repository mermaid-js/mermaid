// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/trees/layout.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/trees/layout.go (d2 411e9ce52): the extraction
// half of `PreprocessTrees`: `extractTreesInContainer`, `extractTrees` and `handleTreeSubgraph`.
// Go's `extractTreesInContainer` is one function; it is split into the steps below, each
// charging the same work units in the same order.

import type { Arrowhead } from '../layoutgraph/edge-style.ts';
import { addNodeUnchecked } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { forcesHierarchy } from '../layoutgraph/hierarchy-access.ts';
import type { Node } from '../layoutgraph/node.ts';
import { adjacent, isContainerNode, isTable } from '../layoutgraph/node-geometry.ts';
import { arrowheadTo } from '../layoutgraph/node-placement-access.ts';
import { reachableNodesContext } from '../layoutgraph/node-reachability.ts';
import { newTree } from '../layoutgraph/tree.ts';
import type { Tree } from '../layoutgraph/tree.ts';
import type { WorkGuard } from '../limits/work.ts';
import {
  addTreeChild,
  candidateTreeRoots,
  countTreeDirections,
  disconnectTreeEdge,
  filterTerminalTrees,
  removeNodeFromContainer,
  removeNodeFromGraph,
  reverseTreeChain,
  treeContainerRdfsOrder,
  treeEndOfLine,
  treeFringeNodes,
  treePreprocessBadState,
} from './preprocess-helpers.ts';
import { treeEdgeDirection, UNDIRECTED } from './types.ts';

/** The state of `extractTreesInContainer`, which Go keeps in local variables. */
interface Extraction {
  graph: Graph;
  container: Node | undefined;
  /** `g.Containers[container]` as it was at the start: removals make new lists. */
  containerNodes: readonly Node[];
  nodeToTree: Map<Node, Tree>;
  /** Terminal node: tree never reaches here, but roots can connect to graph here. */
  isTerminal: Set<Node>;
  /** Sentinel node: the node that a tree root is connected to. */
  sentinelToTreeRoots: Map<Node, Tree[]>;
  sentinelToArrowheads: Map<Node, Set<Arrowhead>>;
  guard: WorkGuard;
}

/** The first part of Go's `extractTreesInContainer`: a tree record for each node. */
function newExtraction(graph: Graph, container: Node | undefined, guard: WorkGuard): Extraction {
  const containerNodes = graph.containers.get(container) ?? [];
  const nodeToTree = new Map<Node, Tree>();
  const tables: Node[] = [];
  for (const node of containerNodes) {
    guard.step();
    if (isTable(node)) tables.push(node);
    nodeToTree.set(node, newTree(node));
  }
  const x: Extraction = {
    graph,
    container,
    containerNodes,
    nodeToTree,
    isTerminal: new Set(),
    sentinelToTreeRoots: new Map(),
    sentinelToArrowheads: new Map(),
    guard,
  };
  markTerminals(x, tables);
  return x;
}

/** Marks the nodes that no tree may contain. */
function markTerminals(x: Extraction, tables: readonly Node[]): void {
  const { graph, guard, isTerminal } = x;
  // Column ports use the regular placement path. A table in another component of this
  // container does not constrain a disconnected tree.
  const inScope = (node: Node): boolean => x.nodeToTree.get(node) !== undefined;
  for (const table of tables) {
    guard.step();
    if (isTerminal.has(table)) continue;
    const options = { includeContainers: false, includeNears: true, traverseTrees: false };
    const connected = reachableNodesContext(table, inScope, options, undefined, guard);
    for (const node of connected) {
      guard.step();
      isTerminal.add(node);
    }
  }
  // Mark all containers as terminal so they aren't in trees.
  for (const container of graph.containers.keys()) {
    guard.step();
    if (container !== undefined) isTerminal.add(container);
  }
  for (const vessel of graph.sequences.keys()) {
    guard.step();
    isTerminal.add(vessel);
  }
  // A node with Nears is not put in a tree, since placement works with either, not both.
  for (const n of graph.nodes) {
    guard.step();
    if (n.nears.size > 0 || n.fixedTopLeft !== undefined) isTerminal.add(n);
  }
}

/**
 * Go's `extractTreesInContainer`: prunes the trees of `container` from `graph` and returns the
 * roots of each, by the node they hang from.
 */
function extractTreesInContainer(
  graph: Graph,
  container: Node | undefined,
  guard: WorkGuard
): Map<Node, Tree[]> {
  const x = newExtraction(graph, container, guard);
  while (pruneFringe(x)) {
    // Each round takes the current fringe off the graph, which can make new fringe nodes.
  }
  return collectRoots(x);
}

/** One round of the loop of Go's `extractTreesInContainer`: whether it pruned anything. */
function pruneFringe(x: Extraction): boolean {
  const { graph, container, guard } = x;
  const fringeNodes: Node[] = [];
  for (const fn of treeFringeNodes(x.containerNodes, guard)) {
    guard.step();
    if (!x.isTerminal.has(fn)) fringeNodes.push(fn);
  }
  if (fringeNodes.length === 0) return false;
  for (const fn of fringeNodes) {
    guard.step();
    // fn can be terminal if it is the sentinel of another fringe node in this set whose
    // incoming edge directions do not match the sentinel edge.
    if (!x.isTerminal.has(fn)) visitFringeNode(x, fn);
  }
  for (const fn of fringeNodes) {
    guard.step();
    if (x.isTerminal.has(fn)) continue;
    removeNodeFromGraph(fn, graph, guard);
    disconnectTreeEdge(graph, (x.nodeToTree.get(fn) as Tree).sentinelEdge, guard);
    removeNodeFromContainer(graph, container, fn, guard);
  }
  return true;
}

/** One fringe node of Go's `extractTreesInContainer`: makes it a root of its sentinel. */
function visitFringeNode(x: Extraction, fn: Node): void {
  const { isTerminal } = x;
  const edge = fn.edges[0];
  if (fn.edges.length !== 1 || edge === undefined) {
    throw treePreprocessBadState(`fringe node ${String(fn.id)} has invalid degree`);
  }
  const sentinelNode = adjacent(fn, edge);
  // With a pair of fringe nodes remaining, the first becomes terminal; otherwise both would
  // have their tree nodes as children of each other.
  const sentinelEdge = sentinelNode.edges[0];
  if (
    sentinelNode.edges.length === 1 &&
    sentinelEdge !== undefined &&
    adjacent(sentinelNode, sentinelEdge) === fn &&
    !isTerminal.has(sentinelNode)
  ) {
    isTerminal.add(fn);
    return;
  }
  const tree = x.nodeToTree.get(fn);
  if (tree === undefined) {
    throw treePreprocessBadState(`fringe node ${String(fn.id)} has no tree record`);
  }
  tree.sentinelEdge = edge;
  if (!x.sentinelToTreeRoots.has(sentinelNode)) {
    x.sentinelToTreeRoots.set(sentinelNode, []);
    x.sentinelToArrowheads.set(sentinelNode, new Set());
  }
  (x.sentinelToTreeRoots.get(sentinelNode) as Tree[]).push(tree);
  (x.sentinelToArrowheads.get(sentinelNode) as Set<Arrowhead>).add(arrowheadTo(edge, sentinelNode));
  const treeRoots = x.sentinelToTreeRoots.get(fn);
  if (treeRoots !== undefined) mergeRootsBelow(x, fn, tree, sentinelNode, treeRoots);
}

/** Merges the roots hanging from the fringe node `fn` into its tree, or makes `fn` terminal. */
function mergeRootsBelow(
  x: Extraction,
  fn: Node,
  tree: Tree,
  sentinelNode: Node,
  allRoots: readonly Tree[]
): void {
  const { guard } = x;
  // The roots may hold a terminal node if a root was marked from another direction.
  const treeRoots = filterTerminalTrees(allRoots, x.isTerminal, guard);
  // Go's guard. No graph found reaches it: a root below a fringe node that turns terminal later
  // is also never one of its sentinel's roots.
  if (treeRoots.length === 0) return;
  const directionCounts = countTreeDirections(treeRoots, guard);
  // The fringe node is terminal if it has incoming edges with more than one direction or
  // several different arrowheads.
  if (directionCounts.size > 1 || (x.sentinelToArrowheads.get(fn)?.size ?? 0) > 1) {
    x.isTerminal.add(fn);
    return;
  }
  for (const t of treeRoots) addTreeChild(tree, t, guard);
  const hasUndirected = directionCounts.has(UNDIRECTED);
  const sentinelEdgeDirection = treeEdgeDirection(
    fn,
    tree.sentinelEdge as NonNullable<Tree['sentinelEdge']>
  );
  const hasSentinelDirection = directionCounts.has(sentinelEdgeDirection);
  // The sentinel is terminal if the fringe node's incoming edges do not match the edge to it.
  // A directed edge merges with undirected ones, and an undirected edge with matching directed ones.
  const sentinelIsTerminal =
    !(hasUndirected || sentinelEdgeDirection === UNDIRECTED) && !hasSentinelDirection;
  if (sentinelIsTerminal) x.isTerminal.add(sentinelNode);
}

/** The last part of Go's `extractTreesInContainer`: the roots by the nodes left in the graph. */
function collectRoots(x: Extraction): Map<Node, Tree[]> {
  const { graph, guard } = x;
  const terminalNodeToTreeRoots = new Map<Node, Tree[]>();
  // Only the nodes left in the graph count: sentinelToTreeRoots can hold nodes that are in trees.
  for (const node of graph.nodes) {
    guard.step();
    const treeRoots = x.sentinelToTreeRoots.get(node);
    if (treeRoots === undefined) continue;
    const filteredRoots = filterTerminalTrees(treeRoots, x.isTerminal, guard);
    if (filteredRoots.length === 0) continue;
    // A sequence sentinel stays as it is, since it cannot be inside the tree.
    if (graph.sequences.has(node)) {
      terminalNodeToTreeRoots.set(node, filteredRoots);
    } else {
      const [rootSentinel, roots] = handleTreeSubgraph(
        graph,
        node,
        x.container,
        filteredRoots,
        guard
      );
      terminalNodeToTreeRoots.set(rootSentinel, roots);
    }
  }
  return terminalNodeToTreeRoots;
}

/**
 * Go's `extractTrees`: extracts the trees of the base graph and of every container, the
 * containers in reverse depth-first order.
 */
export function extractTrees(graph: Graph, guard: WorkGuard): Map<Node, Tree[]> {
  const terminalNodeToTreeRoots = new Map<Node, Tree[]>();
  const containerOrder: (Node | undefined)[] = treeContainerRdfsOrder(graph, undefined, guard);
  containerOrder.push(undefined);
  // Check the endpoints once even when there are no leaves and no adjacency lookup is needed.
  for (const _ of graph.edges) guard.step();
  for (const container of containerOrder) {
    guard.step();
    // A tree sentinel would make the entire connected component ineligible for the layered
    // placement requested on this container.
    if (forcesHierarchy(graph, container)) continue;
    for (const [rootSentinel, roots] of extractTreesInContainer(graph, container, guard)) {
      guard.step();
      terminalNodeToTreeRoots.set(rootSentinel, roots);
    }
  }
  return terminalNodeToTreeRoots;
}

/** Whether `handleTreeSubgraph` must leave the roots of `rootSentinel` as they are. */
function keepsRoots(rootSentinel: Node, roots: readonly Tree[], guard: WorkGuard): boolean {
  // With connections left after extraction it is not a subgraph, and with at most one root
  // there are no parts to merge.
  if (!(rootSentinel.edges.length === 0 && roots.length > 1)) return true;
  // A fixed junction must stay in the placement graph when its branches are restored.
  if (isContainerNode(rootSentinel) || rootSentinel.fixedTopLeft !== undefined) return true;
  // Keep the movable end of a near relationship available when its peer has a fixed position
  // and cannot follow a reconstructed branch.
  let nearFixedNode = false;
  for (const near of rootSentinel.nears) {
    guard.step();
    nearFixedNode = nearFixedNode || near.fixedTopLeft !== undefined;
  }
  return nearFixedNode;
}

/**
 * Go's `handleTreeSubgraph`: merges tree parts that share an internal root sentinel. Entire
 * tree subgraphs can produce several parts, because extraction assumes every tree is attached
 * to a non-tree core.
 */
export function handleTreeSubgraph(
  graph: Graph,
  rootSentinel: Node,
  container: Node | undefined,
  roots: Tree[],
  guard: WorkGuard
): [Node, Tree[]] {
  if (keepsRoots(rootSentinel, roots, guard)) return [rootSentinel, roots];
  // Each root can only lead to the root of a merged tree if the directions are valid for a
  // tree: with one root via an outward edge and two via inward edges, only the outward one can.
  let newRootSentinel: Node | undefined;
  let newTreeRoot: Tree | undefined;
  for (const candidateRoot of candidateTreeRoots(roots, guard)) {
    guard.step();
    // If the root tree is a line, then it can be the merged tree root.
    const newRoot = treeEndOfLine(candidateRoot, guard);
    if (newRoot === undefined) continue;
    // The other roots join as children of a new Tree for rootSentinel.
    const jointNode = newTree(rootSentinel);
    for (const otherRoot of roots) {
      guard.step();
      if (otherRoot !== newRoot) addTreeChild(jointNode, otherRoot, guard);
    }
    // Reversing the chain overwrites the root's sentinel edge, so record it beforehand.
    const edgeToRootSentinel = candidateRoot.sentinelEdge;
    reverseTreeChain(candidateRoot, guard);
    // Connect the node and the flipped chain together.
    addTreeChild(candidateRoot, jointNode, guard);
    jointNode.sentinelEdge = edgeToRootSentinel;
    newRootSentinel = newRoot.node;
    newTreeRoot = newRoot.children[0] as Tree;
    newTreeRoot.parent = undefined;
    break;
  }
  if (newRootSentinel === undefined || newTreeRoot === undefined) return [rootSentinel, roots];
  removeNodeFromGraph(rootSentinel, graph, guard);
  addNodeUnchecked(graph, newRootSentinel);
  guard.step();
  const filtered: Node[] = [];
  for (const n of graph.containers.get(container) ?? []) {
    guard.step();
    if (n !== rootSentinel) filtered.push(n);
  }
  filtered.push(newRootSentinel);
  graph.containers.set(container, filtered);
  return [newRootSentinel, [newTreeRoot]];
}
