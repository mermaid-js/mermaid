// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/swap_neighbourhood_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/swap_neighbourhood_test.go (d2
// 411e9ce52): TestNearestSwapCandidatesMatchesSort, with Go's random stream (seed 11). The swap
// cases after it are the port's own: Go tests `swapOptimize` only through the `SwapStuff` stage,
// which the stage snapshots check.
import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import { GoRand } from '../go-rand/index.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import { newHierarchy } from '../layoutgraph/hierarchy.ts';
import { orientation } from '../layoutgraph/node-geometry.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { newTree } from '../layoutgraph/tree.ts';
import {
  nearestSwapCandidates,
  smartSwapPositions,
  SWAP_NEIGHBOURHOOD,
  swapOptimize,
  swapPositions,
} from './swap.ts';

describe('nearestSwapCandidates', () => {
  it("tries Go's six nearest siblings (swapNeighbourhood)", () => {
    expect(SWAP_NEIGHBOURHOOD).toBe(6);
  });

  it('matches a stable sort by distance on random siblings (TestNearestSwapCandidatesMatchesSort)', () => {
    const random = new GoRand(11);
    for (let trial = 0; trial < 3000; trial++) {
      const g = newGraph();
      const n = 1 + random.intn(14);
      const siblings: Node[] = [];
      for (let i = 0; i < n; i++) {
        const node = newNode(i + 1, 10 * (1 + random.intn(3)), 10 * (1 + random.intn(3)));
        if (random.intn(8) !== 0) node.topLeft = newPoint(10 * random.intn(6), 10 * random.intn(6));
        switch (random.intn(12)) {
          case 0:
            node.fixedTopLeft = newPoint(0, 0);
            break;
          case 1:
            node.hierarchy = newHierarchy();
            break;
          case 2:
            g.nodeToTree.set(node, newTree(node));
            break;
          default:
            break;
        }
        siblings.push(node);
      }
      let node = siblings[random.intn(n)] as Node;
      if (random.intn(10) === 0) {
        node = newNode(99, 10, 10);
        node.topLeft = newPoint(15, 25);
      }
      const k = 1 + random.intn(SWAP_NEIGHBOURHOOD);
      const out = nearestSwapCandidates(g, node, siblings, k);

      const want: { index: number; distance: number }[] = [];
      const topLeft = node.topLeft;
      if (topLeft !== undefined) {
        const cx = topLeft.x + node.width / 2;
        const cy = topLeft.y + node.height / 2;
        siblings.forEach((s, i) => {
          if (s === node || s.topLeft === undefined || s.hierarchy !== undefined) return;
          if (s.fixedTopLeft !== undefined || g.nodeToTree.has(s)) return;
          const dx = s.topLeft.x + s.width / 2 - cx;
          const dy = s.topLeft.y + s.height / 2 - cy;
          want.push({ index: i, distance: dx * dx + dy * dy });
        });
      }
      // Array.prototype.sort is stable.
      want.sort((a, b) => a.distance - b.distance);
      const chosen = want.slice(0, k).sort((a, b) => a.index - b.index);
      expect(out, `trial ${trial}`).toEqual(chosen.map((c) => siblings[c.index]));
    }
  });

  it('returns nothing for an unplaced node or no room', () => {
    const g = newGraph();
    const a = newNode(1, 10, 10);
    const b = newNode(2, 10, 10);
    b.topLeft = newPoint(0, 0);
    expect(nearestSwapCandidates(g, a, [a, b], 3)).toEqual([]);
    a.topLeft = newPoint(20, 0);
    expect(nearestSwapCandidates(g, a, [a, b], 0)).toEqual([]);
    expect(nearestSwapCandidates(g, a, [a, b], 3)).toEqual([b]);
  });
});

function placed(id: number, x: number, y: number, w: number, h: number): Node {
  const node = newNode(id, w, h);
  node.topLeft = newPoint(x, y);
  return node;
}

describe('swapPositions and smartSwapPositions', () => {
  it('trades top-left corners', () => {
    const g = newGraph();
    const a = placed(1, 0, 0, 10, 10);
    const b = placed(2, 100, 50, 30, 20);
    addNewNodeToContainer(g, undefined, a);
    addNewNodeToContainer(g, undefined, b);
    swapPositions(a, b);
    expect(a.topLeft).toEqual({ x: 100, y: 50 });
    expect(b.topLeft).toEqual({ x: 0, y: 0 });
  });

  it('keeps the far sides in place for each side the other node is on', () => {
    // A left of B: A takes B's place with its right side where B's was, B takes A's left side.
    const g = newGraph();
    const a = placed(1, 0, 0, 10, 10);
    const b = placed(2, 100, 0, 30, 10);
    addNewNodeToContainer(g, undefined, a);
    addNewNodeToContainer(g, undefined, b);
    expect(orientation(a, b)).toBe(Orientation.Left);
    smartSwapPositions(a, b);
    expect(a.topLeft).toEqual({ x: 120, y: 0 });
    expect(b.topLeft).toEqual({ x: 0, y: 0 });

    // C top-left of D: C's bottom-right corner goes where D's was.
    const c = placed(3, 0, 0, 10, 10);
    const d = placed(4, 100, 100, 30, 20);
    addNewNodeToContainer(g, undefined, c);
    addNewNodeToContainer(g, undefined, d);
    expect(orientation(c, d)).toBe(Orientation.TopLeft);
    smartSwapPositions(c, d);
    expect(c.topLeft).toEqual({ x: 120, y: 110 });
    expect(d.topLeft).toEqual({ x: 0, y: 0 });
  });
});

describe('swapOptimize', () => {
  it('swaps two nodes whose edges cross back to straight lines', () => {
    // a—y and b—x, with x and y in each other's places: swapping x and y shortens both.
    const g = newGraph();
    g.cellSize = 100;
    const a = placed(1, 0, 0, 40, 40);
    const b = placed(2, 0, 200, 40, 40);
    const x = placed(3, 200, 0, 40, 40);
    const y = placed(4, 200, 200, 40, 40);
    for (const n of [a, b, x, y]) addNewNodeToContainer(g, undefined, n);
    connect(g, a, y);
    connect(g, b, x);
    expect(swapOptimize(newRunContext('Test'), g.nodes, g)).toBe(true);
    const swapped = [a.topLeft, b.topLeft];
    expect(swapped).toEqual([
      { x: 0, y: 200 },
      { x: 0, y: 0 },
    ]);
  });

  it('leaves a graph with nothing to gain', () => {
    const g = newGraph();
    g.cellSize = 100;
    const a = placed(1, 0, 0, 40, 40);
    const b = placed(2, 200, 0, 40, 40);
    for (const n of [a, b]) addNewNodeToContainer(g, undefined, n);
    connect(g, a, b);
    expect(swapOptimize(newRunContext('Test'), g.nodes, g)).toBe(false);
    expect([a.topLeft, b.topLeft]).toEqual([
      { x: 0, y: 0 },
      { x: 200, y: 0 },
    ]);
  });
});
