// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/grouping/join_atomicity_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/grouping/join_atomicity_test.go
// (d2 411e9ce52): `TestJoinDistancedClustersSuccessCommitsGeometry`,
// `TestJoinDistancedClustersRejectsExhaustedSharedWorkBeforeMutation`,
// `TestJoinDistancedClustersWorkBoundaryIsAtomicAndExact`,
// `TestJoinDistancedClustersFastPathsChargeSharedWork`, and
// `TestJoinDistancedClustersRestoresSharedPositionAliases` with a work limit in place of Go's
// cancellation probe.
//
// Not ported: `TestJoinDistancedClustersCancellationRestoresExactGeometry` and
// `TestJoinDistancedClustersPanicRestoresExactGeometry` interrupt the join from Go's
// `ctx.Err()`, and the port has no cancellation (README, "Context"); the work-limit tests
// check the same rollback. `TestJoinGuardedAPIsRejectNilWorkGuard` checks nil guards and nil
// arguments, which the types rule out.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import {
  addNewNodeToContainer,
  addNodeToContainer,
  connect,
  newGraph,
} from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { MAX_TRANSACTION_WORK_UNITS } from '../limits/work.ts';
import { joinDistancedClusters } from './join.ts';

interface PositionSnapshot {
  node: Node;
  pointer: Point | undefined;
  x: number | undefined;
  y: number | undefined;
}

/** Go's `captureJoinPositions`. */
function capturePositions(...nodes: Node[]): PositionSnapshot[] {
  return nodes.map((node) => ({
    node,
    pointer: node.topLeft,
    x: node.topLeft?.x,
    y: node.topLeft?.y,
  }));
}

/** Go's `assertJoinPositionsRestored`. */
function expectPositionsRestored(snapshots: readonly PositionSnapshot[]): void {
  for (const { node, pointer, x, y } of snapshots) {
    expect(node.topLeft).toBe(pointer);
    expect(node.topLeft?.x).toBe(x);
    expect(node.topLeft?.y).toBe(y);
  }
}

/** Go's `joinAtomicityGraph`. */
function joinAtomicityGraph(): { graph: Graph; left: Node; right: Node; child: Node } {
  const graph = newGraph();
  graph.cellSize = 10;
  const left = newNode(1, 10, 10);
  left.topLeft = newPoint(0, 0);
  addNewNodeToContainer(graph, undefined, left);
  const right = newNode(2, 10, 10);
  right.topLeft = newPoint(1000, 0);
  addNewNodeToContainer(graph, undefined, right);
  connect(graph, left, right);
  const child = newNode(3, 2, 2);
  child.topLeft = newPoint(1, 1);
  child.graph = graph;
  addNodeToContainer(graph, left, child);
  return { graph, left, right, child };
}

function guarded(limit: number, precharged = 0) {
  const ctx = newRunContext('AutolayoutTransactions', limit);
  ctx.transactionWork.add(precharged);
  return ctx;
}

const copy = (p: Point | undefined) => ({ ...(p as Point) });

