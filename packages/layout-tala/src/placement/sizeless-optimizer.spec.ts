// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/sizeless_optimizer_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/sizeless_optimizer_test.go (d2
// 411e9ce52): TestPlacementPoints, TestFindClosestUnoccupiedDistance, TestCanOptimizeNode,
// TestSwapCandidates and TestOptimize. TestSizelessOptimizerRebuildsOccupancyAfterCancellation is
// not ported: the port has no cancellation (README, "Context").
//
// Also ported, from optimizer_unoccupied_test.go: TestSizelessOccupiedLogMatchesSnapshot. Go runs
// each pass twice, with the change log and with its test switch `sizelessSnapshotOccupied` (a full
// copy of `occupied`), and compares. The switch is module state and is not ported, so the spec
// checks what both must give: a pass that fails leaves `occupied` and every position as they were
// before it.
// cspell:ignore optim sizeless Sizeless

import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { GoRand } from '../go-rand/index.ts';
import { computeCellSize } from '../layoutgraph/graph-cell-size.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { newTree } from '../layoutgraph/tree.ts';
import { MAX_OPTIMIZATION_WORK_UNITS, OptimizationWorkGuard } from '../limits/optimization.ts';
import { randomOptimizerGraph } from './optimizer-spec-helpers.ts';
import { canOptimizeNodeGuarded, newSizelessOptimizer } from './sizeless-optimizer.ts';
import type { SizelessOptimizer } from './sizeless-optimizer.ts';

const ctx = newRunContext('sizeless optimizer spec');

function placed(g: Graph, id: number, x: number, y: number): Node {
  const node = newNode(id, 10, 10);
  node.topLeft = newPoint(x, y);
  return addNode(g, node);
}

/**
 * The five nodes of Go's tests, n5 at the origin:
 *
 *     n5 n1
 *     n2    n4
 *        n3
 */
function crossGraph(n5Id: number): { g: Graph; n: Node[] } {
  const g = newGraph();
  const n1 = placed(g, 1, 1, 0);
  const n2 = placed(g, 2, 0, 1);
  const n3 = placed(g, 3, 1, 2);
  const n4 = placed(g, 4, 2, 1);
  const n5 = placed(g, n5Id, 0, 0);
  return { g, n: [n1, n2, n3, n4, n5] };
}

function starGraph(n5Id: number): { g: Graph; n: Node[] } {
  const graph = crossGraph(n5Id);
  const [n1, n2, n3, n4, n5] = graph.n as [Node, Node, Node, Node, Node];
  for (const n of [n1, n2, n3, n4]) connect(graph.g, n, n5);
  return graph;
}

function optimizeGuard(): OptimizationWorkGuard {
  return new OptimizationWorkGuard('sizelessOptimizer.optimize', MAX_OPTIMIZATION_WORK_UNITS);
}

function canOptimizeNode(n: Node, g: Graph): boolean {
  return canOptimizeNodeGuarded(
    n,
    g,
    new OptimizationWorkGuard('sizelessOptimizer', MAX_OPTIMIZATION_WORK_UNITS)
  );
}

function swapCandidates(optim: SizelessOptimizer, node: Node): Node[] {
  return optim.swapCandidatesGuarded(node, optimizeGuard());
}

function pointsOf(nodes: readonly Node[]): Point[] {
  return nodes.map((n) => ({ x: n.topLeft?.x ?? NaN, y: n.topLeft?.y ?? NaN }));
}

