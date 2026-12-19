// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/optimization_guard.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/optimization_guard.go (d2 411e9ce52):
// how the optimizer moves a node with its descendants and rolls a move back,
// `optimizerDescendants`, `optimizerMoveNodeAbs`, `optimizerSwapPositions`,
// `captureOptimizerNodePositions`, `optimizerLeaf` and `withOptimizerLeavesSwapped`.
// cspell:ignore unpositioned

import type { Point } from '../geo/point.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { isClusterVessel, isContainerNode } from '../layoutgraph/node-geometry.ts';
import { translate } from '../layoutgraph/node-overlap.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { OptimizationWorkGuard } from '../limits/optimization.ts';
import { MAX_ENGINE_NODES } from '../limits/work.ts';
import { restoreNodePositions, snapshotPointer } from './types.ts';
import type { NodePositionSnapshot } from './types.ts';

export function positionSnapshot(node: Node): NodePositionSnapshot {
  return { node, topLeft: snapshotPointer(node.topLeft) };
}

function pushDescendantChild(
  child: Node | undefined,
  guard: OptimizationWorkGuard,
  seen: Set<Node>,
  stack: Node[]
): void {
  guard.step();
  if (child === undefined) throw new Error(`TALA ${guard.location} found a nil descendant`);
  if (seen.has(child)) return;
  if (seen.size >= MAX_ENGINE_NODES) {
    throw new Error(`TALA ${guard.location} descendant count exceeds limit ${MAX_ENGINE_NODES}`);
  }
  seen.add(child);
  stack.push(child);
}

/** Part of Go's `optimizerDescendants`: pushes `nodes` backwards within the node limit. */
function pushBoundedBackwards(
  nodes: readonly Node[],
  kind: string,
  guard: OptimizationWorkGuard,
  seen: Set<Node>,
  stack: Node[]
): void {
  if (nodes.length > MAX_ENGINE_NODES) {
    throw new Error(
      `TALA ${guard.location} ${kind} child references exceed node limit ${MAX_ENGINE_NODES}`
    );
  }
  for (let i = nodes.length - 1; i >= 0; i--) {
    pushDescendantChild(nodes[i], guard, seen, stack);
  }
}

/** Pushes the children of `parent` (sequence, cluster, then container members) backwards. */
function pushChildren(
  g: Graph,
  parent: Node,
  guard: OptimizationWorkGuard,
  seen: Set<Node>,
  stack: Node[]
): void {
  const sequence = g.sequences.get(parent);
  if (sequence !== undefined) pushBoundedBackwards(sequence.nodes, 'sequence', guard, seen, stack);
  if (isClusterVessel(parent)) {
    const cluster = g.clusters.get(parent);
    if (cluster !== undefined) pushBoundedBackwards(cluster.nodes, 'cluster', guard, seen, stack);
  }
  if (isContainerNode(parent)) {
    pushBoundedBackwards(g.containers.get(parent) ?? [], 'container', guard, seen, stack);
  }
}

/**
 * Go's `optimizerDescendants`, populating caller-provided `seen` with `node` and its descendants.
 */
export function collectOptimizerDescendants(
  node: Node | undefined,
  guard: OptimizationWorkGuard,
  seen: Set<Node>
): Node[] {
  const g = node?.graph;
  if (node === undefined || g === undefined) {
    throw new Error(`TALA ${guard.location} movement requires a node with a graph`);
  }
  seen.add(node);
  const stack: Node[] = [];
  pushChildren(g, node, guard, seen, stack);
  const descendants: Node[] = [];
  while (stack.length > 0) {
    guard.step();
    const current = stack.pop() as Node;
    descendants.push(current);
    pushChildren(g, current, guard, seen, stack);
  }
  return descendants;
}

/**
 * Go's `optimizerDescendants`: the nodes that move with `node` (its sequence, cluster and
 * container members, recursively), depth first.
 */
export function optimizerDescendants(node: Node | undefined, guard: OptimizationWorkGuard): Node[] {
  return collectOptimizerDescendants(node, guard, new Set<Node>());
}

function descendantsFor(
  node: Node,
  guard: OptimizationWorkGuard,
  scratch?: { seen: Set<Node> }
): Node[] {
  const seen = new Set<Node>();
  if (scratch !== undefined && node.graph !== undefined) scratch.seen = seen;
  return collectOptimizerDescendants(node, guard, seen);
}

/** Snapshots `node` and `descendants`, translates all of them to `(x, y)`, and restores on error. */
function moveDescendantsAbs(
  node: Node,
  x: number,
  y: number,
  descendants: readonly Node[],
  guard: OptimizationWorkGuard
): void {
  const topLeft = node.topLeft as Point;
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

/** Go's `optimizerMoveNodeAbs`: moves `node`'s top-left to (x, y), with its descendants. */
export function optimizerMoveNodeAbs(
  node: Node | undefined,
  x: number,
  y: number,
  guard: OptimizationWorkGuard,
  scratch?: { seen: Set<Node> }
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
  moveDescendantsAbs(node, x, y, descendantsFor(node, guard, scratch), guard);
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
  guard: OptimizationWorkGuard,
  scratch?: { seen: Set<Node> }
): NodePositionSnapshot[] {
  if (nodes.length <= 2 && nodes.every((node) => optimizerLeaf(node))) {
    return captureLeafPositions(nodes, guard);
  }
  if (nodes.length === 1) {
    const root = nodes[0] as Node;
    return captureSubtreeSnapshots(root, descendantsFor(root, guard, scratch), guard);
  }
  return captureDistinctPositions(nodes, guard, scratch);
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

/** Snapshots `root` followed by `descendants`, one guard step per node. */
function captureSubtreeSnapshots(
  root: Node,
  descendants: readonly Node[],
  guard: OptimizationWorkGuard
): NodePositionSnapshot[] {
  const snapshots: NodePositionSnapshot[] = [];
  for (let i = 0; i < descendants.length + 1; i++) {
    guard.step();
    snapshots.push(positionSnapshot(i > 0 ? (descendants[i - 1] as Node) : root));
  }
  return snapshots;
}

function appendDistinctSnapshot(
  current: Node,
  seen: Set<Node>,
  snapshots: NodePositionSnapshot[],
  guard: OptimizationWorkGuard
): void {
  if (seen.has(current)) return;
  if (seen.size >= MAX_ENGINE_NODES) {
    throw new Error(
      `TALA ${guard.location} position snapshot exceeds node limit ${MAX_ENGINE_NODES}`
    );
  }
  guard.step();
  seen.add(current);
  snapshots.push(positionSnapshot(current));
}

/** Part of Go's `captureOptimizerNodePositions`: several nodes and their descendants, each once. */
function captureDistinctPositions(
  nodes: readonly Node[],
  guard: OptimizationWorkGuard,
  scratch?: { seen: Set<Node> }
): NodePositionSnapshot[] {
  const seen = new Set<Node>();
  const snapshots: NodePositionSnapshot[] = [];
  for (const node of nodes) {
    const descendants = descendantsFor(node, guard, scratch);
    appendDistinctSnapshot(node, seen, snapshots, guard);
    for (const current of descendants) appendDistinctSnapshot(current, seen, snapshots, guard);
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
