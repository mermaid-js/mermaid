// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/optimization_guard.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/optimization_guard.go (d2 411e9ce52):
// how the optimizer moves a node with its descendants and rolls a move back,
// `optimizerDescendants`, `optimizerMoveNodeAbs`, `optimizerSwapPositions`,
// `captureOptimizerNodePositions`, `optimizerLeaf` and `withOptimizerLeavesSwapped`.
// cspell:ignore unpositioned

import type { Graph } from '../layoutgraph/graph.ts';
import { isClusterVessel, isContainerNode } from '../layoutgraph/node-geometry.ts';
import { translate } from '../layoutgraph/node-overlap.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { OptimizationWorkGuard } from '../limits/optimization.ts';
import { MAX_ENGINE_NODES } from '../limits/work.ts';
import { restoreNodePositions, snapshotPointer } from './types.ts';
import type { NodePositionSnapshot } from './types.ts';

function positionSnapshot(node: Node): NodePositionSnapshot {
  return { node, topLeft: snapshotPointer(node.topLeft) };
}

/** Part of Go's `optimizerDescendants`: pushes `nodes` backwards within the node limit. */
function pushBoundedBackwards(
  nodes: readonly Node[],
  kind: string,
  guard: OptimizationWorkGuard,
  push: (child: Node) => void
): void {
  if (nodes.length > MAX_ENGINE_NODES) {
    throw new Error(
      `TALA ${guard.location} ${kind} child references exceed node limit ${MAX_ENGINE_NODES}`
    );
  }
  for (let i = nodes.length - 1; i >= 0; i--) push(nodes[i] as Node);
}

/** Pushes the children of `parent` (sequence, cluster, then container members) backwards. */
function pushChildren(
  g: Graph,
  parent: Node | undefined,
  guard: OptimizationWorkGuard,
  push: (child: Node) => void
): void {
  const sequence = parent === undefined ? undefined : g.sequences.get(parent);
  if (sequence !== undefined) pushBoundedBackwards(sequence.nodes, 'sequence', guard, push);
  const cluster =
    parent !== undefined && isClusterVessel(parent) ? g.clusters.get(parent) : undefined;
  if (cluster !== undefined) pushBoundedBackwards(cluster.nodes, 'cluster', guard, push);
  if (parent === undefined || isContainerNode(parent)) {
    pushBoundedBackwards(g.containers.get(parent) ?? [], 'container', guard, push);
  }
}

/**
 * Go's `optimizerDescendants`: the nodes that move with `node` (its sequence, cluster and
 * container members, recursively), depth first.
 */
export function optimizerDescendants(node: Node | undefined, guard: OptimizationWorkGuard): Node[] {
  const g = node?.graph;
  if (node === undefined || g === undefined) {
    throw new Error(`TALA ${guard.location} movement requires a node with a graph`);
  }
  const seen = new Set<Node>([node]);
  const stack: Node[] = [];
  const push = (child: Node | undefined): void => {
    guard.step();
    if (child === undefined) throw new Error(`TALA ${guard.location} found a nil descendant`);
    if (seen.has(child)) return;
    if (seen.size >= MAX_ENGINE_NODES) {
      throw new Error(`TALA ${guard.location} descendant count exceeds limit ${MAX_ENGINE_NODES}`);
    }
    seen.add(child);
    stack.push(child);
  };
  pushChildren(g, node, guard, push);
  const descendants: Node[] = [];
  while (stack.length > 0) {
    guard.step();
    const current = stack.pop() as Node;
    descendants.push(current);
    pushChildren(g, current, guard, push);
  }
  return descendants;
}

/** Go's `optimizerMoveNodeAbs`: moves `node`'s top-left to (x, y), with its descendants. */
export function optimizerMoveNodeAbs(
  node: Node | undefined,
  x: number,
  y: number,
  guard: OptimizationWorkGuard
): void {
  const topLeft = node?.topLeft;
  if (node === undefined || topLeft === undefined) {
    throw new Error(`TALA ${guard.location} cannot move an unpositioned node`);
  }
  if (topLeft.x === x && topLeft.y === y) {
    guard.step();
    return;
  }
  // A leaf moves alone: nothing to walk or snapshot.
  if (optimizerLeaf(node)) {
    translate(node, x - topLeft.x, y - topLeft.y);
    return;
  }
  const descendants = optimizerDescendants(node, guard);
  const snapshots: NodePositionSnapshot[] = [positionSnapshot(node)];
  let complete = false;
  try {
    for (const child of descendants) {
      guard.step();
      if (child.topLeft === undefined) {
        throw new Error(`TALA ${guard.location} cannot move an unpositioned descendant`);
      }
      snapshots.push(positionSnapshot(child));
    }
    const dx = x - topLeft.x;
    const dy = y - topLeft.y;
    translate(node, dx, dy);
    for (const child of descendants) {
      guard.step();
      translate(child, dx, dy);
    }
    complete = true;
  } finally {
    if (!complete) restoreNodePositions(snapshots);
  }
}

