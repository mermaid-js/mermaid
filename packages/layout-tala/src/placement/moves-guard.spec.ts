// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/moves_guard_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/moves_guard_test.go (d2 411e9ce52):
// TestCompactionMoveGuardExactWorkBoundaryRestoresAcceptedMove, with the helpers
// `compactionGuardTestGraph`, `firstCompactionPassWork` and `requireSameGraphNodeGeometry`, and
// `captureExactOptimizerPositions` of optimizer_simplex_hardening_test.go.
//
// Not ported: TestCompactionMoveGuardPanicRestoresExactState and
// TestCompactionMoveCancellationAndPanicRestoreExactState fail the run from inside a context's
// `Err` (a stack probe), and TestMoveNodeToBestPreservesGuardCancellationLocation cancels the
// guard's context; the port has no context to poll (README, "Context"). The benchmarks are not
// ported.

import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { computeCellSize } from '../layoutgraph/graph-cell-size.ts';
import {
  edgeLengthCacheEntries,
  lookupEdgeLengthCost,
  routingCosts,
  storeEdgeLengthCost,
} from '../layoutgraph/graph-costs.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import {
  MAX_OPTIMIZATION_WORK_UNITS,
  OptimizationResourceLimitError,
  OptimizationWorkGuard,
} from '../limits/optimization.ts';
import { HORIZONTAL_AXIS } from './axis.ts';
import { compactAlongAxis, inflateAlongAxis, visibilityEdges } from './compaction-axis.ts';
import { compaction, shiftSubgraphs } from './compaction.ts';
import type { CompactionOptions } from './compaction.ts';

const ctx = newRunContext('moves guard spec');

function placedNode(
  graph: Graph,
  container: Node | undefined,
  id: number,
  box: [number, number, number, number]
): Node {
  const node = newNode(id, box[2], box[3]);
  node.topLeft = newPoint(box[0], box[1]);
  addNewNodeToContainer(graph, container, node);
  return node;
}

/** Go's `compactionGuardTestGraph`: a container with a child between an anchor and a trailer. */
function compactionGuardTestGraph(): { graph: Graph; moving: Node; child: Node } {
  const graph = newGraph();
  const moving = placedNode(graph, undefined, 1, [0, 0, 80, 80]);
  const child = placedNode(graph, moving, 2, [10, 10, 10, 10]);
  const anchor = placedNode(graph, undefined, 3, [200, 0, 50, 50]);
  const trailing = placedNode(graph, undefined, 4, [400, 100, 50, 50]);
  connect(graph, anchor, moving);
  connect(graph, moving, trailing);
  computeCellSize(graph);
  return { graph, moving, child };
}

/** Go's `firstCompactionPassWork`: the units of the first compacting pass, and its change. */
function firstCompactionPassWork(graph: Graph): { used: number; changed: boolean } {
  const vEdges = visibilityEdges(graph, true, true);
  const pass = {
    graph,
    isHorizontal: true,
    includeSizes: true,
    factor: 1,
    edgeAbductions: undefined,
    vEdges,
  };
  inflateAlongAxis({ ...pass, transition: false });
  for (let i = 0; i < 20; i++) if (!shiftSubgraphs(pass)) break;
  const guard = new OptimizationWorkGuard('CompactionMoves', MAX_OPTIMIZATION_WORK_UNITS);
  const changed = compactAlongAxis(pass, guard);
  return { used: guard.used, changed };
}

function geometry(graph: Graph): string[] {
  return graph.nodes.map(
    (n) => `${String(n.id)} ${n.topLeft?.x},${n.topLeft?.y} ${n.width}x${n.height}`
  );
}

interface ExactPosition {
  pointer: Point | undefined;
  value: Point;
  width: number;
  height: number;
}

/** Go's `captureExactOptimizerPositions`. */
function captureExactPositions(graph: Graph): Map<Node, ExactPosition> {
  const positions = new Map<Node, ExactPosition>();
  for (const node of graph.nodes) {
    const tl = node.topLeft as Point;
    positions.set(node, {
      pointer: tl,
      value: { x: tl.x, y: tl.y },
      width: node.width,
      height: node.height,
    });
  }
  return positions;
}