describe('joinDistancedClusters', () => {
  it('commits every movement in place (TestJoinDistancedClustersSuccessCommitsGeometry)', () => {
    const { graph, left, right, child } = joinAtomicityGraph();
    const pointers = [left.topLeft, right.topLeft, child.topLeft];
    const before = [copy(left.topLeft), copy(right.topLeft), copy(child.topLeft)];

    joinDistancedClusters(newRunContext('AutolayoutTransactions'), graph);

    expect(left.topLeft).toBe(pointers[0]);
    expect(right.topLeft).toBe(pointers[1]);
    expect(child.topLeft).toBe(pointers[2]);
    expect(left.topLeft).not.toEqual(before[0]);
    expect(right.topLeft).not.toEqual(before[1]);
    expect(child.topLeft).not.toEqual(before[2]);
    const [leftBefore, , childBefore] = before as [Point, Point, Point];
    expect(copy(child.topLeft).x - copy(left.topLeft).x).toBe(childBefore.x - leftBefore.x);
    expect(copy(child.topLeft).y - copy(left.topLeft).y).toBe(childBefore.y - leftBefore.y);
  });

  it('rejects exhausted shared work before moving (TestJoinDistancedClustersRejectsExhaustedSharedWorkBeforeMutation)', () => {
    const { graph, left, right, child } = joinAtomicityGraph();
    const snapshots = capturePositions(left, right, child);
    const ctx = guarded(1);
    ctx.transactionWork.step();

    expect(() => joinDistancedClusters(ctx, graph)).toThrow('work exceeds limit 1');
    expect(ctx.transactionWork.used).toBe(2);
    expectPositionsRestored(snapshots);
  });

  it('is exact at its work boundary and atomic below it (TestJoinDistancedClustersWorkBoundaryIsAtomicAndExact)', () => {
    const baseline = joinAtomicityGraph();
    const baselineContext = guarded(MAX_TRANSACTION_WORK_UNITS);
    joinDistancedClusters(baselineContext, baseline.graph);
    const work = baselineContext.transactionWork.used;
    expect(work).toBeGreaterThan(1);
    const want = [baseline.left, baseline.right, baseline.child].map((n) => copy(n.topLeft));

    const exact = joinAtomicityGraph();
    const exactContext = guarded(work);
    joinDistancedClusters(exactContext, exact.graph);
    expect([exact.left, exact.right, exact.child].map((n) => copy(n.topLeft))).toEqual(want);
    expect(exactContext.transactionWork.used).toBe(work);

    const limited = joinAtomicityGraph();
    const snapshots = capturePositions(limited.left, limited.right, limited.child);
    const limitedContext = guarded(work - 1);
    expect(() => joinDistancedClusters(limitedContext, limited.graph)).toThrow(
      'work exceeds limit'
    );
    expect(limitedContext.transactionWork.used).toBe(work);
    expectPositionsRestored(snapshots);
  });

  it('restores shared position aliases (TestJoinDistancedClustersRestoresSharedPositionAliases)', () => {
    const baseline = joinAtomicityGraph();
    baseline.child.topLeft = baseline.left.topLeft;
    const baselineContext = guarded(MAX_TRANSACTION_WORK_UNITS);
    joinDistancedClusters(baselineContext, baseline.graph);
    const work = baselineContext.transactionWork.used;
    // The run one unit short fails after the join has moved the shared point.
    expect(baseline.left.topLeft).not.toEqual({ x: 0, y: 0 });

    const { graph, left, right, child } = joinAtomicityGraph();
    child.topLeft = left.topLeft;
    const snapshots = capturePositions(left, right, child);
    expect(() => joinDistancedClusters(guarded(work - 1), graph)).toThrow('work exceeds limit');
    expectPositionsRestored(snapshots);
    expect(left.topLeft).toBe(child.topLeft);
  });
});

function twoNodes(fixed: boolean): () => { graph: Graph; nodes: Node[] } {
  return () => {
    const graph = newGraph();
    const left = newNode(1, 10, 10);
    left.topLeft = newPoint(0, 0);
    const right = newNode(2, 10, 10);
    right.topLeft = newPoint(20, 0);
    if (fixed) {
      left.fixedTopLeft = newPoint(0, 0);
      right.fixedTopLeft = newPoint(20, 0);
    }
    addNode(graph, left);
    addNode(graph, right);
    return { graph, nodes: [left, right] };
  };
}

function singleMovable(): { graph: Graph; nodes: Node[] } {
  const graph = newGraph();
  const node = newNode(1, 10, 10);
  node.topLeft = newPoint(0, 0);
  addNode(graph, node);
  return { graph, nodes: [node] };
}

describe('joinDistancedClusters fast paths (TestJoinDistancedClustersFastPathsChargeSharedWork)', () => {
  it.each([
    ['single movable', 1, singleMovable],
    ['all fixed', 2, twoNodes(true)],
    ['no join references', 4, twoNodes(false)],
  ] as const)('%s', (_name, joinWork, build) => {
    const precharged = 1;
    const exactLimit = precharged + joinWork;

    const exactContext = guarded(exactLimit, precharged);
    joinDistancedClusters(exactContext, build().graph);
    expect(exactContext.transactionWork.used).toBe(exactLimit);

    const limited = build();
    const snapshots = capturePositions(...limited.nodes);
    const limitedContext = guarded(exactLimit - 1, precharged);
    expect(() => joinDistancedClusters(limitedContext, limited.graph)).toThrow(
      'work exceeds limit'
    );
    expect(limitedContext.transactionWork.used).toBe(exactLimit);
    expectPositionsRestored(snapshots);
  });
});
