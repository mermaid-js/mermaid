// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/optimization_guard.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/optimization_guard.go (d2 411e9ce52):
// the neighbours the optimizer places a node by, `optimizerOrderedNears`,
// `appendBoundedOptimizerNodes`, `appendOptimizerTreeNears`, `optimizerAdjacents` and
// `optimizerAdjacentsInto`. Go borrows the abduction flags from a pool; the port allocates them.

import { isActiveCluster } from '../layoutgraph/cluster.ts';
import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { adjacent, isClusterVessel } from '../layoutgraph/node-geometry.ts';
import { sentinelNode } from '../layoutgraph/node-routing.ts';
import { sortNodesById } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { MAX_TOPOLOGY_REFERENCES } from '../layoutgraph/structure-limits.ts';
import { isActiveSequence } from '../layoutgraph/sequence.ts';
import type { Tree } from '../layoutgraph/tree.ts';
import type { OptimizationWorkGuard } from '../limits/optimization.ts';
import { MAX_ENGINE_EDGES, MAX_ENGINE_NODES } from '../limits/work.ts';
import { optimizerIsDescendantOf, optimizerTreeRoot } from './optimization-guard-ancestry.ts';

/** Go's `optimizerOrderedNears`: the node's nears by id, one step each and a sort charge. */
export function optimizerOrderedNears(
  node: Node | undefined,
  guard: OptimizationWorkGuard
): Node[] {
  if (node === undefined) {
    throw new Error(`TALA ${guard.location} cannot order nears for a nil node`);
  }
  if (node.nears.size > MAX_ENGINE_NODES) {
    throw new Error(`TALA ${guard.location} near count exceeds limit ${MAX_ENGINE_NODES}`);
  }
  const nears: Node[] = [];
  for (const near of node.nears) {
    guard.step();
    nears.push(near);
  }
  guard.addSort(nears.length);
  sortNodesById(nears);
  return nears;
}

/** Go's `appendBoundedOptimizerNodes`: appends `src` to `dst` within the reference limit. */
export function appendBoundedOptimizerNodes(
  dst: Node[],
  src: readonly Node[],
  guard: OptimizationWorkGuard
): Node[] {
  if (dst.length > MAX_TOPOLOGY_REFERENCES - src.length) {
    throw new Error(
      `TALA ${guard.location} optimizer node references exceed limit ${MAX_TOPOLOGY_REFERENCES}`
    );
  }
  for (const node of src) dst.push(node);
  return dst;
}

function pushTreeChild(
  child: Tree,
  stack: Tree[],
  seen: Set<Tree>,
  guard: OptimizationWorkGuard
): void {
  guard.step();
  if (seen.has(child)) {
    throw new Error(`TALA ${guard.location} found a cycle or shared child in a tree`);
  }
  if (seen.size >= MAX_ENGINE_NODES) {
    throw new Error(`TALA ${guard.location} tree exceeds node limit ${MAX_ENGINE_NODES}`);
  }
  seen.add(child);
  stack.push(child);
}

function pushTreeChildren(
  current: Tree,
  stack: Tree[],
  seen: Set<Tree>,
  guard: OptimizationWorkGuard
): void {
  if (current.children.length > MAX_ENGINE_NODES) {
    throw new Error(
      `TALA ${guard.location} tree child references exceed limit ${MAX_ENGINE_NODES}`
    );
  }
  for (let i = current.children.length - 1; i >= 0; i--) {
    pushTreeChild(current.children[i] as Tree, stack, seen, guard);
  }
}

/** Go's `appendOptimizerTreeNears`: the ordered nears of every node of `tree`, depth first. */
export function appendOptimizerTreeNears(
  dst: Node[],
  tree: Tree | undefined,
  guard: OptimizationWorkGuard
): Node[] {
  let nears = dst;
  if (tree === undefined) return nears;
  const stack: Tree[] = [tree];
  const seen = new Set<Tree>([tree]);
  while (stack.length > 0) {
    guard.step();
    const current = stack.pop() as Tree;
    nears = appendBoundedOptimizerNodes(nears, optimizerOrderedNears(current.node, guard), guard);
    pushTreeChildren(current, stack, seen, guard);
  }
  return nears;
}

/** Go's `optimizerAdjacents`. */
export function optimizerAdjacents(
  node: Node | undefined,
  edgeAbductions: readonly EdgeAbduction[] | undefined,
  guard: OptimizationWorkGuard
): Node[] {
  return optimizerAdjacentsInto(node, edgeAbductions, guard, undefined);
}

/**
 * Go's `optimizerAdjacentsInto`: the positioned neighbours of `node` over its edges (an abducted
 * edge's original end instead of its current one), else its usable nears, else the nears of its
 * cluster, sequence and tree members. With a `buffer`, the result is that array, emptied first.
 */
export function optimizerAdjacentsInto(
  node: Node | undefined,
  edgeAbductions: readonly EdgeAbduction[] | undefined,
  guard: OptimizationWorkGuard,
  buffer: Node[] | undefined
): Node[] {
  const graph = node?.graph;
  if (node === undefined || graph === undefined) {
    throw new Error(`TALA ${guard.location} adjacency lookup requires a node with a graph`);
  }
  const abductions = edgeAbductions ?? [];
  if (node.edges.length > MAX_ENGINE_EDGES || abductions.length > MAX_ENGINE_EDGES) {
    throw new Error(
      `TALA ${guard.location} adjacency inputs exceed edge limit ${MAX_ENGINE_EDGES}`
    );
  }
  const adjacents = buffer ?? [];
  adjacents.splice(0);
  if (edgeAdjacents(node, abductions, guard, adjacents)) return adjacents;
  if (nearAdjacents(node, graph, guard, adjacents)) return adjacents;
  memberNearAdjacents(node, graph, guard, adjacents);
  return adjacents;
}

