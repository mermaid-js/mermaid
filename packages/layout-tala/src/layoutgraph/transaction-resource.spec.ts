// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/transaction_resource_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/transaction_resource_test.go
// (d2 411e9ce52), with `maps` and `buildTransactionOverlaps` of test_helpers_test.go.
// `TestTransactionConstructorPreservesCancellationIdentity` is not ported: the port has no
// cancellation.
import { describe, expect, it } from 'vitest';
import { GoRand } from '../go-rand/rand.ts';
import { newPoint } from '../geo/point.ts';
import { Orientation } from '../geo/orientation.ts';
import {
  MAX_ENGINE_NODES,
  MAX_ENGINE_WORK_UNITS,
  MAX_TRANSACTION_WORK_UNITS,
  WorkGuard,
} from '../limits/work.ts';
import { newEdge } from './edge.ts';
import type { ExistingOverlapSet } from './existing-overlaps.ts';
import { addNodeUnchecked, newGraph } from './graph.ts';
import type { Graph } from './graph.ts';
import { addNode } from './graph-validation.ts';
import { doesOverlap, doesOverlapExact } from './node-overlap.ts';
import { newNode, setShape } from './node.ts';
import type { Node } from './node.ts';
import { newRunContext } from './run-context.ts';
import {
  buildExistingOverlapSet,
  buildPostStateOverlapCandidates,
} from './transaction-overlaps.ts';
import { newGraphStateSnapshot, updateGraphState } from './transaction-state.ts';
import {
  addOp,
  clearTransaction,
  commitTransaction,
  newTransaction,
  updateTransactionState,
} from './transaction.ts';

const newTransactionOn = (graph: Graph) => newTransaction(newRunContext('Transaction'), graph);

function pairId(a: Node, b: Node): string {
  const [low, high] = a.id <= b.id ? [a.id, b.id] : [b.id, a.id];
  return `${String(low)}/${String(high)}`;
}

/** Go's `legacyTransactionOverlaps`: every ordered pair of placed nodes. */
function legacyOverlaps(graph: Graph): { near: Set<string>; exact: Set<string> } {
  const near = new Set<string>();
  const exact = new Set<string>();
  for (const first of graph.nodes) {
    if (first.topLeft === undefined) continue;
    for (const second of graph.nodes) {
      if (second.topLeft === undefined || first === second) continue;
      if (doesOverlapExact(first, second)) exact.add(pairId(first, second));
      if (doesOverlap(first, second)) near.add(pairId(first, second));
    }
  }
  return { near, exact };
}

/** The set's pairs as id pairs (Go's `maps` with `overlapPairIDs`). */
function setPairs(set: ExistingOverlapSet, exact: boolean): Set<string> {
  const pairs = new Set<string>();
  (exact ? set.exact : set.near).forEach((neighbors, i) => {
    for (const j of neighbors) pairs.add(pairId(set.nodes[i] as Node, set.nodes[j] as Node));
  });
  return pairs;
}

function hasSelfPair(set: ExistingOverlapSet, node: Node): boolean {
  const i = set.indexOf(node);
  return i >= 0 && ((set.near[i] ?? []).includes(i) || (set.exact[i] ?? []).includes(i));
}

