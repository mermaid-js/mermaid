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
import { preservesPortClearance } from './placement-axes.ts';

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