/** Go's `optimizerSwapPositions`: swaps the top-lefts of two nodes, with their descendants. */
export function optimizerSwapPositions(
  nodeA: Node | undefined,
  nodeB: Node | undefined,
  guard: OptimizationWorkGuard
): void {
  const a = nodeA?.topLeft;
  const b = nodeB?.topLeft;
  if (nodeA === undefined || nodeB === undefined || a === undefined || b === undefined) {
    throw new Error(`TALA ${guard.location} cannot swap unpositioned nodes`);
  }
  const snapshots = captureOptimizerNodePositions([nodeA, nodeB], guard);
  let complete = false;
  try {
    const ax = a.x;
    const ay = a.y;
    optimizerMoveNodeAbs(nodeA, b.x, b.y, guard);
    optimizerMoveNodeAbs(nodeB, ax, ay, guard);
    complete = true;
  } finally {
    if (!complete) restoreNodePositions(snapshots);
  }
}

/**
 * Go's `captureOptimizerNodePositions`: the positions of `nodes` and their descendants, each
 * node once, one step per snapshot.
 */
export function captureOptimizerNodePositions(
  nodes: readonly Node[],
  guard: OptimizationWorkGuard
): NodePositionSnapshot[] {
  if (nodes.length <= 2 && nodes.every((node) => optimizerLeaf(node))) {
    return captureLeafPositions(nodes, guard);
  }
  if (nodes.length === 1) return captureSubtreePositions(nodes[0] as Node, guard);
  return captureDistinctPositions(nodes, guard);
}

/** Part of Go's `captureOptimizerNodePositions`: up to two leaves, each once. */
function captureLeafPositions(
  nodes: readonly Node[],
  guard: OptimizationWorkGuard
): NodePositionSnapshot[] {
  const snapshots: NodePositionSnapshot[] = [];
  for (const node of nodes) {
    if (snapshots.some((snapshot) => snapshot.node === node)) continue;
    guard.step();
    snapshots.push(positionSnapshot(node));
  }
  return snapshots;
}

/** Part of Go's `captureOptimizerNodePositions`: one node and its descendants. */
function captureSubtreePositions(root: Node, guard: OptimizationWorkGuard): NodePositionSnapshot[] {
  const descendants = optimizerDescendants(root, guard);
  const snapshots: NodePositionSnapshot[] = [];
  for (let i = 0; i < descendants.length + 1; i++) {
    guard.step();
    snapshots.push(positionSnapshot(i > 0 ? (descendants[i - 1] as Node) : root));
  }
  return snapshots;
}

/** Part of Go's `captureOptimizerNodePositions`: several nodes and their descendants, each once. */
function captureDistinctPositions(
  nodes: readonly Node[],
  guard: OptimizationWorkGuard
): NodePositionSnapshot[] {
  const seen = new Set<Node>();
  const snapshots: NodePositionSnapshot[] = [];
  for (const node of nodes) {
    const all = [node, ...optimizerDescendants(node, guard)];
    for (const current of all) {
      if (seen.has(current)) continue;
      if (seen.size >= MAX_ENGINE_NODES) {
        throw new Error(
          `TALA ${guard.location} position snapshot exceeds node limit ${MAX_ENGINE_NODES}`
        );
      }
      guard.step();
      seen.add(current);
      snapshots.push(positionSnapshot(current));
    }
  }
  return snapshots;
}

/**
 * Go's `optimizerLeaf`: a node that moves alone (no container children, cluster or sequence
 * members).
 */
export function optimizerLeaf(node: Node | undefined): boolean {
  const g = node?.graph;
  return (
    node !== undefined &&
    g !== undefined &&
    !isContainerNode(node) &&
    !isClusterVessel(node) &&
    g.sequences.get(node) === undefined
  );
}

/**
 * Go's `withOptimizerLeavesSwapped`: runs `fn` with two leaves' positions swapped, then puts
 * them back. One step per distinct leaf for the snapshot, the same again for the capture's
 * replayed work, and the moves' own steps.
 */
export function withOptimizerLeavesSwapped(
  nodeA: Node,
  nodeB: Node,
  guard: OptimizationWorkGuard,
  fn: () => void
): void {
  const snapshots: NodePositionSnapshot[] = [];
  for (const node of [nodeA, nodeB]) {
    if (snapshots.length === 1 && snapshots[0]?.node === node) continue;
    guard.step();
    snapshots.push(positionSnapshot(node));
  }
  try {
    const a = nodeA.topLeft;
    const b = nodeB.topLeft;
    if (a === undefined || b === undefined) {
      throw new Error(`TALA ${guard.location} cannot swap unpositioned nodes`);
    }
    snapshots.forEach(() => guard.step());
    const ax = a.x;
    const ay = a.y;
    optimizerMoveNodeAbs(nodeA, b.x, b.y, guard);
    optimizerMoveNodeAbs(nodeB, ax, ay, guard);
    fn();
  } finally {
    restoreNodePositions(snapshots);
  }
}