describe('transaction resources', () => {
  it('a graph state charges a long-distance neighbour once', () => {
    const graph = newGraph();
    const from = addNode(graph, newNode(1, 10, 10));
    const to = addNode(graph, newNode(2, 10, 10));
    const measure = (limit: number): number => {
      const guard = new WorkGuard('GraphStateNeighborWork', limit);
      updateGraphState(newGraphStateSnapshot({ captureTopology: true }), graph, guard);
      return guard.used;
    };
    const baseline = measure(MAX_ENGINE_WORK_UNITS);
    from.longDistanceNeighborRequirements = new Map([
      [to, { edgeCount: 3, maxWidth: 100, maxHeight: 200 }],
    ]);
    const withNeighbor = measure(MAX_ENGINE_WORK_UNITS);
    expect(withNeighbor - baseline).toBe(1);
    expect(() => measure(withNeighbor - 1)).toThrow('work exceeds limit');
    expect(measure(withNeighbor)).toBe(withNeighbor);
  });

  it.each(Array.from({ length: 250 }, (_, seed) => seed))(
    'the sweep finds the pairs the all-pairs scan finds (seed %i)',
    (seed) => {
      const rng = new GoRand(seed);
      const graph = newGraph();
      const nodeCount = 4 + rng.intn(29);
      for (let i = 0; i < nodeCount; i++) {
        const node = newNode(i + 1, 1 + rng.intn(600), 1 + rng.intn(600));
        if (rng.intn(8) !== 0)
          node.topLeft = newPoint(rng.intn(12_000) - 2_000, rng.intn(12_000) - 2_000);
        node.margin = {
          top: rng.intn(2_001),
          bottom: rng.intn(2_001),
          left: rng.intn(2_001),
          right: rng.intn(2_001),
        };
        if (i % 5 === 0) {
          node.loopOffsets = new Map([
            [Orientation.Top, 501 + rng.intn(2_000)],
            [Orientation.Right, 501 + rng.intn(2_000)],
          ]);
        }
        if (i % 7 === 0) setShape(node, 'Table');
        addNodeUnchecked(graph, node);
      }
      // Ordinary and deliberately one-sided adjacency, which the old ordered scan accepted.
      for (let i = 0; i < nodeCount * 2; i++) {
        const from = graph.nodes[rng.intn(nodeCount)] as Node;
        const to = graph.nodes[rng.intn(nodeCount)] as Node;
        if (from === to) continue;
        const edge = newEdge(from, to);
        edge.minWidth = 501 + rng.intn(3_000);
        edge.minHeight = 501 + rng.intn(3_000);
        graph.edges.push(edge);
        from.edges.push(edge);
        if (rng.intn(3) !== 0) to.edges.push(edge);
      }
      const want = legacyOverlaps(graph);
      const set = buildExistingOverlapSet(
        graph,
        new WorkGuard('TransactionSweepTest', MAX_TRANSACTION_WORK_UNITS)
      );
      expect(setPairs(set, false)).toEqual(want.near);
      expect(setPairs(set, true)).toEqual(want.exact);
    }
  );

  it('the sweep matches the all-pairs scan with a node listed twice', () => {
    const graph = newGraph();
    const first = newNode(1, 100, 100);
    first.topLeft = newPoint(0, 0);
    const second = newNode(2, 100, 100);
    second.topLeft = newPoint(50, 50);
    const third = newNode(3, 25, 25);
    third.topLeft = newPoint(1_000, 1_000);
    for (const node of [first, second, first, third]) addNodeUnchecked(graph, node);
    const want = legacyOverlaps(graph);
    const set = buildExistingOverlapSet(
      graph,
      new WorkGuard('TransactionDuplicateReferenceTest', MAX_TRANSACTION_WORK_UNITS)
    );
    expect(setPairs(set, false)).toEqual(want.near);
    expect(setPairs(set, true)).toEqual(want.exact);
    expect(hasSelfPair(set, first)).toBe(false);
  });

  it('the reference limit counts every reference', () => {
    const graph = newGraph();
    for (let i = 0; i < 5; i++) {
      const node = newNode(i + 1, 10, 10);
      node.topLeft = newPoint(0, 0);
      addNodeUnchecked(graph, node);
    }
    // Ten pairs, each held twice in each relation: 40 directed references.
    expect(() =>
      buildExistingOverlapSet(graph, new WorkGuard('TransactionReferenceTest', 1_000), 39)
    ).toThrow('overlap references exceed limit 39');
    const set = buildExistingOverlapSet(
      graph,
      new WorkGuard('TransactionReferenceTest', 1_000),
      40
    );
    expect(setPairs(set, false).size).toBe(10);
    expect(setPairs(set, true).size).toBe(10);
  });

  it('supports the most nodes when they are far apart', () => {
    const graph = newGraph();
    for (let i = 0; i < MAX_ENGINE_NODES; i++) {
      const node = newNode(i + 1, 10, 10);
      node.topLeft = newPoint(i * 1_000, (i % 17) * 1_000);
      addNodeUnchecked(graph, node);
    }
    const set = newTransactionOn(graph).priorGraphState.existingOverlaps as ExistingOverlapSet;
    expect(setPairs(set, false).size).toBe(0);
    expect(setPairs(set, true).size).toBe(0);
  });

  it('records a node once however many groups hold it', () => {
    const graph = newGraph();
    for (let i = 0; i < 4_000; i++) {
      const node = newNode(i + 1, 10, 10);
      node.topLeft = newPoint(i * 1_000, 0);
      addNodeUnchecked(graph, node);
    }
    const [first, second] = graph.nodes as [Node, Node];
    graph.clusters.set(first, {
      vessel: first,
      nodes: graph.nodes,
      graph,
      arrangement: '',
      desiredArrangement: '',
      edgeAbductions: [],
      padding: 0,
      fixedSize: false,
      container: undefined,
    });
    graph.sequences.set(second, {
      vessel: second,
      nodes: graph.nodes,
      graph,
      edgeAbductions: [],
      container: undefined,
    });
    expect(newTransactionOn(graph).priorGraphState.slots.size()).toBe(4_000);
  });

  it('a failed state update rolls back the accepted change', () => {
    const graph = newGraph();
    const node = newNode(1, 10, 10);
    const originalTopLeft = newPoint(1, 2);
    node.topLeft = originalTopLeft;
    addNodeUnchecked(graph, node);
    const txn = newTransactionOn(graph);
    addOp(txn, () => {
      node.topLeft = newPoint(100, 200);
    });
    expect(commitTransaction(txn)).toBeUndefined();
    clearTransaction(txn);
    const lowLimit = new WorkGuard('TransactionUpdateStateTest', 1);
    lowLimit.step();
    txn.guard = lowLimit;
    expect(() => updateTransactionState(txn)).toThrow('work exceeds limit 1');
    expect(node.topLeft).toBe(originalTopLeft);
    expect(node.topLeft).toEqual({ x: 1, y: 2 });
  });

  it('scans non-finite or negative-sized boxes in buildPostStateOverlapCandidates', () => {
    const graph = newGraph();
    const invalid = newNode(1, 20, 20);
    invalid.topLeft = newPoint(0, 0);
    const valid = newNode(2, 20, 20);
    valid.topLeft = newPoint(5, 5);
    const far = newNode(3, 20, 20);
    far.topLeft = newPoint(5_000, 5_000);
    addNodeUnchecked(graph, invalid);
    addNodeUnchecked(graph, valid);
    addNodeUnchecked(graph, far);
    const txn = newTransactionOn(graph);
    invalid.width = -10;
    buildPostStateOverlapCandidates(txn, false);
    expect(txn.scratch.overlapInvalidBoxes[0]).toBe(true);
    expect(txn.scratch.overlapCandidates[0]).toEqual([1]);
    txn.scratch.dirtyNodeMarks = [false, false, true];
    buildPostStateOverlapCandidates(txn, true);
    expect(txn.scratch.overlapCandidates[0]).toBeUndefined();
  });
});
