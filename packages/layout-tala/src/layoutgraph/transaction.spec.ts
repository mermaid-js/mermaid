// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/transaction_test.go and
// transaction_clear_test.go (d2 411e9ce52). `TestTransactionCommitObservesCanceledContext` and
// `TestTransactionCommitRollsBackWhenContextCanceledByOperation` are not ported: the port has
// no cancellation (README, "Context"). Go's wrapped errors (`fmt.Errorf("%w")`) have no
// counterpart: a rejection is a returned value.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { Orientation } from '../geo/orientation.ts';
import { COLUMN, ROW } from './cluster.ts';
import type { Cluster } from './cluster.ts';
import { INVALID_CANDIDATE, isCandidateRejection, NON_IMPROVING_CANDIDATE } from './errors.ts';
import { addNewNodeToContainer, connect, newGraph } from './graph.ts';
import type { Graph } from './graph.ts';
import { newNode } from './node.ts';
import type { Node } from './node.ts';
import { newRunContext } from './run-context.ts';
import {
  addOp,
  captureTransactionPlacementCosts,
  clearTransaction,
  commitTransaction,
  newTransaction,
  restoreTransactionPlacementCosts,
  rollbackTransaction,
  updateTransactionState,
} from './transaction.ts';
import type { Transaction, TransactionOptions } from './transaction.ts';
import { newTree } from './tree.ts';

function mustNewTransaction(graph: Graph, options: TransactionOptions = {}): Transaction {
  return newTransaction(newRunContext('Transaction'), graph, options);
}

function graphWithNode(x: number, y: number): { graph: Graph; node: Node } {
  const graph = newGraph();
  const node = newNode(1, 10, 10);
  node.topLeft = newPoint(x, y);
  addNewNodeToContainer(graph, undefined, node);
  return { graph, node };
}

describe('candidate rejections', () => {
  it.each([
    ['nothing', undefined, false],
    ['invalid candidate', INVALID_CANDIDATE, true],
    ['non-improving candidate', NON_IMPROVING_CANDIDATE, true],
    ['arbitrary', new Error('arbitrary failure'), false],
  ])('%s', (_name, value, want) => {
    expect(isCandidateRejection(value)).toBe(want);
  });
});

describe('transactions', () => {
  it('update state advances the rollback point', () => {
    const { graph, node } = graphWithNode(1, 2);
    const txn = mustNewTransaction(graph);
    addOp(txn, () => {
      (node.topLeft as { x: number }).x = 10;
    });
    expect(commitTransaction(txn)).toBeUndefined();
    clearTransaction(txn);
    updateTransactionState(txn);
    addOp(txn, () => {
      (node.topLeft as { x: number }).x = 100;
      throw new Error('reject');
    });
    expect(() => commitTransaction(txn)).toThrow('reject');
    expect(node.topLeft?.x).toBe(10);
  });

  it('rollback restores the top-left point object', () => {
    const graph = newGraph();
    const withPosition = newNode(1, 10, 10);
    const originalTopLeft = newPoint(1, 2);
    withPosition.topLeft = originalTopLeft;
    const withoutPosition = newNode(2, 10, 10);
    addNewNodeToContainer(graph, undefined, withPosition);
    addNewNodeToContainer(graph, undefined, withoutPosition);
    const txn = mustNewTransaction(graph);
    addOp(txn, () => {
      withPosition.topLeft = newPoint(100, 200);
      withoutPosition.topLeft = newPoint(300, 400);
      throw new Error('reject');
    });
    expect(() => commitTransaction(txn)).toThrow('reject');
    expect(withPosition.topLeft).toBe(originalTopLeft);
    expect(withPosition.topLeft).toEqual({ x: 1, y: 2 });
    expect(withoutPosition.topLeft).toBeUndefined();
  });

  it('rollback restores the cluster policy', () => {
    const graph = newGraph();
    const vessel = newNode(1, 10, 10);
    vessel.topLeft = newPoint(0, 0);
    addNewNodeToContainer(graph, undefined, vessel);
    const cluster: Cluster = {
      vessel,
      nodes: [],
      graph,
      arrangement: ROW,
      desiredArrangement: COLUMN,
      padding: 12,
      edgeAbductions: [],
      fixedSize: false,
      container: undefined,
    };
    graph.clusters.set(vessel, cluster);
    const txn = mustNewTransaction(graph);
    addOp(txn, () => {
      cluster.arrangement = COLUMN;
      cluster.desiredArrangement = ROW;
      cluster.padding = 99;
      throw new Error('reject');
    });
    expect(() => commitTransaction(txn)).toThrow('reject');
    expect(cluster.arrangement).toBe(ROW);
    expect(cluster.desiredArrangement).toBe(COLUMN);
    expect(cluster.padding).toBe(12);
  });

  it('rollback restores edge geometry and tree orientation', () => {
    const graph = newGraph();
    const a = newNode(1, 10, 10);
    a.topLeft = newPoint(0, 0);
    const b = newNode(2, 10, 10);
    b.topLeft = newPoint(20, 0);
    addNewNodeToContainer(graph, undefined, a);
    addNewNodeToContainer(graph, undefined, b);
    const edge = connect(graph, a, b);
    edge.points = [newPoint(10, 5), newPoint(20, 5)];
    const originalRoute = edge.points;
    const originalFirstPoint = edge.points[0] as { x: number; y: number };
    const tree = newTree(a);
    tree.orientation = Orientation.Right;
    graph.trees.set(a, [tree]);
    graph.nodeToTree.set(a, tree);
    const txn = mustNewTransaction(graph, { affectEdgeRoutes: true });
    addOp(txn, () => {
      originalFirstPoint.x = 999;
      edge.points[0] = newPoint(777, 888);
      // Go appends to a full slice, which makes a new one.
      edge.points = [...edge.points, newPoint(500, 500)];
      tree.orientation = Orientation.Left;
      throw new Error('reject');
    });
    expect(() => commitTransaction(txn)).toThrow('reject');
    expect(edge.points).toHaveLength(2);
    expect(edge.points).toBe(originalRoute);
    expect(edge.points[0]).toBe(originalFirstPoint);
    expect(edge.points[0]?.x).toBe(10);
    expect(tree.orientation).toBe(Orientation.Right);
  });

  it('a commit rolls back before it throws again', () => {
    const { graph, node } = graphWithNode(1, 2);
    const txn = mustNewTransaction(graph);
    addOp(txn, () => {
      (node.topLeft as { x: number }).x = 100;
      // Go panics here; a throw is the port's panic.
      throw new Error('trial panic');
    });
    expect(() => commitTransaction(txn)).toThrow('trial panic');
    expect(node.topLeft?.x).toBe(1);
  });

  it('a rejection an operation returns rolls back and is returned', () => {
    const { graph, node } = graphWithNode(1, 2);
    const txn = mustNewTransaction(graph);
    addOp(txn, () => {
      (node.topLeft as { x: number }).x = 100;
      return INVALID_CANDIDATE;
    });
    expect(commitTransaction(txn)).toBe(INVALID_CANDIDATE);
    expect(node.topLeft?.x).toBe(1);
  });
});

