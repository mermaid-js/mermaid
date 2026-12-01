// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/optimizer_simplex_hardening_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/optimizer_simplex_hardening_test.go
// (d2 411e9ce52): `TestOptimizerMedianSingleton`, the unpositioned half of
// `TestOptimizerMedianSingletonRetainsErrorOrder`, `TestOptimizerCostSnapshotWorkLimitBoundary`,
// `TestOptimizerAncestryHostileDepthIsIterative`, `TestOptimizerMoveHostileDepthIsIterative`,
// `TestOptimizerMoveLowLimitRestoresMidMutation`, `TestSizedOptimizerLowLimitRestoresExactState`,
// `TestSizelessOptimizerLowLimitRestoresExactState` and
// `TestOptimizerSuccessfulRunsRemainDeterministic`. They test functions of several files
// (optimization-guard-*.ts, sized-optimizer.ts, sizeless-optimizer.ts), whose optimizers are the
// main subject.
//
// Not ported, all tests of context cancellation, which the port does not have:
// `TestOptimizerCostSnapshotCancellationChargesExactCacheWork`,
// `TestOptimizerCostSnapshotChecksCancellationAfterCopy`,
// `TestOptimizerSetupHonorsCanceledContext`,
// `TestSizelessOptimizerMidMutationCancellationRestoresExactState`,
// `TestSizedOptimizerMidMutationPanicRestoresExactState` (its panic comes from a context's `Err`
// during a trial move) and the cancellation half of `TestOptimizerMedianSingletonRetainsErrorOrder`.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { GoRand } from '../go-rand/index.ts';
import { storeEdgeLengthCost } from '../layoutgraph/graph-costs.ts';
import { computeCellSize } from '../layoutgraph/graph-cell-size.ts';
import {
  addNewNodeToContainer,
  addNodeToContainer,
  addNodeUnchecked,
  connect,
  newGraph,
} from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import {
  MAX_OPTIMIZATION_WORK_UNITS,
  OptimizationResourceLimitError,
  OptimizationWorkGuard,
} from '../limits/optimization.ts';
import { MAX_ENGINE_NODES } from '../limits/work.ts';
import {
  captureOptimizerMutationStateInto,
  optimizerIsDescendantOf,
  optimizerMedian,
  optimizerMoveNodeAbs,
  OptimizerMutationSnapshot,
} from './optimization-guard.ts';
import { newSizedOptimizer } from './sized-optimizer.ts';
import { newSizelessOptimizer } from './sizeless-optimizer.ts';

/** Go's `simpleOptimizationGraph`: three 50x50 nodes in a chain. */
function simpleOptimizationGraph(includeSizes: boolean): Graph {
  const g = newGraph();
  const positions = includeSizes
    ? [newPoint(0, 0), newPoint(200, 0), newPoint(400, 100)]
    : [newPoint(0, 0), newPoint(2, 0), newPoint(4, 1)];
  const nodes = positions.map((point, i) => {
    const node = newNode(i + 1, 50, 50);
    node.topLeft = point;
    addNodeUnchecked(g, node);
    return node;
  });
  connect(g, nodes[0] as Node, nodes[1] as Node);
  connect(g, nodes[1] as Node, nodes[2] as Node);
  computeCellSize(g);
  return g;
}