/** Go's `requireExactOptimizerPositions`: the same point objects, values and sizes. */
function expectExactPositions(positions: Map<Node, ExactPosition>): void {
  for (const [node, want] of positions) {
    expect(node.topLeft, `node ${String(node.id)}`).toBe(want.pointer);
    expect(node.topLeft, `node ${String(node.id)}`).toEqual(want.value);
    expect([node.width, node.height]).toEqual([want.width, want.height]);
  }
}

function compactionFails(graph: Graph, options: CompactionOptions): unknown {
  try {
    compaction(ctx, graph, options);
  } catch (error) {
    return error;
  }
  return undefined;
}

/** The least move budget with which compaction succeeds, by bisection as Go's test finds it. */
function minimumMoveWork(options: CompactionOptions): number {
  let minimum = 1;
  let maximum = MAX_OPTIMIZATION_WORK_UNITS;
  while (minimum < maximum) {
    const middle = minimum + Math.floor((maximum - minimum) / 2);
    const error = compactionFails(compactionGuardTestGraph().graph, {
      ...options,
      moveWorkLimit: middle,
    });
    if (error === undefined) {
      maximum = middle;
    } else {
      expect(error).toBeInstanceOf(OptimizationResourceLimitError);
      minimum = middle + 1;
    }
  }
  return minimum;
}

describe('compaction move guard', () => {
  it('restores the accepted moves one unit short of the work they need (TestCompactionMoveGuardExactWorkBoundaryRestoresAcceptedMove)', () => {
    const cacheState = 0x41n;
    const cacheCost = 123.5;
    const options: CompactionOptions = { axis: HORIZONTAL_AXIS, includeSizes: true, factor: 1 };

    const baseline = compactionGuardTestGraph();
    const childBefore = baseline.child.topLeft as Point;
    const childValue = { ...childBefore };
    compaction(ctx, baseline.graph, options);
    const childMoved =
      baseline.child.topLeft !== childBefore ||
      childBefore.x !== childValue.x ||
      childBefore.y !== childValue.y;
    expect(childMoved).toBe(true);
    const baselineCosts = routingCosts(baseline.graph);
    expect(
      baselineCosts.crossing === 0 && baselineCosts.turn === 0 && baselineCosts.nonCenterPort === 0
    ).toBe(false);

    const minimum = minimumMoveWork(options);
    expect(minimum).toBeGreaterThanOrEqual(2);

    const exact = compactionGuardTestGraph();
    compaction(ctx, exact.graph, { ...options, moveWorkLimit: minimum });
    expect(geometry(exact.graph)).toEqual(geometry(baseline.graph));

    const firstPass = firstCompactionPassWork(compactionGuardTestGraph().graph);
    expect(firstPass.changed).toBe(true);
    expect(minimum - 1).toBeGreaterThan(firstPass.used);

    const limited = compactionGuardTestGraph();
    const positions = captureExactPositions(limited.graph);
    const originalCosts = routingCosts(limited.graph);
    storeEdgeLengthCost(limited.graph, cacheState, cacheCost);
    expect(lookupEdgeLengthCost(limited.graph, cacheState)).toBe(cacheCost);
    const cacheEntries = edgeLengthCacheEntries(limited.graph);
    const error = compactionFails(limited.graph, { ...options, moveWorkLimit: minimum - 1 });
    expect(error).toBeInstanceOf(OptimizationResourceLimitError);
    expectExactPositions(positions);
    expect(limited.moving.topLeft).toBe(positions.get(limited.moving)?.pointer);
    expect(limited.child.topLeft).toBe(positions.get(limited.child)?.pointer);
    expect(routingCosts(limited.graph)).toEqual(originalCosts);
    expect(edgeLengthCacheEntries(limited.graph)).toBe(cacheEntries);
    expect(lookupEdgeLengthCost(limited.graph, cacheState)).toBe(cacheCost);
  });
});
