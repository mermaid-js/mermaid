// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/optimizer_move_scratch.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/optimizer_move_scratch.go (d2
// 411e9ce52): `optimizerMoveScratch`, the descendant walks, position snapshots and moves of the
// nodes that carry descendants (containers, cluster and sequence vessels), with the guard steps,
// errors and results of `optimizerDescendants`, `captureOptimizerNodePositions`,
// `optimizerMoveNodeAbs` and `withOptimizerPositionsSwapped`.
//
// Go reuses the slices and sets across calls; here each call allocates its own (no pooling).
// The one thing a later call reads is `seen`, the node set of the last descendant walk, which
// `descendantsOutside` looks at.
// cspell:ignore unpositioned

import { isClusterVessel, isContainerNode } from '../layoutgraph/node-geometry.ts';
import { translate } from '../layoutgraph/node-overlap.ts';
import type { Node } from '../layoutgraph/node.ts';
import { OptimizationWorkGuard } from '../limits/optimization.ts';
import { MAX_ENGINE_NODES } from '../limits/work.ts';
import { OptimizerCandidateMovement } from './candidate-movement.ts';
import { optimizerLeaf, withOptimizerLeavesSwapped } from './optimization-guard.ts';
import { restoreNodePositions, snapshotPointer } from './types.ts';
import type { NodePositionSnapshot } from './types.ts';

function positionOf(node: Node): NodePositionSnapshot {
  return { node, topLeft: snapshotPointer(node.topLeft) };
}

/** Go's `optimizerMoveScratch`. */
export class OptimizerMoveScratch {
  /** The nodes of the last descendant walk: the walked node and its descendants. */
  seen = new Set<Node>();

  /** Go's `descendantsInto`: `optimizerDescendants`, depth first, children pushed backwards. */
  descendantsInto(node: Node, guard: OptimizationWorkGuard): Node[] {
    const graph = node.graph;
    if (graph === undefined) {
      throw new Error(`TALA ${guard.location} movement requires a node with a graph`);
    }
    const seen = new Set<Node>();
    this.seen = seen;
    seen.add(node);
    const stack: Node[] = [];
    const push = (child: Node | undefined): void => {
      guard.step();
      if (child === undefined) throw new Error(`TALA ${guard.location} found a nil descendant`);
      if (seen.has(child)) return;
      if (seen.size >= MAX_ENGINE_NODES) {
        throw new Error(
          `TALA ${guard.location} descendant count exceeds limit ${MAX_ENGINE_NODES}`
        );
      }
      seen.add(child);
      stack.push(child);
    };
    const pushBackward = (children: readonly Node[], what: string): void => {
      if (children.length > MAX_ENGINE_NODES) {
        throw new Error(
          `TALA ${guard.location} ${what} child references exceed node limit ${MAX_ENGINE_NODES}`
        );
      }
      for (let i = children.length - 1; i >= 0; i--) push(children[i]);
    };
    const pushChildren = (parent: Node): void => {
      const sequence = graph.sequences.get(parent);
      if (sequence !== undefined) pushBackward(sequence.nodes, 'sequence');
      if (isClusterVessel(parent)) {
        const cluster = graph.clusters.get(parent);
        if (cluster !== undefined) pushBackward(cluster.nodes, 'cluster');
      }
      if (isContainerNode(parent)) pushBackward(graph.containers.get(parent) ?? [], 'container');
    };
    pushChildren(node);
    const descendants: Node[] = [];
    while (stack.length > 0) {
      guard.step();
      const current = stack.pop() as Node;
      descendants.push(current);
      pushChildren(current);
    }
    return descendants;
  }

  /** Go's `captureInto`: `captureOptimizerNodePositions`. */
  captureInto(nodes: readonly Node[], guard: OptimizationWorkGuard): NodePositionSnapshot[] {
    if (nodes.length <= 2 && nodes.every((node) => movesAlone(node))) {
      return captureLeaves(nodes, guard);
    }
    if (nodes.length === 1) return this.captureSubtree(nodes[0] as Node, guard);
    return this.captureDistinct(nodes, guard);
  }

  /** Part of Go's `captureInto`: one node and its descendants. */
  private captureSubtree(root: Node, guard: OptimizationWorkGuard): NodePositionSnapshot[] {
    const descendants = this.descendantsInto(root, guard);
    const snapshots: NodePositionSnapshot[] = [];
    for (let i = 0; i < descendants.length + 1; i++) {
      guard.step();
      snapshots.push(positionOf(i > 0 ? (descendants[i - 1] as Node) : root));
    }
    return snapshots;
  }

