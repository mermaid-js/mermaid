// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/sized_optimizer_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/sized_optimizer_test.go (d2
// 411e9ce52): `TestMedianPoint`, `TestSizedOptimizerDoesNotTruncateLargeParallelEdgeRequirements`,
// `TestSizedFindClosestUnoccupiedDistance`, `TestFindClosestUnoccupiedDistanceNoConnections`,
// `TestSizedOptimizerGetPlacementPoints`, `TestMoveNodeToBest`, `TestBestSwapCandidate` and
// `TestHubSpokeSuppressionRestoresExactEdgeSliceOnCancellation` (its cancellation is a callback
// that throws here). `TestIterPlacementsAroundPoint` is in optimizer-placements.spec.ts.
//
// Not ported: `TestSizedSwapRestoresPositionsOnSymmetryCancellation`, a test of context
// cancellation, which the port does not have.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { GoRand } from '../go-rand/index.ts';
import { computeCellSize } from '../layoutgraph/graph-cell-size.ts';
import { addNodeUnchecked, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { MAX_OPTIMIZATION_WORK_UNITS, OptimizationWorkGuard } from '../limits/optimization.ts';
import { moveNodeToBestAfterSearch } from './optimizer-move.ts';
import { rebuildSpatialIndex } from './optimizer-spatial-index.ts';
import { newSizedOptimizer, withHubSpokesSuppressed } from './sized-optimizer.ts';
import type { SizedOptimizer } from './sized-optimizer.ts';

function testContext(): RunContext {
  return newRunContext('test');
}

function localGuard(): OptimizationWorkGuard {
  return new OptimizationWorkGuard('LocalOptimize', MAX_OPTIMIZATION_WORK_UNITS);
}

function addPlaced(g: Graph, id: number, x: number, y: number): Node {
  const node = newNode(id, 50, 50);
  addNodeUnchecked(g, node);
  node.topLeft = newPoint(x, y);
  return node;
}

/**
 * The tests' star: n5 at the top left joined to n1 (right of it), n2 (below it), n3 (right of
 * n2) and n4 (below the gap); `n3` and `n5` move those two.
 */
function starGraph(
  n3: Point = newPoint(200, 100),
  n5: Point = newPoint(0, 0),
  connected = true
): { g: Graph; nodes: Node[] } {
  const g = newGraph();
  const nodes = [
    addPlaced(g, 1, 100, 0),
    addPlaced(g, 2, 0, 100),
    addPlaced(g, 3, n3.x, n3.y),
    addPlaced(g, 4, 100, 200),
    addPlaced(g, 5, n5.x, n5.y),
  ];
  if (connected) {
    for (const n of nodes.slice(0, 4)) connect(g, n, nodes[4] as Node);
  }
  computeCellSize(g);
  return { g, nodes };
}

function optimizerOf(g: Graph): SizedOptimizer {
  return newSizedOptimizer(testContext(), g, undefined, undefined, new GoRand(1), []);
}

/** Go's `findClosestUnoccupiedDistanceForTest`. */
function closestUnoccupied(optim: SizedOptimizer, node: Node, p: Point): number {
  const guard = localGuard();
  rebuildSpatialIndex(optim, guard);
  return optim.findClosestUnoccupiedDistanceGuarded(node, p, true, undefined, guard);
}

/** Go's `moveNodeToBestForTest`. */
function moveToBest(optim: SizedOptimizer, node: Node, points: Point[]): boolean {
  const guard = localGuard();
  rebuildSpatialIndex(optim, guard);
  return moveNodeToBestAfterSearch(optim, testContext(), node, points, false, guard);
}

/** Go's `bestSwapCandidateForTest`. */
function bestSwap(optim: SizedOptimizer, node: Node): Node | undefined {
  const guard = localGuard();
  rebuildSpatialIndex(optim, guard);
  return optim.bestSwapCandidate(testContext(), node, undefined, guard);
}

describe('sized optimizer', () => {
  it('puts the median point at the neighbours median (TestMedianPoint)', () => {
    const { g, nodes } = starGraph();
    const optim = optimizerOf(g);
    const median = optim.medianPointGuarded(nodes[4] as Node, 0, [], localGuard());
    expect(median).toEqual(newPoint(125, 125));
  });

  it('keeps large parallel-edge requirements (TestSizedOptimizerDoesNotTruncateLargeParallelEdgeRequirements)', () => {
    const g = newGraph();
    g.cellSize = 100;
    const from = newNode(1, 50, 50);
    const to = newNode(2, 50, 50);
    addNodeUnchecked(g, from);
    addNodeUnchecked(g, to);
    from.topLeft = newPoint(0, 0);
    to.topLeft = newPoint(100, 0);
    for (let i = 0; i < 256; i++) {
      const edge = connect(g, from, to);
      edge.minWidth = 5000;
      edge.minHeight = 6000;
    }
    newSizedOptimizer(testContext(), g, undefined, undefined, new GoRand(1), []);
    const requirements = from.longDistanceNeighborRequirements?.get(to);
    expect(requirements).toEqual({ edgeCount: 256, maxWidth: 5000, maxHeight: 6000 });
  });

  it('finds the closest unoccupied distance among connected nodes (TestSizedFindClosestUnoccupiedDistance)', () => {
    const { g, nodes } = starGraph();
    const n5 = nodes[4] as Node;
    let optim = optimizerOf(g);
    // The node's own position is not occupied.
    expect(closestUnoccupied(optim, n5, n5.topLeft as Point)).toBe(0);
    // At (100, 100) n5 is 50 from the others, less than the connected nodes' delta of 60.
    expect(closestUnoccupied(optim, n5, newPoint(100, 100))).toBe(4);
    // n4's position is occupied, and the padding rules out its adjacent cells.
    expect(closestUnoccupied(optim, n5, newPoint(100, 200))).toBe(3);

    // n6 at the centre: neither it nor its adjacent cells can be used.
    addPlaced(g, 6, 100, 100);
    computeCellSize(g);
    optim = optimizerOf(g);
    expect(closestUnoccupied(optim, n5, newPoint(100, 100))).toBe(4);
  });

  it('finds the closest unoccupied distance among unconnected nodes (TestFindClosestUnoccupiedDistanceNoConnections)', () => {
    const { g, nodes } = starGraph(undefined, undefined, false);
    const n5 = nodes[4] as Node;
    let optim = optimizerOf(g);
    expect(closestUnoccupied(optim, n5, n5.topLeft as Point)).toBe(0);
    // Unconnected, (100, 100) is a valid position.
    expect(closestUnoccupied(optim, n5, newPoint(100, 100))).toBe(0);
    // Boundary contact is valid for disconnected nodes: one cell reaches a spot beside n4.
    expect(closestUnoccupied(optim, n5, newPoint(100, 200))).toBe(1);

    addPlaced(g, 6, 100, 100);
    computeCellSize(g);
    optim = optimizerOf(g);
    expect(closestUnoccupied(optim, n5, newPoint(100, 100))).toBe(3);
  });

  it('generates placement points on cell multiples (TestSizedOptimizerGetPlacementPoints)', () => {
    const { g, nodes } = starGraph();
    const optim = optimizerOf(g);
    const points = optim.fillPlacementPointsGuarded(
      { node: nodes[4] as Node, median: newPoint(100, 100), minUnocc: 1, minimizingSelf: true },
      localGuard()
    );
    // Go's TODO: (d + 1)^2 = 4 points would be right; this is what the generator gives.
    expect(points).toHaveLength(24);
    // Go compares with ==, so a -0 remainder counts as 0.
    for (const p of points) {
      expect(p.x % optim.cellSize === 0).toBe(true);
      expect(p.y % optim.cellSize === 0).toBe(true);
    }
  });

  it('moves a node to its best valid point (TestMoveNodeToBest)', () => {
    const { g, nodes } = starGraph();
    const n5 = nodes[4] as Node;
    const optim = optimizerOf(g);
    // (100, 100) is invalid, so n5 stays.
    expect(moveToBest(optim, n5, [newPoint(0, 0), newPoint(100, 100)])).toBe(false);
    // (300, 200) overlaps n3 with the connected nodes' padding: (350, 200) is the best.
    const points = [newPoint(300, 200), newPoint(400, 200), newPoint(350, 200)];
    expect(moveToBest(optim, n5, points)).toBe(true);
    expect(n5.topLeft).toEqual(newPoint(350, 200));
  });

  it('finds a swap candidate only where the delta allows one (TestBestSwapCandidate)', () => {
    const { g, nodes } = starGraph(newPoint(250, 100), newPoint(350, 200));
    const [, , n3, , n5] = nodes as [Node, Node, Node, Node, Node];
    const optim = optimizerOf(g);
    // A cell smaller than the connected-node delta leaves no legal adjacent swap.
    expect(bestSwap(optim, n5)).toBeUndefined();
    // A larger cell makes the adjacent position satisfy the delta.
    g.cellSize = 100;
    n5.topLeft = newPoint(400, 100);
    expect(bestSwap(optim, n5)).toBe(n3);
  });

  it('restores the hub edge list when the callback fails (TestHubSpokeSuppressionRestoresExactEdgeSliceOnCancellation)', () => {
    const g = newGraph();
    const hub = newNode(1, 10, 10);
    const spoke = newNode(2, 10, 10);
    const other = newNode(3, 10, 10);
    hub.topLeft = newPoint(0, 0);
    spoke.topLeft = newPoint(20, 0);
    other.topLeft = newPoint(40, 0);
    for (const n of [hub, spoke, other]) addNodeUnchecked(g, n);
    connect(g, hub, spoke);
    connect(g, hub, other);
    computeCellSize(g);

    const originalEdges = hub.edges;
    const copy = [...originalEdges];
    expect(() => {
      withHubSpokesSuppressed(hub, [spoke], localGuard(), () => {
        expect(hub.edges).toHaveLength(originalEdges.length - 1);
        throw new Error('callback failure');
      });
    }).toThrow('callback failure');
    expect(hub.edges).toBe(originalEdges);
    expect(hub.edges).toEqual(copy);
  });
});
