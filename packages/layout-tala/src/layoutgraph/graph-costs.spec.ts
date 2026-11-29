// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout), Copyright 2022 Terrastruct Inc.

// Ports of TestCostWeightBits (geometry_policy_test.go) and the snapshot and reset tests of
// placement_cost_test.go (d2 411e9ce52), and tests of the lazily derived costs worked out from
// graph.go. Not ported: TestResetPlacementCostsPreservesCacheModeAndIdentity's disabled-cache
// half and TestPublishDeserializedGraphReplacesPlacementCache: the port's cache is always a map
// and graph JSON is test-only.
import { describe, expect, it } from 'vitest';
import { float64bits, pow } from '../go-math/index.ts';
import {
  CENTER_PORT_MULTIPLIER,
  CROSSING_COST_WEIGHT,
  TURN_PENALTY_MULTIPLIER,
} from './geometry-policy.ts';
import {
  edgeLengthCacheEntries,
  graphCrossingCost,
  graphNonCenterPortCost,
  graphTurnCost,
  halveTurnCost,
  lookupEdgeLengthCost,
  resetTurnCost,
  restorePlacementCosts,
  restoreRoutingCosts,
  routingCosts,
  snapshotPlacementCosts,
  storeEdgeLengthCost,
} from './graph-costs.ts';
import { computeCellSize } from './graph-cell-size.ts';
import { addNewNodeToContainer, connect, newGraph, resetPlacementCosts } from './graph.ts';
import { newNode } from './node.ts';

describe('cost weights', () => {
  it.each([
    ['turn', TURN_PENALTY_MULTIPLIER, pow(50 / 100, 3)],
    ['center port', CENTER_PORT_MULTIPLIER, pow(35 / 100, 3)],
    ['crossing', CROSSING_COST_WEIGHT, pow(48 / 100, 3)],
  ])('%s keeps its float64 bits', (_name, got, want) => {
    expect(float64bits(got)).toBe(float64bits(want));
  });
});

function twoNodes(distance: number) {
  const graph = newGraph();
  const a = newNode(1, 10, 10);
  const b = newNode(2, 10, 10);
  a.topLeft = { x: 0, y: 0 };
  b.topLeft = { x: 10 + distance, y: 0 };
  addNewNodeToContainer(graph, undefined, a);
  addNewNodeToContainer(graph, undefined, b);
  connect(graph, a, b);
  return graph;
}

describe('lazily derived costs', () => {
  it('derives the turn cost from the longest edge, once, until reset', () => {
    const graph = twoNodes(90);
    expect(graph.turnCost).toBe(0);
    expect(graphTurnCost(graph)).toBe(0.125 * 1 * 90);
    // the derived value is kept even when the geometry moves
    (graph.nodes[1] as { topLeft: { x: number } }).topLeft.x = 1000;
    expect(graphTurnCost(graph)).toBe(11.25);
    resetTurnCost(graph);
    expect(graph.turnCost).toBe(0);
    expect(graphTurnCost(graph)).toBe(0.125 * 990);
  });

  it('never goes below the connected node gap', () => {
    expect(graphTurnCost(twoNodes(5))).toBe(0.125 * 60);
  });

  it('is zero without a placed edge', () => {
    const graph = newGraph();
    expect(graphTurnCost(graph)).toBe(0);
    expect(graphCrossingCost(graph)).toBe(0);
    expect(graphNonCenterPortCost(graph)).toBe(0);
    const unplaced = twoNodes(90);
    for (const n of unplaced.nodes) n.topLeft = undefined;
    expect(graphTurnCost(unplaced)).toBe(0);
  });

  it('derives the crossing cost from the weight', () => {
    expect(graphCrossingCost(twoNodes(90))).toBe(CROSSING_COST_WEIGHT * 1 * 90);
  });

  it('takes the larger of the port cost and a third of the smallest node side', () => {
    expect(graphNonCenterPortCost(twoNodes(90))).toBe(CENTER_PORT_MULTIPLIER * 1 * 90);
    // a small edge length against big nodes: the third of the node side wins
    const graph = newGraph();
    const a = newNode(1, 300, 300);
    const b = newNode(2, 300, 300);
    a.topLeft = { x: 0, y: 0 };
    b.topLeft = { x: 310, y: 0 };
    addNewNodeToContainer(graph, undefined, a);
    addNewNodeToContainer(graph, undefined, b);
    connect(graph, a, b);
    expect(graphNonCenterPortCost(graph)).toBe(100);
  });

  it('skips containers when it looks for the smallest node', () => {
    const graph = twoNodes(90);
    const inner = newNode(3, 1, 1);
    inner.topLeft = { x: 0, y: 0 };
    inner.isContainer = true;
    addNewNodeToContainer(graph, undefined, inner);
    expect(graphNonCenterPortCost(graph)).toBe(CENTER_PORT_MULTIPLIER * 90);
  });

  it('halves the turn cost', () => {
    const graph = twoNodes(90);
    graphTurnCost(graph);
    halveTurnCost(graph);
    expect(graph.turnCost).toBe(5.625);
  });
});