/**
 * Part of Go's `optimizerAdjacentsInto`: the original end of the first unused abduction of the
 * edge between `node` and `adjacentNode`, marking it used, else `adjacentNode`.
 */
function abductedEnd(
  node: Node,
  adjacentNode: Node,
  edgeAbductions: readonly EdgeAbduction[],
  usedEdgeAbductions: boolean[],
  guard: OptimizationWorkGuard
): Node {
  for (const [i, edgeAbduction] of edgeAbductions.entries()) {
    guard.step();
    if (usedEdgeAbductions[i] === true) continue;
    if (
      edgeAbduction.currentFrom === node &&
      edgeAbduction.currentTo === adjacentNode &&
      edgeAbduction.originallyTo !== undefined
    ) {
      usedEdgeAbductions[i] = true;
      return edgeAbduction.originallyTo;
    }
    if (
      edgeAbduction.currentFrom === adjacentNode &&
      edgeAbduction.currentTo === node &&
      edgeAbduction.originallyFrom !== undefined
    ) {
      usedEdgeAbductions[i] = true;
      return edgeAbduction.originallyFrom;
    }
  }
  return adjacentNode;
}

/** The first part of `optimizerAdjacentsInto`: the neighbours over edges; whether there are any. */
function edgeAdjacents(
  node: Node,
  edgeAbductions: readonly EdgeAbduction[],
  guard: OptimizationWorkGuard,
  adjacents: Node[]
): boolean {
  const usedEdgeAbductions = new Array<boolean>(edgeAbductions.length).fill(false);
  for (const edge of node.edges) {
    guard.step();
    if (edge.from !== node && edge.to !== node) {
      throw new Error(
        `TALA ${guard.location} found a malformed incident edge on ${String(node.id)}`
      );
    }
    const adjacentNode = adjacent(node, edge);
    if (adjacentNode.topLeft === undefined) continue;
    const addNode = abductedEnd(node, adjacentNode, edgeAbductions, usedEdgeAbductions, guard);
    adjacents.push(addNode);
  }
  return adjacents.length !== 0;
}

/** A near as the optimizer sees it: its active vessel, or its tree's sentinel. */
function nearStandIn(near: Node, graph: Graph, guard: OptimizationWorkGuard): Node {
  let addNode = near;
  const { cluster, sequence } = near;
  if (cluster !== undefined && isActiveCluster(cluster)) {
    addNode = cluster.vessel;
  } else if (sequence !== undefined && isActiveSequence(sequence)) {
    addNode = sequence.vessel;
  }
  const tree = graph.nodeToTree.get(addNode);
  if (tree !== undefined) {
    const root = optimizerTreeRoot(tree, guard);
    if (root?.sentinelEdge === undefined) {
      throw new Error(`TALA ${guard.location} found a tree without a sentinel`);
    }
    addNode = sentinelNode(root);
  }
  return addNode;
}

/** The second part of `optimizerAdjacentsInto`: the nears inside the node's container, if any. */
function nearAdjacents(
  node: Node,
  graph: Graph,
  guard: OptimizationWorkGuard,
  adjacents: Node[]
): boolean {
  for (const orderedNear of optimizerOrderedNears(node, guard)) {
    const near = nearStandIn(orderedNear, graph, guard);
    if (near.topLeft === undefined) continue;
    if (optimizerIsDescendantOf(near, node.container, guard)) adjacents.push(near);
  }
  return adjacents.length !== 0;
}

function appendMemberOrderedNears(
  nears: Node[],
  members: readonly Node[],
  guard: OptimizationWorkGuard
): Node[] {
  let out = nears;
  for (const member of members) {
    guard.step();
    out = appendBoundedOptimizerNodes(out, optimizerOrderedNears(member, guard), guard);
  }
  return out;
}

function appendClusterMemberNears(
  nears: Node[],
  node: Node,
  graph: Graph,
  guard: OptimizationWorkGuard
): Node[] {
  if (!isClusterVessel(node)) return nears;
  const cluster = graph.clusters.get(node);
  if (cluster === undefined) {
    throw new Error(`TALA ${guard.location} found a cluster vessel without a cluster`);
  }
  return appendMemberOrderedNears(nears, cluster.nodes, guard);
}

function appendTreeMemberNears(
  nears: Node[],
  node: Node,
  graph: Graph,
  guard: OptimizationWorkGuard
): Node[] {
  const trees = graph.trees.get(node) ?? [];
  if (trees.length > MAX_ENGINE_NODES) {
    throw new Error(`TALA ${guard.location} tree roots exceed node limit ${MAX_ENGINE_NODES}`);
  }
  let out = nears;
  for (const tree of trees) out = appendOptimizerTreeNears(out, tree, guard);
  return out;
}

function appendStandInAdjacents(
  nears: readonly Node[],
  graph: Graph,
  guard: OptimizationWorkGuard,
  adjacents: Node[]
): void {
  for (const near of nears) {
    guard.step();
    const addNode = nearStandIn(near, graph, guard);
    if (addNode.topLeft !== undefined) adjacents.push(addNode);
  }
}

/** The last part of `optimizerAdjacentsInto`: the nears of the node's members. */
function memberNearAdjacents(
  node: Node,
  graph: Graph,
  guard: OptimizationWorkGuard,
  adjacents: Node[]
): void {
  let nears = appendClusterMemberNears([], node, graph, guard);
  const sequence = graph.sequences.get(node);
  if (sequence !== undefined) nears = appendMemberOrderedNears(nears, sequence.nodes, guard);
  nears = appendTreeMemberNears(nears, node, graph, guard);
  appendStandInAdjacents(nears, graph, guard, adjacents);
}
