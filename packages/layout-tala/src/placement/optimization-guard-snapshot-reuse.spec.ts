// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/snapshot_reuse_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/snapshot_reuse_test.go (d2
// 411e9ce52): `TestOptimizerPositionSnapshotSingleRootParity` (over the work limits only) and
// `TestOptimizerMutationScratchRecapturesAndReleases`, and the swap tests of
// `OptimizerMoveScratch.withPositionsSwapped` (Go's `withOptimizerPositionsSwapped`):
// `TestOptimizerSpeculativeSwapSnapshotParity` (over the work limits only) and
// `TestOptimizerSpeculativeSwapRestoresCallbackFailure` (a callback that throws, Go's panic; the
// port's callback returns no error).
//
// Not ported: the cancellation sweep of `TestOptimizerPositionSnapshotSingleRootParity` (the
// port has no cancellation), and the checks that a released scratch's spare buffer capacity
// holds no graph (the port's release drops its arrays instead of keeping their capacity).
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { lookupEdgeLengthCost, storeEdgeLengthCost } from '../layoutgraph/graph-costs.ts';
import { addNewNodeToContainer, addNodeToContainer, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { MAX_OPTIMIZATION_WORK_UNITS, OptimizationWorkGuard } from '../limits/optimization.ts';
import { MAX_ENGINE_NODES } from '../limits/work.ts';
import {
  captureOptimizerMutationStateInto,
  captureOptimizerNodePositions,
  optimizerDescendants,
  optimizerLeaf,
  OptimizerMutationSnapshot,
  optimizerSwapPositions,
} from './optimization-guard.ts';
import { OptimizerMoveScratch } from './optimizer-move-scratch.ts';
import { restoreNodePositions, snapshotPointer } from './types.ts';
import type { NodePositionSnapshot } from './types.ts';

/**
 * Go's `candidateMovementGraph`: a 1000x1000 container with `count` 10x10 children; above two
 * children, the first two are also its cluster and sequence members and the second is nested in
 * the first as well, so each must be captured once.
 */
function candidateMovementGraph(count: number): { graph: Graph; root: Node } {
  const graph = newGraph();
  const root = newNode(1, 1000, 1000);
  root.topLeft = newPoint(0, 0);
  addNewNodeToContainer(graph, undefined, root);
  for (let i = 0; i < count; i++) {
    const node = newNode(i + 2, 10, 10);
    node.topLeft = newPoint(i, i);
    addNewNodeToContainer(graph, root, node);
  }
  if (count > 2) {
    root.isClusterVessel = true;
    const members = graph.nodes.slice(1, 3);
    graph.clusters.set(root, {
      vessel: root,
      nodes: members,
      arrangement: '',
      desiredArrangement: '',
      graph,
      edgeAbductions: [],
      padding: 0,
      fixedSize: false,
      container: undefined,
    });
    graph.sequences.set(root, {
      vessel: root,
      nodes: [...members],
      graph,
      edgeAbductions: [],
      container: undefined,
    });
    graph.containers.get(root)?.push(graph.nodes[1] as Node);
    addNodeToContainer(graph, graph.nodes[1], graph.nodes[2] as Node);
  }
  return { graph, root };
}

/** Go's `referenceOptimizerNodePositions`: the traversal before the single-root fast path. */
function referencePositions(
  nodes: readonly Node[],
  guard: OptimizationWorkGuard
): NodePositionSnapshot[] {
  if (nodes.length <= 2 && nodes.every((node) => optimizerLeaf(node))) {
    const snapshots: NodePositionSnapshot[] = [];
    for (const node of nodes) {
      if (snapshots.some((snapshot) => snapshot.node === node)) continue;
      guard.step();
      snapshots.push({ node, topLeft: snapshotPointer(node.topLeft) });
    }
    return snapshots;
  }
  const seen = new Set<Node>();
  const snapshots: NodePositionSnapshot[] = [];
  for (const node of nodes) {
    for (const current of [node, ...optimizerDescendants(node, guard)]) {
      if (seen.has(current)) continue;
      if (seen.size >= MAX_ENGINE_NODES) {
        throw new Error(
          `TALA ${guard.location} position snapshot exceeds node limit ${MAX_ENGINE_NODES}`
        );
      }
      guard.step();
      seen.add(current);
      snapshots.push({ node: current, topLeft: snapshotPointer(current.topLeft) });
    }
  }
  return snapshots;
}

/** Go's `referenceOptimizerPositionsSwapped`: capture, swap, run, restore. */
function referenceSwapped(
  nodeA: Node,
  nodeB: Node,
  guard: OptimizationWorkGuard,
  fn: () => void
): void {
  const snapshots = captureOptimizerNodePositions([nodeA, nodeB], guard);
  try {
    optimizerSwapPositions(nodeA, nodeB, guard);
    fn();
  } finally {
    restoreNodePositions(snapshots);
  }
}

/** Every node's point object and coordinates, to check that a swap was undone exactly. */
function exactPositions(graph: Graph): () => void {
  const want = graph.nodes.map((node) => ({
    node,
    pointer: node.topLeft,
    x: node.topLeft?.x,
    y: node.topLeft?.y,
  }));
  return () => {
    for (const position of want) {
      expect(position.node.topLeft).toBe(position.pointer);
      expect(position.node.topLeft?.x).toBe(position.x);
      expect(position.node.topLeft?.y).toBe(position.y);
    }
  };
}

function unlimited(): OptimizationWorkGuard {
  return new OptimizationWorkGuard('test', MAX_OPTIMIZATION_WORK_UNITS);
}

/** The result or the error message of `fn`. */
function outcome<T>(fn: () => T): { value: T | undefined; error: string | undefined } {
  try {
    return { value: fn(), error: undefined };
  } catch (error) {
    return { value: undefined, error: (error as Error).message };
  }
}

describe('optimizer snapshot reuse', () => {
  it('captures a single root as the reference traversal does (TestOptimizerPositionSnapshotSingleRootParity)', () => {
    for (const count of [0, 1, 12, 128]) {
      const { root } = candidateMovementGraph(count);
      for (const limit of [0, 1, 2, 4, 12, 40, 128, MAX_OPTIMIZATION_WORK_UNITS]) {
        const ag = new OptimizationWorkGuard('test', limit);
        const bg = new OptimizationWorkGuard('test', limit);
        const got = outcome(() => captureOptimizerNodePositions([root], ag));
        const want = outcome(() => referencePositions([root], bg));
        expect(got, `children=${count} limit=${limit}`).toEqual(want);
        expect(ag.used).toBe(bg.used);
      }
    }
  });

  it('recaptures and releases the mutation scratch (TestOptimizerMutationScratchRecapturesAndReleases)', () => {
    const scratch = new OptimizerMutationSnapshot();
    for (const [iteration, count] of [128, 1, 12].entries()) {
      const { graph } = candidateMovementGraph(count);
      storeEdgeLengthCost(graph, 42n, iteration);
      const guard = new OptimizationWorkGuard('test', MAX_OPTIMIZATION_WORK_UNITS);
      const snapshot = captureOptimizerMutationStateInto(graph, guard, scratch);
      const positions = graph.nodes.map((node) => ({
        node,
        pointer: node.topLeft,
        x: node.topLeft?.x,
        y: node.topLeft?.y,
        width: node.width,
      }));
      for (const node of graph.nodes) {
        (node.topLeft as { x: number }).x += 17;
        node.width += 29;
      }
      storeEdgeLengthCost(graph, 42n, -10);
      snapshot.restore();
      for (const want of positions) {
        expect(want.node.topLeft).toBe(want.pointer);
        expect(want.node.topLeft?.x).toBe(want.x);
        expect(want.node.topLeft?.y).toBe(want.y);
        expect(want.node.width).toBe(want.width);
      }
      expect(lookupEdgeLengthCost(graph, 42n)).toBe(iteration);
      for (const node of snapshot.nodes) expect(node.node.width).toBe(node.width);

      scratch.release();
      expect(scratch.costSnapshot).toBeUndefined();
      expect(scratch.seenNodes.size).toBe(0);
      expect(scratch.seenClusters.size).toBe(0);
      expect(scratch.seenHerds.size).toBe(0);
      expect(scratch.nodes).toHaveLength(0);
      expect(scratch.clusters).toHaveLength(0);
      expect(scratch.herds).toHaveLength(0);
    }
  });

  it('swaps speculatively as the reference does (TestOptimizerSpeculativeSwapSnapshotParity)', () => {
    for (const count of [1, 12, 128]) {
      const { graph, root } = candidateMovementGraph(count);
      const other = graph.nodes[graph.nodes.length - 1] as Node;
      const expectOriginal = exactPositions(graph);
      for (const limit of [0, 1, 2, 10, 128, 512, 1024, MAX_OPTIMIZATION_WORK_UNITS]) {
        const ag = new OptimizationWorkGuard('test', limit);
        const bg = new OptimizationWorkGuard('test', limit);
        let got: NodePositionSnapshot[] | undefined;
        let want: NodePositionSnapshot[] | undefined;
        const gotError = outcome(() => {
          new OptimizerMoveScratch().withPositionsSwapped(root, other, ag, () => {
            got = referencePositions([root], unlimited());
          });
        }).error;
        expectOriginal();
        const wantError = outcome(() => {
          referenceSwapped(root, other, bg, () => {
            want = referencePositions([root], unlimited());
          });
        }).error;
        expectOriginal();
        const where = `children=${count} limit=${limit}`;
        expect(got, where).toEqual(want);
        expect(gotError, where).toBe(wantError);
        expect(ag.used, where).toBe(bg.used);
      }
    }
  });

  it('restores the positions when the swap callback throws (TestOptimizerSpeculativeSwapRestoresCallbackFailure)', () => {
    const { graph, root } = candidateMovementGraph(12);
    const expectOriginal = exactPositions(graph);
    let reached = false;
    expect(() => {
      new OptimizerMoveScratch().withPositionsSwapped(
        root,
        graph.nodes[1] as Node,
        unlimited(),
        () => {
          reached = true;
          (root.topLeft as { x: number }).x += 100;
          throw new Error('callback failure');
        }
      );
    }).toThrow('callback failure');
    expect(reached).toBe(true);
    expectOriginal();
  });
});