describe('placement cost state', () => {
  it('restores a snapshot into the original cache map', () => {
    const graph = newGraph();
    storeEdgeLengthCost(graph, 1n, 10);
    storeEdgeLengthCost(graph, 2n, 20);
    restoreRoutingCosts(graph, { crossing: 30, turn: 40, nonCenterPort: 50 });
    const originalCache = graph.edgeLengthCache;

    const snapshot = snapshotPlacementCosts(graph);

    graph.edgeLengthCache = new Map([[3n, 300]]);
    graph.crossingCost = 300;
    graph.turnCost = 400;
    graph.nonCenterPortCost = 500;
    restorePlacementCosts(snapshot);

    originalCache.set(99n, 990);
    expect(lookupEdgeLengthCost(graph, 99n)).toBe(990);
    originalCache.delete(99n);

    expect(routingCosts(graph)).toEqual({ crossing: 30, turn: 40, nonCenterPort: 50 });
    expect(edgeLengthCacheEntries(graph)).toBe(2);
    expect(lookupEdgeLengthCost(graph, 1n)).toBe(10);
    expect(lookupEdgeLengthCost(graph, 2n)).toBe(20);
  });

  it('rolls back entries stored after the snapshot', () => {
    const graph = newGraph();
    storeEdgeLengthCost(graph, 1n, 10);
    const snapshot = snapshotPlacementCosts(graph);
    storeEdgeLengthCost(graph, 2n, 20);
    storeEdgeLengthCost(graph, 1n, 11);
    restorePlacementCosts(snapshot);
    expect(edgeLengthCacheEntries(graph)).toBe(1);
    expect(lookupEdgeLengthCost(graph, 1n)).toBe(10);
    expect(() => restorePlacementCosts(undefined)).not.toThrow();
  });

  it('resets the costs and keeps the cache map', () => {
    const graph = newGraph();
    const originalCache = graph.edgeLengthCache;
    storeEdgeLengthCost(graph, 1n, 10);
    restoreRoutingCosts(graph, { crossing: 20, turn: 30, nonCenterPort: 40 });
    resetPlacementCosts(graph);
    originalCache.set(2n, 20);
    expect(lookupEdgeLengthCost(graph, 2n)).toBe(20);
    expect(lookupEdgeLengthCost(graph, 1n)).toBeUndefined();
    expect(routingCosts(graph)).toEqual({ crossing: 0, turn: 0, nonCenterPort: 0 });
  });
});

describe('computeCellSize', () => {
  function sized(...sizes: [number, number][]) {
    const graph = newGraph();
    sizes.forEach(([w, h], i) => addNewNodeToContainer(graph, undefined, newNode(i + 1, w, h)));
    computeCellSize(graph);
    return graph.cellSize;
  }
  it('takes the largest side when the sizes are alike', () => {
    expect(sized([100, 60], [80, 100])).toBe(100);
    expect(sized([100.2, 60], [80, 90])).toBe(101);
  });
  it('takes 1.5 of the smallest side when the sizes differ by 3 or more', () => {
    expect(sized([40, 40], [400, 40])).toBe(60);
  });
  it('is at least 10', () => {
    expect(sized([2, 2], [3, 3])).toBe(10);
  });
});
