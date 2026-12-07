// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/placement_port_clearance_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/placement_port_clearance_test.go (d2 411e9ce52):
// `TestPortClearanceChecksEachPairAtMixedPeer`. Not ported, from placement_axes_test.go: each
// of its tests compiles D2 text and lays the diagram out (`hierarchyGeometry`,
// `compileRoutingDiagram`), which needs `d2compiler` and `d2graph`:
// - `TestHorizontalSourceOrientationConsidersWholeDrawing`
// - `TestAuthoredDimensionRelievesOnlyCrowdedParallelPorts`
// - `TestPortSizingKeepsDistinctArrivalsAtUnchangedPeer`
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { newEdge } from '../layoutgraph/edge.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { WorkGuard, WorkLimitError } from '../limits/work.ts';
import { parallelPortGap, preservesPortClearance } from './placement-axes.ts';

/**
 * Two incoming routes that already coincide, a third arriving at `thirdX`, and one outgoing
 * route. The third arrival must stay clear of the outgoing route and of the other arrivals.
 */
function peer(thirdX: number): Node {
  const n = newNode(1, 100, 100);
  const source = newNode(2, 100, 100);
  const other = newNode(3, 100, 100);
  [0, 0, thirdX].forEach((x, i) => {
    const edge = newEdge(source, n);
    edge.id = i + 1;
    edge.points = [newPoint(x, -100), newPoint(x, 0)];
    n.edges.push(edge);
  });
  const outgoing = newEdge(n, other);
  outgoing.id = 4;
  outgoing.points = [newPoint(80, 0), newPoint(80, -100)];
  n.edges.push(outgoing);
  return n;
}

describe('preservesPortClearance (TestPortClearanceChecksEachPairAtMixedPeer)', () => {
  const before = peer(40);

  it.each([
    [40, true],
    [79, false],
    [80, false],
  ] as const)('a third arrival at x = %d: %s', (x, want) => {
    expect(preservesPortClearance(new WorkGuard('test', 100), before, peer(x))).toBe(want);
  });

  it('charges its work', () => {
    expect(() => preservesPortClearance(new WorkGuard('test', 1), before, before)).toThrow(
      WorkLimitError
    );
  });
});

describe('parallelPortGap', () => {
  it('measures the smallest port gap on enabled faces for parallel edges to one peer', () => {
    const n = newNode(1, 100, 80);
    n.topLeft = newPoint(0, 0);
    n.desiredWidth = 100;
    const peerNode = newNode(2, 100, 80);
    peerNode.topLeft = newPoint(200, 0);

    expect(parallelPortGap(n, true)).toBeUndefined();

    const e1 = newEdge(n, peerNode);
    e1.id = 1;
    e1.points = [newPoint(0, 10), newPoint(200, 10)];
    const e2 = newEdge(peerNode, n);
    e2.id = 2;
    e2.points = [newPoint(200, 18), newPoint(0, 18)];
    const e3 = newEdge(n, peerNode);
    e3.id = 3;
    e3.points = [newPoint(100, 5), newPoint(200, 5)];
    n.edges.push(e1, e2, e3);
    expect(parallelPortGap(n, true)).toBe(8);

    // Top/bottom faces are only scanned when freeFacesOnly is false or desiredHeight is set.
    const e4 = newEdge(n, peerNode);
    e4.id = 4;
    e4.points = [newPoint(40, 0), newPoint(200, 0)];
    const e5 = newEdge(n, peerNode);
    e5.id = 5;
    e5.points = [newPoint(42, 80), newPoint(200, 80)];
    const e6 = newEdge(n, peerNode);
    e6.id = 6;
    e6.points = [newPoint(44, 0), newPoint(200, 0)];
    n.edges.push(e4, e5, e6);
    expect(parallelPortGap(n, true)).toBe(8);
    expect(parallelPortGap(n, false)).toBe(4);

    // Non-parallel or invalid edge terminates the bundle check.
    const loop = newEdge(n, n);
    loop.id = 7;
    loop.points = [newPoint(0, 0), newPoint(0, 10)];
    n.edges.push(loop);
    expect(parallelPortGap(n, false)).toBeUndefined();
  });
});
