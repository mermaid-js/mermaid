// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/stress_initialize_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/stress_initialize_test.go (d2
// 411e9ce52): TestGraphDistanceInitialization and TestGraphDistanceFallbackAndCancellation. The
// latter's `cancelled` case is not ported: the port has no cancellation (README, "Context").
import { describe, expect, it } from 'vitest';
import { hypot } from '../go-math/index.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { initializeByGraphDistance } from './stress-initialize.ts';

function stressTestGraph(n: number, connected: boolean): Graph {
  const g = newGraph();
  for (let i = 0; i < n; i++) addNode(g, newNode(i, 100, 50));
  if (connected) {
    for (let i = 1; i < n; i++) connect(g, g.nodes[i - 1] as Node, g.nodes[i] as Node);
  }
  return g;
}

const topLeft = (node: Node | undefined): Point => node?.topLeft as Point;

describe('initializeByGraphDistance', () => {
  it('places a path on distinct whole cells, deterministically (TestGraphDistanceInitialization)', () => {
    const g = stressTestGraph(12, true);
    expect(initializeByGraphDistance(newRunContext('Test'), g)).toBe(true);
    const seen = new Set<string>();
    const prior: Point[] = [];
    for (const n of g.nodes) {
      const p = { ...topLeft(n) };
      expect(Number.isNaN(p.x) || Number.isNaN(p.y)).toBe(false);
      expect(p.x % 1).toBe(0);
      expect(p.y % 1).toBe(0);
      expect(seen.has(`${p.x},${p.y}`)).toBe(false);
      seen.add(`${p.x},${p.y}`);
      prior.push(p);
      expect([n.width, n.height]).toEqual([100, 50]);
    }
    // A long path must not collapse its distant endpoints onto neighboring cells.
    const distance = (a: Node | undefined, b: Node | undefined): number =>
      hypot(topLeft(a).x - topLeft(b).x, topLeft(a).y - topLeft(b).y);
    expect(distance(g.nodes[0], g.nodes[11])).toBeGreaterThanOrEqual(
      2 * distance(g.nodes[0], g.nodes[1])
    );
    expect(initializeByGraphDistance(newRunContext('Test'), g)).toBe(true);
    g.nodes.forEach((n, i) => expect(topLeft(n)).toEqual(prior[i]));
  });

  it.each(['fixed', 'disconnected', 'large'])(
    'falls back without changing geometry: %s (TestGraphDistanceFallbackAndCancellation)',
    (kind) => {
      const n = kind === 'large' ? 65 : 8;
      const g = stressTestGraph(n, kind !== 'disconnected');
      g.nodes.forEach((node, i) => {
        node.topLeft = newPoint(i, 17);
      });
      if (kind === 'fixed') (g.nodes[2] as Node).fixedTopLeft = newPoint(20, 30);
      const points = g.nodes.map((node) => node.topLeft);
      expect(initializeByGraphDistance(newRunContext('Test'), g)).toBe(false);
      g.nodes.forEach((node, i) => {
        expect(node.topLeft).toBe(points[i]);
        expect(node.topLeft).toEqual({ x: i, y: 17 });
      });
    }
  );
});
