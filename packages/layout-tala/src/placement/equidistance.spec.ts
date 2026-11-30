// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/centered_neighbors_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/centered_neighbors_test.go and
// atomicity_test.go (d2 411e9ce52): TestEquidistanceDoesNotReportAlreadyCenteredNodeAsMoved and
// TestEquidistanceMidReachabilityCancellationIsAtomic. Go cancels the second from a context's
// `Err` while the reachability walk runs; the port has no cancellation (README "Context"), so a
// node of the walk throws instead. The centring case and the rollback after a committed move
// (review of #1498) are the port's own: nothing has moved yet when Go's test cancels.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { addNodeUnchecked, connect, newGraph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { placementEquidistance } from './equidistance.ts';

function placed(id: number, x: number, y: number, size = 10): Node {
  const node = newNode(id, size, size);
  node.topLeft = newPoint(x, y);
  return node;
}

describe('placementEquidistance', () => {
  it('does not report an already centred node as moved (TestEquidistanceDoesNotReportAlreadyCenteredNodeAsMoved)', () => {
    const g = newGraph();
    for (let i = 0; i < 3; i++) {
      const n = addNode(g, placed(i + 1, 120 * i, 0, 40));
      if (i > 0) connect(g, g.nodes[i - 1] as Node, n);
    }
    expect(placementEquidistance(newRunContext('Test'), g)).toBe(false);
  });

  it('centres a node between its neighbours on an axis', () => {
    // A ---------------- B ------ C: B moves to the midpoint of A and C.
    const g = newGraph();
    const a = addNode(g, placed(1, 0, 0, 40));
    const b = addNode(g, placed(2, 200, 0, 40));
    const c = addNode(g, placed(3, 280, 0, 40));
    connect(g, a, b);
    connect(g, b, c);
    expect(placementEquidistance(newRunContext('Test'), g)).toBe(true);
    // Between A's right side (40) and C's left side (280), B's left side is at 140.
    expect(b.topLeft).toEqual({ x: 140, y: 0 });
  });

  it('puts every node back when the reachability walk fails (TestEquidistanceMidReachabilityCancellationIsAtomic)', () => {
    const g = newGraph();
    const node = placed(1, 0, 0);
    const back = placed(2, -30, 0);
    const front = placed(3, 30, 0);
    const other = placed(4, 0, -30);
    for (const n of [node, back, front, other]) addNodeUnchecked(g, n);
    connect(g, node, back);
    connect(g, node, front);
    connect(g, node, other);
    let previous = other;
    const chain: Node[] = [];
    for (let i = 0; i < 130; i++) {
      const connected = placed(10 + i, 0, -50 - i * 20);
      addNodeUnchecked(g, connected);
      connect(g, previous, connected);
      chain.push(connected);
      previous = connected;
    }
    const saved = g.nodes.map((n) => {
      const pointer = n.topLeft as Point;
      return { n, pointer, value: { ...pointer } };
    });
    const sentinel = new Error('reachability interrupted');
    const probe = chain[64] as Node;
    Object.defineProperty(probe, 'edges', {
      get: () => {
        throw sentinel;
      },
    });
    expect(() => placementEquidistance(newRunContext('Test'), g)).toThrow(sentinel);
    for (const { n, pointer, value } of saved) {
      expect(n.topLeft).toBe(pointer);
      expect(pointer).toEqual(value);
    }
  });

  it('puts a node it already centred back when a later node throws', () => {
    // A ---------------- B ------ C, and D after them: B is centred, then D's edges throw.
    const g = newGraph();
    const a = addNode(g, placed(1, 0, 0, 40));
    const b = addNode(g, placed(2, 200, 0, 40));
    const c = addNode(g, placed(3, 280, 0, 40));
    const d = addNode(g, placed(4, 0, 400, 40));
    connect(g, a, b);
    connect(g, b, c);
    const bTopLeft = b.topLeft as Point;
    const sentinel = new Error('after the first move');
    let observed = false;
    const edges = d.edges;
    Object.defineProperty(d, 'edges', {
      get: () => {
        // Only where the stage reads D's neighbours itself, not inside a commit of B's move,
        // which would roll B back on its own; Go's probes look at the stack the same way.
        if (bTopLeft.x === 200 || !String(new Error().stack).includes('nearestNeighbours')) {
          return edges;
        }
        observed = true;
        throw sentinel;
      },
    });
    expect(() => placementEquidistance(newRunContext('Test'), g)).toThrow(sentinel);
    expect(observed).toBe(true);
    expect(b.topLeft).toBe(bTopLeft);
    expect(bTopLeft).toEqual({ x: 200, y: 0 });
  });
});
