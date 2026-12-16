// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/gap_noop_replay_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/gap_noop_replay_test.go
// (d2 411e9ce52): `TestGapNormalizationNoopReplayIsUsed` and
// `TestGapNormalizationNoopReplayMatchesBaseline`, with Go's `gapNormalizationBaseline` and
// `normalizeGapsBaseline` (the stage as it was before the replay) as helpers here.
// `TestNearestBetweenConnectedMatchesOrderedList` is in gapreduction-between.spec.ts.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { GoRand } from '../go-rand/rand.ts';
import { syncClusters } from '../layoutgraph/cluster-geometry.ts';
import { computeCellSize } from '../layoutgraph/graph-cell-size.ts';
import { resetTurnCost } from '../layoutgraph/graph-costs.ts';
import { allDescendantNodes } from '../layoutgraph/graph-placement.ts';
import {
  addNewNodeToContainer,
  addNodeUnchecked,
  connect,
  containerRdfsOrder,
  newGraph,
} from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { compareEntityIds } from '../layoutgraph/id.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { ensureTransactionWorkGuard, newRunContext } from '../layoutgraph/run-context.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { syncSequences } from '../layoutgraph/sequence-geometry.ts';
import {
  addOp,
  clearTransaction,
  cloneGeometryTransaction,
  commitTransaction,
  newRequestTransaction,
  updateTransactionState,
} from '../layoutgraph/transaction.ts';
import type { Transaction } from '../layoutgraph/transaction.ts';
import { BACKWARD_DIRECTION, FORWARD_DIRECTION, HORIZONTAL_AXIS, VERTICAL_AXIS } from './axis.ts';
import type { LayoutAxis, TraversalDirection } from './axis.ts';
import { GapNoopReplay } from './gap-noop-replay.ts';
import { placementGapNormalization, reduceGapToNeighbors } from './gapreduction.ts';
import { normalizeGapsReplaying } from './stages.ts';

/**
 * Go's `newGapReplayGraph`: many unconnected boxes (whose gap reduction is a no-op), a few
 * far-apart connected chains (which move), and optionally a container with connected children.
 */
function newGapReplayGraph(seed: number, withContainer: boolean): Graph {
  const random = new GoRand(seed);
  const graph = newGraph();
  let id = 1;
  const nodes: Node[] = [];
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 8; col++) {
      const node = newNode(id, 20 + random.intn(40), 20 + random.intn(40));
      id++;
      node.topLeft = newPoint(col * 400 + random.intn(3) * 10, row * 400 + random.intn(3) * 10);
      addNodeUnchecked(graph, node);
      nodes.push(node);
    }
  }
  for (let i = 0; i < 8; i++) {
    const a = nodes[random.intn(nodes.length)] as Node;
    const b = nodes[random.intn(nodes.length)] as Node;
    if (a !== b) connect(graph, a, b);
  }
  if (withContainer) {
    const container = newNode(id, 10, 10);
    id++;
    container.topLeft = newPoint(4000, 0);
    addNodeUnchecked(graph, container);
    const children: Node[] = [];
    for (let i = 0; i < 3; i++) {
      const child = newNode(id, 30, 30);
      id++;
      child.topLeft = newPoint(4100 + i * 600, 100);
      addNewNodeToContainer(graph, container, child);
      children.push(child);
    }
    connect(graph, children[0] as Node, children[1] as Node);
    container.topLeft = newPoint(4050, 50);
    container.width = 1300;
    container.height = 200;
  }
  for (const node of graph.nodes) node.graph = graph;
  computeCellSize(graph);
  return graph;
}

interface BaselineOptions {
  axis: LayoutAxis;
  direction: TraversalDirection;
  costTxn: Transaction;
}

/** Go's `gapNormalizationBaseline`: the operation runs inside the outer commit. */
function gapNormalizationBaseline(
  ctx: RunContext,
  nodes: readonly Node[],
  txn: Transaction,
  g: Graph,
  options: BaselineOptions
): boolean {
  const sortedByConnections = [...nodes];
  sortedByConnections.sort((a, b) => {
    const order = b.edges.length - a.edges.length;
    return order !== 0 ? order : compareEntityIds(a.id, b.id);
  });
  let changed = false;
  for (const node of sortedByConnections) {
    if (g.nodeToTree.has(node)) continue;
    if (node.hierarchy !== undefined) continue;
    const candidateTxn = cloneGeometryTransaction(txn);
    addOp(txn, () => {
      reduceGapToNeighbors(ctx, node, candidateTxn, { ...options, attemptRecoverSymmetry: true });
      return undefined;
    });
    if (commitTransaction(txn) === undefined) {
      updateTransactionState(txn);
      changed = true;
    }
    clearTransaction(txn);
  }
  return changed;
}

