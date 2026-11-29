// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/tunnel_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/tunnel_test.go (d2 411e9ce52).
import { describe, expect, it } from 'vitest';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { Sequence } from '../layoutgraph/sequence.ts';
import { portOwners } from './ovg-node.ts';
import { newTestGuard, placedNode } from './spec-helpers.ts';
import { RouteWorkGuard } from './route-stage-guard.ts';
import {
  buildTunnels,
  isDescendantOfWithRouteGuard,
  tunnelRangesBetweenChecked,
  tunnelRangesBetweenGuarded,
} from './tunnel.ts';
import { SEGMENT_SPACING_BUFFER } from './tuning.ts';

const tunnelsOf = (g: Graph) => buildTunnels(g, newTestGuard());

function pair(size: number, bx: number): { g: Graph; a: Node; b: Node } {
  const g = newGraph();
  const a = placedNode(g, 0, [size, size], [0, 0]);
  const b = placedNode(g, 1, [size, size], [bx, 0]);
  return { g, a, b };
}

describe('tunnels', () => {
  it('joins two facing nodes with unrestricted ports', () => {
    const { g, a, b } = pair(100, 300);
    connect(g, a, b);
    const tunnels = tunnelsOf(g);
    expect(tunnels).toHaveLength(1);
    for (const entry of [tunnels[0]!.entryA, tunnels[0]!.entryB]) {
      expect(portOwners(entry.ovgNode).get(entry.node)).toEqual({
        directions: 0,
        isCenterPort: false,
      });
    }
    (b.topLeft as { y: number }).y = 300;
    expect(tunnelsOf(g)).toHaveLength(0);
  });

  it('is cut by nodes between the ends', () => {
    const { g, a, b } = pair(100, 500);
    connect(g, a, b);
    const c = placedNode(g, 2, [100, 100], [300, 0]);
    const at = (y: number) => {
      c.topLeft = { x: 300, y };
      return tunnelsOf(g).length;
    };
    expect(at(0)).toBe(0); // fully obscured
    expect(at(1)).toBe(0); // obscured at the end, too little room left
    expect(at(SEGMENT_SPACING_BUFFER + 1)).toBe(1); // obscured at the end, room for one
    expect(at(-90)).toBe(1); // obscured at the start, room for one
  });

  it('fits one tunnel per edge, as room allows', () => {
    const { g, a, b } = pair(1000, 5000);
    for (let i = 0; i < 3; i++) connect(g, a, b);
    expect(tunnelsOf(g)).toHaveLength(3);
    (b.topLeft as { y: number }).y = b.height - 2 * SEGMENT_SPACING_BUFFER;
    expect(tunnelsOf(g)).toHaveLength(2);
    (b.topLeft as { y: number }).y = 0;
    // Obscured in the middle just enough to leave two tunnels.
    placedNode(g, 2, [1000, b.height - SEGMENT_SPACING_BUFFER * 2], [3000, SEGMENT_SPACING_BUFFER]);
    expect(tunnelsOf(g)).toHaveLength(2);
    // Another obstacle takes the top one.
    placedNode(g, 3, [1000, SEGMENT_SPACING_BUFFER], [3000, 0]);
    expect(tunnelsOf(g)).toHaveLength(1);
  });

  it('keeps a vertical tunnel on a narrow sequence step', () => {
    const g = newGraph();
    const step = placedNode(g, 0, [30, 40], [0, 0]);
    const peer = placedNode(g, 1, [30, 40], [0, 100]);
    const sequence = { nodes: [step, newNode(2, 30, 40)] } as unknown as Sequence;
    step.sequence = sequence;
    for (const [from, to] of [
      [step, peer],
      [peer, step],
    ] as const) {
      const { ranges, visibleHorizontally } = tunnelRangesBetweenChecked(g, from, to, false, {
        step: () => undefined,
        isDescendant: () => false,
      });
      expect(visibleHorizontally).toBe(false);
      expect(ranges).toEqual([{ start: 0, end: 15 }]);
      // Go's test: the same through the stage guard's variant.
      const guard = new RouteWorkGuard('test', 100);
      expect(tunnelRangesBetweenGuarded(g, from, to, false, guard)).toEqual({
        ranges: [{ start: 0, end: 15 }],
        visibleHorizontally: false,
      });
      expect(guard.used).toBeGreaterThan(0);
    }
  });

  it('walks the ancestry on the stage guard, a step for each level', () => {
    const g = newGraph();
    const outer = placedNode(g, 0, [300, 300], [0, 0]);
    const inner = placedNode(g, 1, [100, 100], [50, 50]);
    const leaf = placedNode(g, 2, [10, 10], [60, 60]);
    inner.container = outer;
    leaf.container = inner;
    const guard = new RouteWorkGuard('test', 100);
    expect(isDescendantOfWithRouteGuard(leaf, outer, guard)).toBe(true);
    expect(guard.used).toBe(3);
    expect(isDescendantOfWithRouteGuard(outer, leaf, guard)).toBe(false);
    expect(isDescendantOfWithRouteGuard(leaf, undefined, guard)).toBe(true);
    expect(isDescendantOfWithRouteGuard(leaf, leaf, guard)).toBe(true);
  });
});