describe('sizelessOptimizer', () => {
  it('lists the free points around the median (TestPlacementPoints)', () => {
    const { g, n } = starGraph(0);
    const n5 = n[4] as Node;
    const optim = newSizelessOptimizer(ctx, g, new GoRand(1));
    const medianPoint = newPoint(2, 2);
    const distance = optim.findClosestUnoccupiedDistance(ctx, n5, medianPoint);
    const points = optim.placementPointsGuarded(n5, medianPoint, distance, optimizeGuard());

    // With d=0 the search returns the median and the two points right of and below it; the
    // points of n3 and n4 are occupied.
    expect(points).toHaveLength(3);
    expect(points).toEqual(
      expect.arrayContaining([newPoint(2, 2), newPoint(2, 3), newPoint(3, 2)])
    );
  });

  it('finds the closest unoccupied distance (TestFindClosestUnoccupiedDistance)', () => {
    const { g, n } = starGraph(0);
    const n5 = n[4] as Node;
    const optim = newSizelessOptimizer(ctx, g, new GoRand(1));
    for (const node of n) expect(optim.isOccupied(node.topLeft as Point)).toBe(true);
    expect(optim.isOccupied(newPoint(1, 1))).toBe(false);
    expect(optim.isOccupied(newPoint(2, 2))).toBe(false);

    // The median is free.
    expect(optim.findClosestUnoccupiedDistance(ctx, n5, newPoint(2, 2))).toBe(0);
    // The median is n3's point.
    expect(optim.findClosestUnoccupiedDistance(ctx, n5, newPoint(1, 2))).toBe(1);
    // n5 moves to the middle, so the median is its own point and every neighbour is taken.
    const topLeft = n5.topLeft as Point;
    topLeft.x = 1;
    topLeft.y = 1;
    optim.resetOccupied();
    expect(optim.findClosestUnoccupiedDistance(ctx, n5, newPoint(1, 1))).toBe(2);
  });

  it('optimizes only free nodes with edges or nears (TestCanOptimizeNode)', () => {
    const g = newGraph();
    let n = newNode(1, 10, 10);
    expect(canOptimizeNode(n, g)).toBe(false);

    n.fixedTopLeft = newPoint(10, 10);
    expect(canOptimizeNode(n, g)).toBe(false);

    n = newNode(3, 10, 10);
    connect(g, n, newNode(2, 10, 10));
    g.nodeToTree = new Map();
    g.nodeToTree.set(n, newTree(n));
    expect(canOptimizeNode(n, g)).toBe(false);

    n = newNode(4, 10, 10);
    connect(g, n, newNode(2, 10, 10));
    expect(canOptimizeNode(n, g)).toBe(true);

    n = newNode(4, 10, 10);
    n.nears.add(newNode(5, 10, 10));
    expect(canOptimizeNode(n, g)).toBe(true);
  });

  it('lists the optimizable neighbours above, below, left and right (TestSwapCandidates)', () => {
    const { g, n } = crossGraph(5);
    const [n1, n2, n3, n4, n5] = n as [Node, Node, Node, Node, Node];
    connect(g, n1, n2);
    connect(g, n3, n4);
    connect(g, n3, n5);
    computeCellSize(g);
    const optim = newSizelessOptimizer(ctx, g, new GoRand(1));

    expect(swapCandidates(optim, n1)).toEqual([n5]);
    expect(swapCandidates(optim, n2)).toEqual([n5]);
    expect(swapCandidates(optim, n4)).toEqual([]);
    expect(swapCandidates(optim, n3)).toEqual([]);
    const fromN5 = swapCandidates(optim, n5);
    expect(fromN5).toHaveLength(2);
    expect(fromN5[0]).toBe(n2);
    expect(fromN5[1]).toBe(n1);

    // A fixed node is not a candidate.
    n1.fixedTopLeft = newPoint(1, 0);
    const afterFix = swapCandidates(optim, n5);
    expect(afterFix).toHaveLength(1);
    expect(afterFix[0]).toBe(n2);
  });

  it('moves the only free node to the middle and keeps it there (TestOptimize)', () => {
    const { g, n } = starGraph(5);
    const [n1, n2, n3, n4] = n as [Node, Node, Node, Node, Node];
    for (const fixed of [n1, n2, n3, n4]) fixed.fixedTopLeft = fixed.topLeft;
    computeCellSize(g);
    const optim = newSizelessOptimizer(ctx, g, new GoRand(1));
    const want = [newPoint(1, 0), newPoint(0, 1), newPoint(1, 2), newPoint(2, 1), newPoint(1, 1)];

    optim.optimize(ctx, 0);
    expect(pointsOf(n)).toEqual(want);
    // A second pass leaves n5 where it is.
    optim.optimize(ctx, 0);
    expect(pointsOf(n)).toEqual(want);
  });
});

function occupiedEntries(optim: SizelessOptimizer, g: Graph): string[] {
  const entries: string[] = [];
  for (const node of g.nodes) {
    const tl = node.topLeft as Point;
    if (optim.occupied.has(tl.x, tl.y)) {
      entries.push(`${tl.x},${tl.y}=${String(optim.occupied.get(tl.x, tl.y)?.id)}`);
    }
  }
  return entries;
}

function state(optim: SizelessOptimizer, g: Graph): string {
  const positions = g.nodes.map((n) => `${n.topLeft?.x},${n.topLeft?.y}`);
  return `size=${optim.occupied.size} occupied=${occupiedEntries(optim, g).join(' ')} positions=${positions.join(' ')}`;
}

describe('sizelessOptimizer occupied log', () => {
  it('restores occupied and the positions after a failed pass (TestSizelessOccupiedLogMatchesSnapshot)', () => {
    let failures = 0;
    let passes = 0;
    for (let trial = 0; trial < 150; trial++) {
      const seed = 9000 + trial;
      const random = new GoRand(seed);
      const { g, nodes } = randomOptimizerGraph(random, 2 + random.intn(10));
      for (const n of nodes) n.topLeft = newPoint(random.intn(12), random.intn(12));
      const optim = newSizelessOptimizer(ctx, g, new GoRand(seed));
      for (let pass = 0; pass < 6; pass++) {
        let limit = MAX_OPTIMIZATION_WORK_UNITS;
        if (random.intn(3) === 0) limit = random.intn(3000);
        const before = state(optim, g);
        let failed = false;
        try {
          optim.optimizeWithLimit(ctx, 1.5, limit);
        } catch {
          failed = true;
        }
        if (failed) {
          failures++;
          expect(state(optim, g), `trial ${trial} pass ${pass}`).toBe(before);
        } else {
          passes++;
        }
      }
    }
    // Go's run logs "138 failed passes, 762 passes".
    expect({ failures, passes }).toEqual({ failures: 138, passes: 762 });
  });
});