/** Go's `normalizeGapsBaseline`. It does not roll back: a failure fails the test. */
function normalizeGapsBaseline(ctx: RunContext, graph: Graph): boolean {
  const guard = ensureTransactionWorkGuard(ctx);
  const txn = newRequestTransaction(graph, ctx, { affectContainers: true });
  const bidirectional = (nodes: readonly Node[], axis: LayoutAxis): boolean => {
    const forward = gapNormalizationBaseline(ctx, nodes, txn, graph, {
      axis,
      direction: FORWARD_DIRECTION,
      costTxn: txn,
    });
    const backward = gapNormalizationBaseline(ctx, nodes, txn, graph, {
      axis,
      direction: BACKWARD_DIRECTION,
      costTxn: txn,
    });
    return forward || backward;
  };
  let changed = false;
  for (const container of containerRdfsOrder(graph, undefined, guard)) {
    const nodes = allDescendantNodes(graph, container, false);
    for (const axis of [HORIZONTAL_AXIS, VERTICAL_AXIS]) {
      changed = bidirectional(nodes, axis) || changed;
    }
  }
  for (const axis of [HORIZONTAL_AXIS, VERTICAL_AXIS]) {
    changed = bidirectional(graph.nodes, axis) || changed;
  }
  resetTurnCost(graph);
  syncSequences(graph);
  syncClusters(graph);
  return changed;
}

interface Outcome {
  graph: Graph;
  changed: boolean;
  units: number;
}

function run(
  seed: number,
  withContainer: boolean,
  normalize: (ctx: RunContext, graph: Graph) => boolean
): Outcome {
  const graph = newGapReplayGraph(seed, withContainer);
  const ctx = newRunContext('GapReplayTest');
  const changed = normalize(ctx, graph);
  return { graph, changed, units: ctx.transactionWork.used };
}

function geometry(graph: Graph): number[][] {
  return graph.nodes.map((node) => [
    node.topLeft?.x ?? Number.NaN,
    node.topLeft?.y ?? Number.NaN,
    node.width,
    node.height,
  ]);
}

describe('gap normalization no-op replay', () => {
  it('replays no-op iterations (TestGapNormalizationNoopReplayIsUsed)', () => {
    const graph = newGapReplayGraph(1, true);
    const ctx = newRunContext('GapReplayTest');
    const txn = newRequestTransaction(graph, ctx, { affectContainers: true });
    const noops = new GapNoopReplay(ensureTransactionWorkGuard(ctx));
    for (const axis of [HORIZONTAL_AXIS, VERTICAL_AXIS]) {
      for (const direction of [FORWARD_DIRECTION, BACKWARD_DIRECTION]) {
        placementGapNormalization(ctx, graph.nodes, txn, graph, {
          axis,
          direction,
          costTxn: txn,
          noops,
        });
      }
    }
    expect(noops.replayed).toBeGreaterThan(0);
  });

  describe.each([false, true])(
    'with container %s (TestGapNormalizationNoopReplayMatchesBaseline)',
    (withContainer) => {
      it.each([1, 2, 3, 4, 5, 6, 7, 8])('seed %d', (seed) => {
        const baseline = run(seed, withContainer, normalizeGapsBaseline);
        for (const replay of [false, true]) {
          const got = run(seed, withContainer, (ctx, graph) =>
            normalizeGapsReplaying(ctx, graph, replay)
          );
          expect(got.changed).toBe(baseline.changed);
          expect(got.units).toBe(baseline.units);
          expect(got.graph.nodes).toHaveLength(baseline.graph.nodes.length);
          // `toEqual` tells -0 from 0, as Go's `Float64bits` comparison does.
          expect(geometry(got.graph)).toEqual(geometry(baseline.graph));
        }
      });
    }
  );
});
