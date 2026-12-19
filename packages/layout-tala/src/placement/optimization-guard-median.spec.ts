// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/optimizer_unoccupied_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/optimizer_unoccupied_test.go (d2
// 411e9ce52): TestOptimizerMedianMatchesLegacy, with its reference `legacyOptimizerMedian` (the
// median that always sorts with `sort.Slice`). Go compares the bits; `toBe` is `Object.is`, which
// tells -0 from +0 and takes any NaN for any NaN.

import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { GoRand } from '../go-rand/index.ts';
import { newGraph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { OptimizationWorkGuard } from '../limits/optimization.ts';
import { optimizerMedian, optimizerMedianSorted } from './optimization-guard-median.ts';

/** Go's `legacyOptimizerMedian`. */
function legacyOptimizerMedian(
  nodes: readonly Node[],
  includeSizes: boolean,
  guard: OptimizationWorkGuard
): { x: number; y: number } {
  if (nodes.length === 1) return optimizerMedian(nodes, includeSizes, guard);
  const orderedByX: Node[] = [];
  const orderedByY: Node[] = [];
  for (const node of nodes) {
    guard.step();
    if (node.topLeft === undefined) {
      throw new Error(
        `TALA ${guard.location} cannot compute a median with an unpositioned neighbor`
      );
    }
    orderedByX.push(node);
    orderedByY.push(node);
  }
  return optimizerMedianSorted(orderedByX, orderedByY, includeSizes, nodes[0] as Node, guard);
}

function attempt(run: () => { x: number; y: number }): { x: number; y: number; error: string } {
  try {
    return { ...run(), error: '' };
  } catch (error) {
    return { x: 0, y: 0, error: (error as Error).message };
  }
}

describe('optimizerMedian', () => {
  it('matches the median that always sorts (TestOptimizerMedianMatchesLegacy)', () => {
    const random = new GoRand(29);
    const values = [0, -0, 10, 10, 20, -5, 7.5, NaN, Infinity];
    const pick = (): number => values[random.intn(values.length)] as number;
    const g = newGraph();
    g.cellSize = 10;
    for (let trial = 0; trial < 20000; trial++) {
      const count = 2 + random.intn(10);
      const pool: Node[] = [];
      const nodes: Node[] = [];
      while (nodes.length < count) {
        if (pool.length > 0 && random.intn(4) === 0) {
          nodes.push(pool[random.intn(pool.length)] as Node);
          continue;
        }
        const id = 1 + random.intn(6);
        const width = pick();
        const node = newNode(id, width, pick());
        const x = pick();
        node.topLeft = newPoint(x, pick());
        node.graph = g;
        if (random.intn(200) === 0) node.topLeft = undefined;
        pool.push(node);
        nodes.push(node);
      }
      const includeSizes = random.intn(2) === 0;
      let limit = Number.MAX_SAFE_INTEGER;
      if (random.intn(4) === 0) limit = random.intn(40);
      const guard = new OptimizationWorkGuard('LocalOptimize', limit);
      const legacyGuard = new OptimizationWorkGuard('LocalOptimize', limit);
      const got = attempt(() => optimizerMedian(nodes, includeSizes, guard));
      const want = attempt(() => legacyOptimizerMedian(nodes, includeSizes, legacyGuard));
      const label = `trial ${trial}`;
      expect(got.x, label).toBe(want.x);
      expect(got.y, label).toBe(want.y);
      expect(got.error, label).toBe(want.error);
      expect(guard.used, label).toBe(legacyGuard.used);
    }
  });
});
