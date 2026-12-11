// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/gap_normalization_atomicity_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/gap_normalization_atomicity_test.go
// (d2 411e9ce52): `TestNormalizeGapsSuccessCommitsStage`,
// `TestNormalizeGapsChargesPlacementCostSnapshotOnce` and the "empty" case of
// `TestNormalizeGapsPreservesContextAndGraphPreflightOrder`.
//
// Not ported: `TestNormalizeGapsCancellationAfterCommitRestoresStage`,
// `TestNormalizeGapsCancellationAfterNoScoreCommitRestoresStage`,
// `TestNormalizeGapsPanicAfterCommitRestoresStage` and
// `TestNormalizeGapsFinalPollRestoresNoScoreState` interrupt the stage from Go's `ctx.Err()`,
// and the port has no cancellation (README, "Context"). The "nil context", "pre-canceled
// context" and "nil graph" cases of the preflight test have no counterpart: there is no
// cancellation, and the types rule out a missing context or graph. The work-limit case of
// the cache-charge test covers the rollback these tests check.
import { describe, expect, it } from 'vitest';
import type { Point } from '../geo/point.ts';
import { newPoint } from '../geo/point.ts';
import {
  edgeLengthCacheEntries,
  lookupEdgeLengthCost,
  restoreRoutingCosts,
  routingCosts,
  storeEdgeLengthCost,
} from '../layoutgraph/graph-costs.ts';
import type { RoutingCostState } from '../layoutgraph/graph-costs.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { MAX_TRANSACTION_WORK_UNITS } from '../limits/work.ts';
import { IDEAL_GAP_SIZE } from '../placementcost/index.ts';
import { normalizeGaps } from './stages.ts';

// cspell:disable-next-line
const CACHE_SENTINEL = 0x6e6f726d67617073n;

function placed(graph: Graph, id: number, x: number): Node {
  const node = newNode(id, 10, 10);
  node.topLeft = newPoint(x, 0);
  addNode(graph, node);
  return node;
}

/** Go's `newNormalizeGapsAtomicityGraph`: returns the graph and the node that moves. */
function atomicityGraph(extraCacheEntries: number): { graph: Graph; moving: Node } {
  const graph = newGraph();
  const a = placed(graph, 1, 0);
  const b = placed(graph, 2, 1000);
  connect(graph, a, b);
  storeEdgeLengthCost(graph, CACHE_SENTINEL, 17);
  for (let i = 0; i < extraCacheEntries; i++) {
    storeEdgeLengthCost(graph, CACHE_SENTINEL + BigInt(i) + 1n, i);
  }
  restoreRoutingCosts(graph, { crossing: 3, turn: 5, nonCenterPort: 7 });
  return { graph, moving: b };
}

interface StateSnapshot {
  nodes: Map<Node, { topLeft: Point | undefined; x?: number; y?: number; w: number; h: number }>;
  cellSize: number;
  routeCosts: RoutingCostState;
  cache: Map<bigint, number>;
  cacheCount: number;
}

/** Go's `captureNormalizeGapsState`. */
function captureState(graph: Graph): StateSnapshot {
  const nodes: StateSnapshot['nodes'] = new Map();
  for (const node of graph.nodes) {
    const { topLeft } = node;
    nodes.set(node, { topLeft, x: topLeft?.x, y: topLeft?.y, w: node.width, h: node.height });
  }
  const cacheCount = edgeLengthCacheEntries(graph);
  const cache = new Map<bigint, number>();
  for (let i = 0; i < cacheCount; i++) {
    const key = CACHE_SENTINEL + BigInt(i);
    const value = lookupEdgeLengthCost(graph, key);
    if (value !== undefined) cache.set(key, value);
  }
  return { nodes, cellSize: graph.cellSize, routeCosts: routingCosts(graph), cache, cacheCount };
}

/** Go's `(normalizeGapsStateSnapshot).assertRestored`. */
function expectRestored(graph: Graph, snapshot: StateSnapshot): void {
  for (const [node, want] of snapshot.nodes) {
    expect(node.topLeft).toBe(want.topLeft);
    expect(node.topLeft).toBeDefined();
    expect(node.topLeft?.x).toBe(want.x);
    expect(node.topLeft?.y).toBe(want.y);
    expect(node.width).toBe(want.w);
    expect(node.height).toBe(want.h);
  }
  expect(graph.cellSize).toBe(snapshot.cellSize);
  expect(routingCosts(graph)).toEqual(snapshot.routeCosts);
  expect(edgeLengthCacheEntries(graph)).toBe(snapshot.cacheCount);
  for (const [key, want] of snapshot.cache) expect(lookupEdgeLengthCost(graph, key)).toBe(want);
}

/** Go's `normalizeGapsWorkWithExtraCacheEntries`. */
function workWithExtraCacheEntries(extra: number): number {
  const { graph } = atomicityGraph(extra);
  const ctx = newRunContext('NormalizeGapsCacheCharge', MAX_TRANSACTION_WORK_UNITS);
  expect(normalizeGaps(ctx, graph)).toBe(true);
  return ctx.transactionWork.used;
}

/** Go's `normalizeGapsNoScoreWorkWithExtraCacheEntries`. */
function noScoreWorkWithExtraCacheEntries(extra: number): number {
  const graph = newGraph();
  for (let i = 0; i < extra; i++) storeEdgeLengthCost(graph, CACHE_SENTINEL + BigInt(i), i);
  const ctx = newRunContext('NormalizeGapsNoScoreCacheCharge', MAX_TRANSACTION_WORK_UNITS);
  expect(normalizeGaps(ctx, graph)).toBe(false);
  return ctx.transactionWork.used;
}

describe('normalizeGaps', () => {
  it('commits the stage and keeps the moved point object (TestNormalizeGapsSuccessCommitsStage)', () => {
    const { graph, moving } = atomicityGraph(0);
    const pointer = moving.topLeft;

    expect(normalizeGaps(newRunContext('NormalizeGaps'), graph)).toBe(true);

    expect(moving.topLeft).toBe(pointer);
    expect(moving.topLeft?.x).toBe(0 + 10 + IDEAL_GAP_SIZE);
    expect(graph.cellSize).toBe(10);
  });

  it('charges the placement-cost snapshot once (TestNormalizeGapsChargesPlacementCostSnapshotOnce)', () => {
    const extra = 8;
    expect(noScoreWorkWithExtraCacheEntries(extra)).toBe(noScoreWorkWithExtraCacheEntries(0));

    const withoutExtra = workWithExtraCacheEntries(0);
    const withExtra = workWithExtraCacheEntries(extra);
    expect(withExtra - withoutExtra).toBe(extra);

    const { graph } = atomicityGraph(extra);
    const snapshot = captureState(graph);
    const ctx = newRunContext('NormalizeGapsCacheCharge', MAX_TRANSACTION_WORK_UNITS);
    ctx.transactionWork.setLimit(withExtra - 1);

    expect(() => normalizeGaps(ctx, graph)).toThrow(/work exceeds limit/);
    expect(ctx.transactionWork.used).toBe(withExtra);
    expectRestored(graph, snapshot);
  });

  it('leaves an empty graph unchanged (TestNormalizeGapsPreservesContextAndGraphPreflightOrder)', () => {
    expect(normalizeGaps(newRunContext('NormalizeGaps'), newGraph())).toBe(false);
  });
});