describe('clearing a transaction while it commits', () => {
  // An operation that clears (and re-arms) its own transaction while Commit runs the list:
  // Commit runs every operation it started with and none added after the Clear.
  it.each([false, true])('keeps running the operations (re-arm %s)', (rearm) => {
    const { graph, node } = graphWithNode(0, 0);
    const txn = mustNewTransaction(graph);
    const ran: string[] = [];
    let addedRan = false;
    const at = node.topLeft as { x: number; y: number };
    addOp(txn, () => {
      ran.push('first');
      clearTransaction(txn);
      if (rearm) {
        addOp(txn, () => {
          addedRan = true;
          at.y = 70;
        });
      }
    });
    addOp(txn, () => {
      ran.push('second');
      at.x = 50;
    });
    addOp(txn, () => void ran.push('third'));
    expect(commitTransaction(txn)).toBeUndefined();
    expect(ran).toEqual(['first', 'second', 'third']);
    expect(addedRan).toBe(false);
    expect(at).toEqual({ x: 50, y: 0 });
    expect(txn.ops).toHaveLength(rearm ? 1 : 0);
    // The re-armed list commits on its own; a Clear outside Commit reuses the list.
    if (rearm) {
      expect(commitTransaction(txn)).toBeUndefined();
      expect(addedRan).toBe(true);
      expect(at.y).toBe(70);
    }
    clearTransaction(txn);
    expect(txn.ops).toHaveLength(0);
  });

  it('leaves both running lists of a nested commit intact', () => {
    const { graph } = graphWithNode(0, 0);
    const txn = mustNewTransaction(graph);
    const ran: string[] = [];
    let nested = false;
    addOp(txn, () => {
      ran.push('outer-first');
      if (nested) return undefined;
      nested = true;
      // Commit the same list again from inside; its first operation (this one) returns at
      // once, then the inner Commit runs the rest.
      return commitTransaction(txn);
    });
    addOp(txn, () => {
      ran.push('clearing');
      clearTransaction(txn);
    });
    addOp(txn, () => void ran.push('last'));
    expect(commitTransaction(txn)).toBeUndefined();
    expect(ran).toEqual(['outer-first', 'outer-first', 'clearing', 'last', 'clearing', 'last']);
    expect(txn.runningOps).toBe(0);
  });
});

// `TestPlacementCostSnapshotRestoresCacheIdentity` of placement_cost_test.go, through the
// transaction that holds the snapshot (`CapturePlacementCosts`, `RestorePlacementCosts`).
describe('placement costs of a transaction', () => {
  it('are captured once, ignored by a rollback and restored with the very cache map', () => {
    const { graph } = graphWithNode(0, 0);
    graph.edgeLengthCache.set(1n, 10);
    graph.edgeLengthCache.set(2n, 20);
    Object.assign(graph, { crossingCost: 30, turnCost: 40, nonCenterPortCost: 50 });
    const originalCache = graph.edgeLengthCache;
    const txn = mustNewTransaction(graph);
    const before = txn.guard.used;
    captureTransactionPlacementCosts(txn, 'Test');
    expect(txn.guard.used - before).toBe(2);
    graph.edgeLengthCache.set(3n, 99);
    captureTransactionPlacementCosts(txn, 'Test');
    expect(txn.guard.used - before).toBe(2);

    graph.edgeLengthCache = new Map([[3n, 300]]);
    Object.assign(graph, { crossingCost: 300, turnCost: 400, nonCenterPortCost: 500 });
    rollbackTransaction(txn);
    expect(graph.crossingCost).toBe(300);

    expect(restoreTransactionPlacementCosts(txn)).toBe(true);
    expect(graph.edgeLengthCache).toBe(originalCache);
    expect([...graph.edgeLengthCache]).toEqual([
      [1n, 10],
      [2n, 20],
    ]);
    expect([graph.crossingCost, graph.turnCost, graph.nonCenterPortCost]).toEqual([30, 40, 50]);
    expect(restoreTransactionPlacementCosts(txn)).toBe(false);
  });
});
