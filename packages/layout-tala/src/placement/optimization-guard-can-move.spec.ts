// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/extracted_kernels_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/extracted_kernels_test.go (d2
// 411e9ce52): TestOptimizerCanMove. The file's direction tests are in direct.spec.ts.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { newGraph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { MAX_OPTIMIZATION_WORK_UNITS, OptimizationWorkGuard } from '../limits/optimization.ts';
import { optimizerCanMove } from './optimization-guard.ts';

describe('optimizerCanMove', () => {
  it('checks occupancy, size and padding, and keeps a node where it is (TestOptimizerCanMove)', () => {
    const graph = newGraph();
    const first = newNode(1, 10, 10);
    first.topLeft = newPoint(5, 5);
    addNode(graph, first);
    const second = newNode(2, 10, 10);
    second.topLeft = newPoint(-1000, -1000);
    addNode(graph, second);
    const guard = new OptimizationWorkGuard('TestOptimizerCanMove', MAX_OPTIMIZATION_WORK_UNITS);
    const canMove = (node: Node, x: number, y: number, includeSizes: boolean): boolean =>
      optimizerCanMove(node, newPoint(x, y), includeSizes, guard);

    // An occupied point is refused.
    expect(canMove(second, 5, 5, false)).toBe(false);
    // Size-aware overlap.
    expect(canMove(second, 0, 0, false)).toBe(true);
    expect(canMove(second, 0, 0, true)).toBe(false);
    // Padding-aware overlap.
    expect(canMove(second, 20, 20, true)).toBe(false);
    expect(canMove(second, 35, 35, true)).toBe(true);
    // A node can keep its own position.
    expect(canMove(first, 5, 5, true)).toBe(true);
    expect(canMove(first, 5, 5, false)).toBe(true);
  });
});
