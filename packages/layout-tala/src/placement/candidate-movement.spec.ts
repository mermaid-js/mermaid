// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/candidate_movement_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/candidate_movement_test.go (d2
// 411e9ce52): TestOptimizerCandidateMovementMatchesLegacy and
// TestOptimizerCandidateMovementPreservesEveryResourceBoundary. Not ported:
// TestOptimizerCandidateMovementPreservesCancellationPolling (the port has no cancellation,
// README "Context") and BenchmarkOptimizerCandidateMovement (a benchmark). Go's test helpers
// `captureOptimizerCandidateMovement` (test_helpers_test.go), `requireSameGraphNodeGeometry`
// (moves_guard_test.go) and `captureExactOptimizerPositions` (optimizer_simplex_hardening_test.go)
// are local helpers here.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { COLUMN } from '../layoutgraph/cluster.ts';
import { addNewNodeToContainer, addNodeToContainer, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import {
  MAX_OPTIMIZATION_WORK_UNITS,
  OptimizationResourceLimitError,
  OptimizationWorkGuard,
} from '../limits/optimization.ts';
import { OptimizerCandidateMovement } from './candidate-movement.ts';
import { captureOptimizerNodePositions, optimizerMoveNodeAbs } from './optimization-guard.ts';
import { restoreNodePositions } from './types.ts';

function candidateMovementGraph(count: number): { graph: Graph; root: Node } {
  const graph = newGraph();
  const root = newNode(1, 1000, 1000);
  root.topLeft = newPoint(0, 0);
  addNewNodeToContainer(graph, undefined, root);
  for (let i = 0; i < count; i++) {
    const node = newNode(i + 2, 10, 10);
    node.topLeft = newPoint(i, i);
    addNewNodeToContainer(graph, root, node);
  }
  if (count > 2) {
    // Repeated membership across all three ownership views must only move each node once,
    // preserving optimizerDescendants' stable traversal order.
    root.isClusterVessel = true;
    const members = graph.nodes.slice(1, 3);
    graph.clusters.set(root, {
      vessel: root,
      graph,
      nodes: members,
      arrangement: COLUMN,
      desiredArrangement: COLUMN,
      edgeAbductions: [],
      padding: 0,
      fixedSize: false,
      container: undefined,
    });
    graph.sequences.set(root, {
      vessel: root,
      graph,
      nodes: graph.nodes.slice(1, 3),
      edgeAbductions: [],
      container: undefined,
    });
    graph.containers.get(root)?.push(graph.nodes[1] as Node);
    addNodeToContainer(graph, graph.nodes[1], graph.nodes[2] as Node);
  }
  return { graph, root };
}

/** Go's test helper `captureOptimizerCandidateMovement`. */
function captureMovement(node: Node, guard: OptimizationWorkGuard): OptimizerCandidateMovement {
  const before = guard.used;
  const positions = captureOptimizerNodePositions([node], guard);
  // Single-root capture charges one step per retained position on top of the descendant walk.
  return new OptimizerCandidateMovement(positions, guard.used - before - positions.length);
}

interface ExactPosition {
  node: Node;
  pointer: Point | undefined;
  value: Point;
  width: number;
  height: number;
}

function captureExactPositions(g: Graph): ExactPosition[] {
  return g.nodes.map((node) => ({
    node,
    pointer: node.topLeft,
    value: { ...(node.topLeft as Point) },
    width: node.width,
    height: node.height,
  }));
}

function expectExactPositions(positions: readonly ExactPosition[]): void {
  for (const want of positions) {
    expect(want.node.topLeft).toBe(want.pointer);
    expect(want.node.topLeft).toEqual(want.value);
    expect([want.node.width, want.node.height]).toEqual([want.width, want.height]);
  }
}

function expectSameGeometry(got: Graph, want: Graph): void {
  expect(got.nodes.length).toBe(want.nodes.length);
  got.nodes.forEach((node, i) => {
    const other = want.nodes[i] as Node;
    expect(node.id).toBe(other.id);
    expect(node.topLeft).toBeDefined();
    expect(node.topLeft).toEqual(other.topLeft);
    expect([node.width, node.height]).toEqual([other.width, other.height]);
  });
}

/** Runs `move`, returning the error it throws. */
function attempt(move: () => void): unknown {
  try {
    move();
    return undefined;
  } catch (error) {
    return error;
  }
}

describe('OptimizerCandidateMovement', () => {
  it.each([0, 1, 128])(
    'moves and charges as optimizerMoveNodeAbs, %i descendants (TestOptimizerCandidateMovementMatchesLegacy)',
    (count) => {
      const legacy = candidateMovementGraph(count);
      const candidate = candidateMovementGraph(count);
      const legacyGuard = new OptimizationWorkGuard('test', MAX_OPTIMIZATION_WORK_UNITS);
      const candidateGuard = new OptimizationWorkGuard('test', MAX_OPTIMIZATION_WORK_UNITS);
      captureOptimizerNodePositions([legacy.root], legacyGuard);
      const movement = captureMovement(candidate.root, candidateGuard);
      for (const point of [
        { x: 100, y: 100 },
        { x: 100, y: 100 },
        { x: -35.5, y: 9.25 },
        { x: 0, y: 0 },
      ]) {
        optimizerMoveNodeAbs(legacy.root, point.x, point.y, legacyGuard);
        movement.moveAbs(point.x, point.y, candidateGuard);
        expectSameGeometry(candidate.graph, legacy.graph);
        expect(candidateGuard.used).toBe(legacyGuard.used);
      }
    }
  );

  it('keeps every work boundary of optimizerMoveNodeAbs (TestOptimizerCandidateMovementPreservesEveryResourceBoundary)', () => {
    const count = 12;
    const setup = candidateMovementGraph(count);
    const probe = captureMovement(
      setup.root,
      new OptimizationWorkGuard('test', MAX_OPTIMIZATION_WORK_UNITS)
    );
    const fullWork = probe.descendantWork + 2 * (probe.positions.length - 1);
    for (let limit = 0; limit <= fullWork; limit++) {
      const legacy = candidateMovementGraph(count);
      const candidate = candidateMovementGraph(count);
      const original = captureExactPositions(candidate.graph);
      const movement = captureMovement(
        candidate.root,
        new OptimizationWorkGuard('test', MAX_OPTIMIZATION_WORK_UNITS)
      );
      const legacyGuard = new OptimizationWorkGuard('test', limit);
      const candidateGuard = new OptimizationWorkGuard('test', limit);
      const legacyError = attempt(() => optimizerMoveNodeAbs(legacy.root, 100, 100, legacyGuard));
      const candidateError = attempt(() => movement.moveAbs(100, 100, candidateGuard));
      if (candidateError !== undefined) restoreNodePositions(movement.positions);
      expect(candidateError instanceof OptimizationResourceLimitError).toBe(
        legacyError instanceof OptimizationResourceLimitError
      );
      expect(candidateGuard.used).toBe(legacyGuard.used);
      expectSameGeometry(candidate.graph, legacy.graph);
      if (candidateError !== undefined) expectExactPositions(original);
    }
  });
});