  /** Part of Go's `captureInto`: several nodes and their descendants, each once. */
  private captureDistinct(
    nodes: readonly Node[],
    guard: OptimizationWorkGuard
  ): NodePositionSnapshot[] {
    const seen = new Set<Node>();
    const snapshots: NodePositionSnapshot[] = [];
    for (const node of nodes) {
      const all = [node, ...this.descendantsInto(node, guard)];
      for (const current of all) {
        if (seen.has(current)) continue;
        if (seen.size >= MAX_ENGINE_NODES) {
          throw new Error(
            `TALA ${guard.location} position snapshot exceeds node limit ${MAX_ENGINE_NODES}`
          );
        }
        guard.step();
        seen.add(current);
        snapshots.push(positionOf(current));
      }
    }
    return snapshots;
  }

  /** Go's `(*optimizerMoveScratch).moveAbs`: `optimizerMoveNodeAbs`. */
  moveAbs(node: Node, x: number, y: number, guard: OptimizationWorkGuard): void {
    const topLeft = node.topLeft;
    if (topLeft === undefined) {
      throw new Error(`TALA ${guard.location} cannot move an unpositioned node`);
    }
    if (topLeft.x === x && topLeft.y === y) {
      guard.step();
      return;
    }
    if (
      node.graph !== undefined &&
      !isContainerNode(node) &&
      !isClusterVessel(node) &&
      node.graph.sequences.get(node) === undefined
    ) {
      translate(node, x - topLeft.x, y - topLeft.y);
      return;
    }
    const descendants = this.descendantsInto(node, guard);
    const snapshots: NodePositionSnapshot[] = [positionOf(node)];
    for (const child of descendants) {
      guard.step();
      if (child.topLeft === undefined) {
        throw new Error(`TALA ${guard.location} cannot move an unpositioned descendant`);
      }
      snapshots.push(positionOf(child));
    }
    let complete = false;
    try {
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

  /** Go's `withPositionsSwapped`: `withOptimizerPositionsSwapped`. */
  withPositionsSwapped(
    nodeA: Node,
    nodeB: Node,
    guard: OptimizationWorkGuard,
    fn: () => void
  ): void {
    if (optimizerLeaf(nodeA) && optimizerLeaf(nodeB)) {
      withOptimizerLeavesSwapped(nodeA, nodeB, guard, fn);
      return;
    }
    const before = guard.used;
    const snapshots = this.captureInto([nodeA, nodeB], guard);
    const captureWork = guard.used - before;
    try {
      const a = nodeA.topLeft;
      const b = nodeB.topLeft;
      if (a === undefined || b === undefined) {
        throw new Error(`TALA ${guard.location} cannot swap unpositioned nodes`);
      }
      for (let i = 0; i < captureWork; i++) guard.step();
      const ax = a.x;
      const ay = a.y;
      this.moveAbs(nodeA, b.x, b.y, guard);
      this.moveAbs(nodeB, ax, ay, guard);
      fn();
    } finally {
      restoreNodePositions(snapshots);
    }
  }

  /** Go's `candidateMovement`: `captureOptimizerCandidateMovement`. */
  candidateMovement(node: Node, guard: OptimizationWorkGuard): OptimizerCandidateMovement {
    const before = guard.used;
    const positions = this.captureInto([node], guard);
    return new OptimizerCandidateMovement(positions, guard.used - before - positions.length);
  }

  /**
   * Go's `descendantsOutside`: whether `node`'s descendant walk succeeds and none of the
   * descendants is the node of one of `entries`. It charges nothing: the walk runs on a guard of
   * its own without a limit, which fails where the walk does and nowhere else.
   */
  descendantsOutside(node: Node, entries: readonly { readonly node: Node | undefined }[]): boolean {
    const unlimited = new OptimizationWorkGuard('descendant scan', Number.MAX_SAFE_INTEGER);
    try {
      this.descendantsInto(node, unlimited);
    } catch {
      return false;
    }
    // The walk leaves node and its descendants in seen.
    for (const entry of entries) {
      const other = entry.node;
      if (other !== node && other !== undefined && this.seen.has(other)) return false;
    }
    return true;
  }
}

/** Part of Go's `captureInto`: whether `node` has a graph and carries no descendants. */
function movesAlone(node: Node): boolean {
  return !(
    node.graph === undefined ||
    isContainerNode(node) ||
    isClusterVessel(node) ||
    node.graph.sequences.get(node) !== undefined
  );
}

/** `captureInto` for at most two leaves: one step per distinct node. */
function captureLeaves(
  nodes: readonly Node[],
  guard: OptimizationWorkGuard
): NodePositionSnapshot[] {
  const snapshots: NodePositionSnapshot[] = [];
  for (const node of nodes) {
    if (snapshots.some((snapshot) => snapshot.node === node)) continue;
    guard.step();
    snapshots.push(positionOf(node));
  }
  return snapshots;
}
