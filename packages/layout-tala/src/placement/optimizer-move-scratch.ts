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

import type { Node } from '../layoutgraph/node.ts';
import { OptimizationWorkGuard } from '../limits/optimization.ts';
import { OptimizerCandidateMovement } from './candidate-movement.ts';
import { collectOptimizerDescendants } from './optimization-guard-moves.ts';
import {
  captureOptimizerNodePositions,
  optimizerLeaf,
  optimizerMoveNodeAbs,
  withOptimizerLeavesSwapped,
} from './optimization-guard.ts';
import { restoreNodePositions } from './types.ts';
import type { NodePositionSnapshot } from './types.ts';

/** Go's `optimizerMoveScratch`. */
export class OptimizerMoveScratch {
  /** The nodes of the last descendant walk: the walked node and its descendants. */
  seen = new Set<Node>();

  /** Go's `descendantsInto`: `optimizerDescendants`, depth first, children pushed backwards. */
  descendantsInto(node: Node, guard: OptimizationWorkGuard): Node[] {
    const seen = new Set<Node>();
    if (node.graph !== undefined) this.seen = seen;
    return collectOptimizerDescendants(node, guard, seen);
  }

  /** Go's `captureInto`: `captureOptimizerNodePositions`. */
  captureInto(nodes: readonly Node[], guard: OptimizationWorkGuard): NodePositionSnapshot[] {
    return captureOptimizerNodePositions(nodes, guard, this);
  }

  /** Go's `(*optimizerMoveScratch).moveAbs`: `optimizerMoveNodeAbs`. */
  moveAbs(node: Node, x: number, y: number, guard: OptimizationWorkGuard): void {
    optimizerMoveNodeAbs(node, x, y, guard, this);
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

  private isOtherSeen(node: Node, other: Node | undefined): boolean {
    return other !== node && other !== undefined && this.seen.has(other);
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
      if (this.isOtherSeen(node, entry.node)) return false;
    }
    return true;
  }
}