interface ExactPosition {
  pointer: Point | undefined;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Go's `captureExactOptimizerPositions`. */
function captureExactPositions(g: Graph): Map<Node, ExactPosition> {
  const positions = new Map<Node, ExactPosition>();
  for (const node of g.nodes) {
    const topLeft = node.topLeft as Point;
    positions.set(node, {
      pointer: topLeft,
      x: topLeft.x,
      y: topLeft.y,
      width: node.width,
      height: node.height,
    });
  }
  return positions;
}

/** Go's `requireExactOptimizerPositions`: the same point objects, values and sizes. */
function expectExactPositions(positions: Map<Node, ExactPosition>): void {
  for (const [node, want] of positions) {
    expect(node.topLeft).toBe(want.pointer);
    expect(node.topLeft?.x).toBe(want.x);
    expect(node.topLeft?.y).toBe(want.y);
    expect(node.width).toBe(want.width);
    expect(node.height).toBe(want.height);
  }
}

function guardOf(limit: number = MAX_OPTIMIZATION_WORK_UNITS): OptimizationWorkGuard {
  return new OptimizationWorkGuard('test', limit);
}

describe('optimizer median of one node (TestOptimizerMedianSingleton)', () => {
  const graph = newGraph();
  graph.cellSize = 3;
  const node = newNode(1, 4, 8);
  addNodeUnchecked(graph, node);
  node.topLeft = newPoint(1.25, -2.75);

  it.each([
    ['sizeless', false, 1.25 + 0.5, -2.75 + 0.5],
    ['sized', true, (1.25 + 4.0 / 2) / 3, (-2.75 + 8.0 / 2) / 3],
  ])('%s', (_name, includeSizes, wantX, wantY) => {
    const guard = guardOf(1);
    const median = optimizerMedian([node], includeSizes, guard);
    expect(median.x).toBe(wantX);
    expect(median.y).toBe(wantY);
    expect(guard.used).toBe(1);
  });

  it('NaN', () => {
    const nan = newNode(1, 4, 8);
    addNodeUnchecked(graph, nan);
    nan.topLeft = newPoint(Number.NaN, -2.75);
    const median = optimizerMedian([nan], false, guardOf(1));
    expect(median.x).toBeNaN();
    expect(median.y).toBe(-2.75 + 0.5);
  });

  it('W-1', () => {
    const guard = guardOf(1);
    guard.step();
    expect(() => optimizerMedian([node], false, guard)).toThrow(OptimizationResourceLimitError);
    expect(guard.used).toBe(1);
  });
});

describe('optimizer hardening', () => {
  it('reports an unpositioned median node after one unit (TestOptimizerMedianSingletonRetainsErrorOrder)', () => {
    const graph = newGraph();
    const unpositioned = newNode(2, 20, 30);
    addNodeUnchecked(graph, unpositioned);
    const guard = guardOf();
    expect(() => optimizerMedian([unpositioned], false, guard)).toThrow(
      new Error('TALA test cannot compute a median with an unpositioned neighbor')
    );
    expect(guard.used).toBe(1);
  });

  describe('cost snapshot at the work limit (TestOptimizerCostSnapshotWorkLimitBoundary)', () => {
    function cachedGraph(): Graph {
      const g = newGraph();
      for (let state = 0n; state < 3n; state++) storeEdgeLengthCost(g, state, Number(state));
      return g;
    }

    it('W-1', () => {
      const guard = guardOf(2);
      expect(() =>
        captureOptimizerMutationStateInto(cachedGraph(), guard, new OptimizerMutationSnapshot())
      ).toThrow(OptimizationResourceLimitError);
      expect(guard.used).toBe(2);
    });

    it('W', () => {
      const guard = guardOf(3);
      const snapshot = captureOptimizerMutationStateInto(
        cachedGraph(),
        guard,
        new OptimizerMutationSnapshot()
      );
      expect(snapshot.costSnapshot).toBeDefined();
      expect(guard.used).toBe(3);
    });
  });

  it('walks a hostile ancestry depth iteratively (TestOptimizerAncestryHostileDepthIsIterative)', () => {
    const g = newGraph();
    let root: Node | undefined;
    let current: Node | undefined;
    for (let i = 0; i < MAX_ENGINE_NODES; i++) {
      const node = newNode(i + 1, 10, 10);
      node.topLeft = newPoint(i, 0);
      node.container = current;
      addNodeUnchecked(g, node);
      root ??= node;
      current = node;
    }
    expect(optimizerIsDescendantOf(current, root, guardOf())).toBe(true);
  });

  it('moves a hostile container depth iteratively (TestOptimizerMoveHostileDepthIsIterative)', () => {
    const g = newGraph();
    const nodes: Node[] = [];
    for (let i = 0; i < MAX_ENGINE_NODES; i++) {
      const node = newNode(i + 1, 10, 10);
      node.topLeft = newPoint(i, i);
      addNewNodeToContainer(g, undefined, node);
      nodes.push(node);
      if (i > 0) {
        g.containers.get(undefined)?.pop();
        addNodeToContainer(g, nodes[i - 1], node);
      }
    }
    optimizerMoveNodeAbs(nodes[0], 10, 20, guardOf());
    expect(nodes[MAX_ENGINE_NODES - 1]?.topLeft).toEqual(
      newPoint(MAX_ENGINE_NODES - 1 + 10, MAX_ENGINE_NODES - 1 + 20)
    );
  });

  it('restores a move that runs out of work mid-mutation (TestOptimizerMoveLowLimitRestoresMidMutation)', () => {
    const g = newGraph();
    const parent = newNode(1, 10, 10);
    parent.topLeft = newPoint(0, 0);
    const child = newNode(2, 10, 10);
    child.topLeft = newPoint(5, 5);
    addNewNodeToContainer(g, undefined, parent);
    addNewNodeToContainer(g, parent, child);
    const positions = captureExactPositions(g);
    // Three units discover and snapshot the descendant; the fourth comes after the parent moved.
    expect(() => optimizerMoveNodeAbs(parent, 100, 100, guardOf(3))).toThrow(
      OptimizationResourceLimitError
    );
    expectExactPositions(positions);
  });

  it('restores the exact state of a sized pass over its limit (TestSizedOptimizerLowLimitRestoresExactState)', () => {
    const g = simpleOptimizationGraph(true);
    const positions = captureExactPositions(g);
    const ctx = newRunContext('test');
    const optim = newSizedOptimizer(ctx, g, undefined, undefined, new GoRand(1), []);
    expect(() => optim.optimizeWithLimit(ctx, 0, 2)).toThrow(OptimizationResourceLimitError);
    expectExactPositions(positions);
  });

  it('restores the exact state of a sizeless pass over its limit (TestSizelessOptimizerLowLimitRestoresExactState)', () => {
    const g = simpleOptimizationGraph(false);
    const positions = captureExactPositions(g);
    const ctx = newRunContext('test');
    const optim = newSizelessOptimizer(ctx, g, new GoRand(1));
    const occupiedRef = optim.occupied;
    const size = occupiedRef.size;
    expect(() => optim.optimizeWithLimit(ctx, 0, 2)).toThrow(OptimizationResourceLimitError);
    expectExactPositions(positions);
    // The same map, with the same content.
    expect(optim.occupied).toBe(occupiedRef);
    expect(optim.occupied.size).toBe(size);
  });

  describe('successful runs are deterministic (TestOptimizerSuccessfulRunsRemainDeterministic)', () => {
    function positionsAfter(includeSizes: boolean): string[] {
      const g = simpleOptimizationGraph(includeSizes);
      const ctx = newRunContext('test');
      if (includeSizes) {
        newSizedOptimizer(ctx, g, undefined, undefined, new GoRand(7), []).optimize(ctx, 0);
      } else {
        newSizelessOptimizer(ctx, g, new GoRand(7)).optimize(ctx, 0);
      }
      return g.nodes.map((n) => `${String(n.id)}:${String(n.topLeft?.x)},${String(n.topLeft?.y)}`);
    }

    it.each([
      ['sized', true],
      ['sizeless', false],
    ])('%s', (_name, includeSizes) => {
      expect(positionsAfter(includeSizes)).toEqual(positionsAfter(includeSizes));
    });
  });
});
