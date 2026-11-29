// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/centered_neighbors_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/centered_neighbors_test.go and
// symmetry_resource_test.go (d2 411e9ce52): TestBalanceSymmetryUsesExactPeerCenterline,
// TestBalanceSymmetryDirectCallSharesAggregateTransactionGuard,
// TestBalanceSymmetryPanicAfterCommitRestoresStage, TestBalanceSymmetrySuccessCommitsStage and
// the empty-graph half of TestBalanceSymmetryEmptyGraphPreservesContextPreflight.
//
// The aggregate-guard test checks, as Go's does, that the limited run stops one unit past the
// baseline run's units.
//
// Not ported: TestBalanceSymmetryCancellationAfterCommitRestoresStage and the cancelled half of
// the empty-graph test, which cancel from a context's `Err` (the port has no cancellation,
// README "Context"). The panic test throws from a node read after the first commit where Go's
// context panics inside the next transaction's start.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { addNodeUnchecked, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { center } from '../layoutgraph/node-geometry.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { contextWithTransactionWorkGuard, newRunContext } from '../layoutgraph/run-context.ts';
import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import { axisScore } from '../placementcost/index.ts';
import { placementBalanceSymmetry, shareCenterAxis } from './symmetry.ts';

describe('placementBalanceSymmetry', () => {
  it.each([false, true])(
    'centres a hub on the exact centre line of mixed-size peers, transposed %s (TestBalanceSymmetryUsesExactPeerCenterline)',
    (transpose) => {
      const g = newGraph();
      const add = (id: number, x: number, y: number, w: number, h: number): Node => {
        const n = transpose ? newNode(id, h, w) : newNode(id, w, h);
        n.topLeft = transpose ? newPoint(y, x) : newPoint(x, y);
        return addNode(g, n);
      };
      const hub = add(1, 300, 400, 80, 60);
      const neighbors = [
        add(2, 0, 220, 80, 60),
        add(3, 250, 200, 80, 100),
        add(4, 375, 220, 80, 60),
      ];
      for (const n of neighbors) connect(g, hub, n);
      // The fixture keeps the bonus AxisScore gives mixed sizes.
      expect(axisScore(neighbors)).toBeGreaterThan(1);
      placementBalanceSymmetry(newRunContext('Test'), g);
      const c = center(hub);
      expect(transpose ? c.y : c.x).toBe(227);
    }
  );

  it('does nothing on an empty graph (TestBalanceSymmetryEmptyGraphPreservesContextPreflight)', () => {
    expect(() => placementBalanceSymmetry(newRunContext('Test'), newGraph())).not.toThrow();
  });
});

/** Go's `transactionBalanceSymmetryGraph`: two stars; the second's edges may be at a column. */
function twoStars(secondQualifies: boolean): Graph {
  const graph = newGraph();
  const addStar = (id: number, x: number, suppress: boolean): void => {
    const hub = newNode(id, 10, 10);
    hub.topLeft = newPoint(x, 40);
    const top = newNode(id + 1, 10, 10);
    top.topLeft = newPoint(x + 100, 0);
    const bottom = newNode(id + 2, 10, 10);
    bottom.topLeft = newPoint(x + 100, 100);
    for (const n of [hub, top, bottom]) addNodeUnchecked(graph, n);
    const first = connect(graph, hub, top);
    const second = connect(graph, hub, bottom);
    if (suppress) {
      first.fromTableColumnIndex = 0;
      second.fromTableColumnIndex = 0;
    }
  };
  addStar(1, 0, false);
  addStar(4, 2_000, !secondQualifies);
  return graph;
}

function positions(graph: Graph): { node: Node; pointer: Point; value: Point }[] {
  return graph.nodes.map((node) => {
    const pointer = node.topLeft as Point;
    return { node, pointer, value: { ...pointer } };
  });
}

function expectPositions(saved: { node: Node; pointer: Point; value: Point }[]): void {
  for (const { node, pointer, value } of saved) {
    expect(node.topLeft).toBe(pointer);
    expect(pointer).toEqual(value);
  }
}

describe('placementBalanceSymmetry atomicity', () => {
  it('charges the context guard and puts every node back past it (TestBalanceSymmetryDirectCallSharesAggregateTransactionGuard)', () => {
    const baselineGuard = new WorkGuard('BalanceSymmetryAggregateTest', MAX_ENGINE_WORK_UNITS);
    baselineGuard.setLimit(1_000_000);
    const baselineGraph = twoStars(false);
    placementBalanceSymmetry(
      contextWithTransactionWorkGuard(newRunContext('Test'), baselineGuard),
      baselineGraph
    );
    expect(baselineGuard.used).toBeGreaterThan(0);
    expect(baselineGraph.nodes[0]?.topLeft?.y).toBe(50);

    const limitedGuard = new WorkGuard('BalanceSymmetryAggregateTest', MAX_ENGINE_WORK_UNITS);
    limitedGuard.setLimit(baselineGuard.used);
    const limitedGraph = twoStars(true);
    const saved = positions(limitedGraph);
    expect(() =>
      placementBalanceSymmetry(
        contextWithTransactionWorkGuard(newRunContext('Test'), limitedGuard),
        limitedGraph
      )
    ).toThrow(`work exceeds limit ${baselineGuard.used}`);
    expect(limitedGuard.used).toBe(baselineGuard.used + 1);
    expectPositions(saved);
  });

  it('puts the first committed move back when a later node throws (TestBalanceSymmetryPanicAfterCommitRestoresStage)', () => {
    const graph = twoStars(true);
    const saved = positions(graph);
    const first = graph.nodes[0] as Node;
    const original = { ...(first.topLeft as Point) };
    const secondHub = graph.nodes[3] as Node;
    const edges = secondHub.edges;
    const sentinel = new Error('balance symmetry panic');
    let observed = false;
    Object.defineProperty(secondHub, 'edges', {
      get: () => {
        if (first.topLeft?.y === original.y) return edges;
        observed = true;
        throw sentinel;
      },
    });
    expect(() => placementBalanceSymmetry(newRunContext('Test'), graph)).toThrow(sentinel);
    expect(observed).toBe(true);
    expectPositions(saved);
  });

  it('keeps both centred hubs (TestBalanceSymmetrySuccessCommitsStage)', () => {
    const graph = twoStars(true);
    const pointers = graph.nodes.map((node) => node.topLeft);
    placementBalanceSymmetry(newRunContext('Test'), graph);
    graph.nodes.forEach((node, i) => expect(node.topLeft).toBe(pointers[i]));
    expect(graph.nodes[0]?.topLeft?.y).toBe(50);
    expect(graph.nodes[3]?.topLeft?.y).toBe(50);
  });
});

describe('shareCenterAxis', () => {
  const at = (x: number, y: number): Node => {
    const n = newNode(1, 10, 10);
    n.topLeft = newPoint(x, y);
    return n;
  };

  it('is true for a row or a column and false for coincident or scattered centres', () => {
    expect(shareCenterAxis([at(0, 0), at(50, 0)])).toBe(true);
    expect(shareCenterAxis([at(0, 0), at(0, 50)])).toBe(true);
    expect(shareCenterAxis([at(0, 0), at(0, 0)])).toBe(false);
    expect(shareCenterAxis([at(0, 0), at(50, 50)])).toBe(false);
  });
});
