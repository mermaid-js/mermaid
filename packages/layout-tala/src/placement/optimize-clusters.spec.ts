// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/cluster_optimization_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/cluster_optimization_test.go and
// cluster_optimization_atomicity_test.go (d2 411e9ce52): the `OptimizeClusters` stage.
// TestFlipClustersGapReduce, TestOptimizeClustersWorkLimitRestoresDesiredArrangement,
// TestOptimizeClustersPanicRestoresAcceptedFlip,
// TestOptimizeClustersLaterClusterFailureRestoresEarlierCluster,
// TestOptimizeClustersCancellationRestoresPlacementCosts,
// TestOptimizeClustersCancellationRestoresComputedCellSize,
// TestOptimizeClustersChargesPlacementCostSnapshotOnce,
// TestOptimizeClustersRejectedFlipRetainsDesiredArrangement,
// TestOptimizeClustersSuccessCommitsStage and the empty-graph half of
// TestOptimizeClustersEmptyGraphPreservesContextPreflight.
//
// Go interrupts the stage from a context's `Err`, by cancelling or panicking; the port has no
// cancellation (README "Context"), so each interruption is a throw from the cluster's
// abductions, which the scoring reads, at the moment Go's probe fires. That makes
// TestOptimizeClustersCancellationRestoresAcceptedFlip the panic test, ported once.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { COLUMN, ROW } from '../layoutgraph/cluster.ts';
import type { Cluster, EdgeAbduction } from '../layoutgraph/cluster.ts';
import {
  edgeLengthCacheEntries,
  lookupEdgeLengthCost,
  restoreRoutingCosts,
  routingCosts,
  storeEdgeLengthCost,
} from '../layoutgraph/graph-costs.ts';
import { computeCellSize } from '../layoutgraph/graph-cell-size.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { clusterRdfsOrder } from '../layoutgraph/refinement-access.ts';
import { contextWithTransactionWorkGuard, newRunContext } from '../layoutgraph/run-context.ts';
import { MAX_TRANSACTION_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import { addCluster } from '../grouping/clusters.ts';
import { placementOptimizeClusters } from './cluster-optimization.ts';
import { abductClusterEdgesForFixture } from './container-orientation-spec-helpers.ts';

const CACHE_SENTINEL = 0xc1a57en;

function placed(id: number, x: number, y: number, w: number, h: number): Node {
  const node = newNode(id, w, h);
  node.topLeft = newPoint(x, y);
  return node;
}

interface Fixture {
  cluster: Cluster;
  nodes: Node[];
}

/**
 * Go's `addOptimizeClustersFixture`: `a` above a column cluster of two nodes, `b` below, each
 * joined to both members, so the cluster wants to be a row.
 */
function addFixture(graph: Graph, id: number, x: number): Fixture {
  const a = placed(id, x, 1000, 200, 100);
  const c1 = placed(id + 2, x, 1220, 200, 100);
  const c2 = placed(id + 3, x, 1440, 200, 100);
  const b = placed(id + 1, x, 1660, 200, 100);
  for (const node of [a, b, c1, c2]) addNewNodeToContainer(graph, undefined, node);
  connect(graph, a, c1);
  connect(graph, a, c2);
  connect(graph, c1, b);
  connect(graph, c2, b);
  const vessel = placed(id + 4, x, 1220, 200, 320);
  const cluster: Cluster = {
    nodes: [c1, c2],
    vessel,
    graph,
    container: undefined,
    arrangement: COLUMN,
    desiredArrangement: COLUMN,
    padding: 0,
    edgeAbductions: [],
    fixedSize: false,
  };
  vessel.isClusterVessel = true;
  addCluster(graph, cluster);
  abductClusterEdgesForFixture(cluster);
  return { cluster, nodes: [a, b, c1, c2, vessel] };
}

/** Go's `newOptimizeClustersFixtures`. */
function newFixtures(count: number): { graph: Graph; fixtures: Fixture[] } {
  const graph = newGraph();
  const fixtures: Fixture[] = [];
  for (let i = 0; i < count; i++) fixtures.push(addFixture(graph, 10 * i + 1, 1000 + 5000 * i));
  graph.cellSize = 200;
  storeEdgeLengthCost(graph, CACHE_SENTINEL, 17);
  restoreRoutingCosts(graph, { crossing: 3, turn: 5, nonCenterPort: 7 });
  return { graph, fixtures };
}

/** Go's `captureOptimizeClustersState` and `assertRestored`. */
function captureState(graph: Graph, fixtures: readonly Fixture[]): () => void {
  const nodes = fixtures.flatMap((f) =>
    f.nodes.map((node) => {
      const pointer = node.topLeft as Point;
      return { node, pointer, value: { ...pointer }, width: node.width, height: node.height };
    })
  );
  const clusters = fixtures.map(({ cluster }) => ({
    cluster,
    arrangement: cluster.arrangement,
    desired: cluster.desiredArrangement,
    padding: cluster.padding,
  }));
  const cellSize = graph.cellSize;
  const costs = routingCosts(graph);
  const cacheValue = lookupEdgeLengthCost(graph, CACHE_SENTINEL);
  const cacheCount = edgeLengthCacheEntries(graph);
  return () => {
    for (const { node, pointer, value, width, height } of nodes) {
      expect(node.topLeft, `node ${String(node.id)}`).toBe(pointer);
      expect(pointer, `node ${String(node.id)}`).toEqual(value);
      expect([node.width, node.height]).toEqual([width, height]);
    }
    for (const { cluster, arrangement, desired, padding } of clusters) {
      expect([cluster.arrangement, cluster.desiredArrangement, cluster.padding]).toEqual([
        arrangement,
        desired,
        padding,
      ]);
    }
    expect(graph.cellSize).toBe(cellSize);
    expect(routingCosts(graph)).toEqual(costs);
    expect(lookupEdgeLengthCost(graph, CACHE_SENTINEL)).toBe(cacheValue);
    expect(edgeLengthCacheEntries(graph)).toBe(cacheCount);
  };
}

/**
 * Makes reading `cluster`'s abductions throw `error` once `when` holds, where Go's context
 * probe fires. Returns whether it fired.
 */
function interruptWhen(cluster: Cluster, when: () => boolean, error: Error): () => boolean {
  let abductions: EdgeAbduction[] = cluster.edgeAbductions;
  let observed = false;
  Object.defineProperty(cluster, 'edgeAbductions', {
    get: () => {
      if (!when()) return abductions;
      observed = true;
      throw error;
    },
    set: (value: EdgeAbduction[]) => {
      abductions = value;
    },
  });
  return () => observed;
}

const ctx = () => newRunContext('OptimizeClustersTest');

describe('placementOptimizeClusters', () => {
  it('flips a column to a row and closes the gaps (TestFlipClustersGapReduce)', () => {
    const graph = newGraph();
    const a = placed(1, 1000, 1000, 200, 100);
    const c1 = placed(3, 1000, 1220, 200, 100);
    const c2 = placed(4, 1000, 1440, 200, 100);
    const b = placed(2, 1000, 1660, 200, 100);
    for (const node of [a, b, c1, c2]) addNewNodeToContainer(graph, undefined, node);
    computeCellSize(graph);
    connect(graph, a, c1);
    connect(graph, a, c2);
    connect(graph, c1, b);
    connect(graph, c2, b);
    const vessel = placed(5, 1000, 1220, 200, 320);
    const cluster: Cluster = {
      nodes: [c1, c2],
      vessel,
      graph,
      container: undefined,
      arrangement: COLUMN,
      desiredArrangement: ROW,
      padding: 0,
      edgeAbductions: [],
      fixedSize: false,
    };
    vessel.isClusterVessel = true;
    addCluster(graph, cluster);
    abductClusterEdgesForFixture(cluster);

    placementOptimizeClusters(ctx(), graph);
    expect(a.topLeft?.y).toBe(1000);
    expect(c1.topLeft?.y).toBe(c2.topLeft?.y);
    expect(b.topLeft?.y).toBeLessThan(1750);
  });

  it('puts the desired arrangement back past the work limit (TestOptimizeClustersWorkLimitRestoresDesiredArrangement)', () => {
    const { graph, fixtures } = newFixtures(1);
    const assertRestored = captureState(graph, fixtures);
    const guard = new WorkGuard('OptimizeClustersAtomicity', MAX_TRANSACTION_WORK_UNITS);
    guard.setLimit(1);
    expect(() =>
      placementOptimizeClusters(contextWithTransactionWorkGuard(ctx(), guard), graph)
    ).toThrow('work exceeds limit 1');
    expect(guard.used).toBe(2);
    assertRestored();
  });

  it('puts an accepted flip back when scoring throws (TestOptimizeClustersPanicRestoresAcceptedFlip)', () => {
    const { graph, fixtures } = newFixtures(1);
    const assertRestored = captureState(graph, fixtures);
    const cluster = (fixtures[0] as Fixture).cluster;
    const sentinel = new Error('OptimizeClusters panic');
    const observed = interruptWhen(cluster, () => cluster.arrangement === ROW, sentinel);
    expect(() => placementOptimizeClusters(ctx(), graph)).toThrow(sentinel);
    expect(observed()).toBe(true);
    assertRestored();
  });

  it('puts an earlier cluster back when a later one fails (TestOptimizeClustersLaterClusterFailureRestoresEarlierCluster)', () => {
    const { graph, fixtures } = newFixtures(2);
    const assertRestored = captureState(graph, fixtures);
    const [earlier, later] = fixtures as [Fixture, Fixture];
    const order = clusterRdfsOrder(graph);
    expect(order).toHaveLength(2);
    expect(order[0]).toBe(earlier.cluster.vessel);
    const observed = interruptWhen(
      later.cluster,
      () => earlier.cluster.arrangement === ROW && later.cluster.desiredArrangement === ROW,
      new Error('later cluster')
    );
    expect(() => placementOptimizeClusters(ctx(), graph)).toThrow('later cluster');
    expect(observed()).toBe(true);
    assertRestored();
  });

  it('puts the placement costs back (TestOptimizeClustersCancellationRestoresPlacementCosts)', () => {
    const { graph, fixtures } = newFixtures(1);
    const assertRestored = captureState(graph, fixtures);
    const entries = edgeLengthCacheEntries(graph);
    const observed = interruptWhen(
      (fixtures[0] as Fixture).cluster,
      () => edgeLengthCacheEntries(graph) > entries,
      new Error('after cache write')
    );
    expect(() => placementOptimizeClusters(ctx(), graph)).toThrow('after cache write');
    expect(observed()).toBe(true);
    assertRestored();
  });

  it('puts a computed cell size back (TestOptimizeClustersCancellationRestoresComputedCellSize)', () => {
    const { graph, fixtures } = newFixtures(1);
    const fixture = fixtures[0] as Fixture;
    // Both outside nodes are offset, so the row alignment moves the vessel and reaches the gap
    // reduction that computes the cell size.
    (fixture.nodes[0]!.topLeft as Point).x += 200;
    (fixture.nodes[1]!.topLeft as Point).x += 200;
    graph.cellSize = 0;
    const assertRestored = captureState(graph, fixtures);
    const observed = interruptWhen(
      fixture.cluster,
      () => graph.cellSize !== 0,
      new Error('after cell size')
    );
    expect(() => placementOptimizeClusters(ctx(), graph)).toThrow('after cell size');
    expect(observed()).toBe(true);
    assertRestored();
  });

  it('charges the placement-cost snapshot once (TestOptimizeClustersChargesPlacementCostSnapshotOnce)', () => {
    const workWith = (extra: number): number => {
      const { graph } = newFixtures(2);
      for (let i = 0; i < extra; i++) {
        storeEdgeLengthCost(graph, CACHE_SENTINEL + BigInt(i) + 1n, i);
      }
      const guard = new WorkGuard('OptimizeClustersCacheCharge', MAX_TRANSACTION_WORK_UNITS);
      placementOptimizeClusters(contextWithTransactionWorkGuard(ctx(), guard), graph);
      return guard.used;
    };
    expect(workWith(8) - workWith(0)).toBe(8);
  });

  it('keeps the desired arrangement of a flip its neighbours block (TestOptimizeClustersRejectedFlipRetainsDesiredArrangement)', () => {
    const { graph, fixtures } = newFixtures(1);
    const fixture = fixtures[0] as Fixture;
    addNewNodeToContainer(graph, undefined, placed(100, 900, 1220, 90, 100));
    addNewNodeToContainer(graph, undefined, placed(101, 1210, 1220, 200, 100));
    expect(placementOptimizeClusters(ctx(), graph)).toBe(false);
    expect(fixture.cluster.arrangement).toBe(COLUMN);
    expect(fixture.cluster.desiredArrangement).toBe(ROW);
  });

  it('keeps an accepted flip (TestOptimizeClustersSuccessCommitsStage)', () => {
    const { graph, fixtures } = newFixtures(1);
    const fixture = fixtures[0] as Fixture;
    const pointers = fixture.nodes.map((node) => node.topLeft);
    expect(placementOptimizeClusters(ctx(), graph)).toBe(true);
    expect(fixture.cluster.arrangement).toBe(ROW);
    expect(fixture.cluster.desiredArrangement).toBe(ROW);
    fixture.nodes.forEach((node, i) => expect(node.topLeft).toBe(pointers[i]));
  });

  it('changes nothing in an empty graph (TestOptimizeClustersEmptyGraphPreservesContextPreflight)', () => {
    expect(placementOptimizeClusters(ctx(), newGraph())).toBe(false);
  });
});
