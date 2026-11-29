// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout), Copyright 2022 Terrastruct Inc.

// Port of TestBranchSlotsPreserveAuthoredPathDirection (d2 d2layouts/d2talalayout/
// sibling_order_test.go, d2 411e9ce52), on the adapter's records: D2's `b <- hub` is an edge the
// in pass turned round (`reversedForLayout`). The Mermaid goldens check the rest against Go
// (`nightly-check/layout-tala-branches.mmd`).
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newHierarchy } from '../layoutgraph/hierarchy.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { orderEquivalentBranchSlots } from './branch-slots.ts';

/** hub, then a, b and c in declared order, each a leaf of hub, b's edge authored reversed. */
function fan(slotsX: readonly [number, number, number]): { graph: Graph; leaves: Node[] } {
  const graph = newGraph();
  const hub = newNode(1, 60, 40);
  const leaves = [2, 3, 4].map((id) => newNode(id, 60, 40));
  const h = newHierarchy();
  for (const n of [hub, ...leaves]) {
    addNewNodeToContainer(graph, undefined, n);
    n.hierarchy = h;
    h.levels.set(n, n === hub ? 0 : 1);
  }
  hub.topLeft = newPoint(110, 0);
  for (const [i, leaf] of leaves.entries()) {
    leaf.topLeft = newPoint(slotsX[i] as number, 100);
    const e = connect(graph, hub, leaf);
    e.id = i + 1;
    e.reversedForLayout = i === 1;
    const x = (slotsX[i] as number) + 30;
    e.points = [newPoint(140, 40), newPoint(x, 40), newPoint(x, 100)];
  }
  return { graph, leaves };
}

describe('orderEquivalentBranchSlots', () => {
  it('swaps interchangeable branches into declared order, and keeps one authored in reverse', () => {
    // a at 200, b at 0, c at 100: a and c can exchange slots; b has its own presentation.
    const { graph, leaves } = fan([200, 0, 100]);
    orderEquivalentBranchSlots(graph, graph);
    const [a, b, c] = leaves as [Node, Node, Node];
    expect([a.topLeft?.x, b.topLeft?.x, c.topLeft?.x]).toEqual([100, 0, 200]);
    for (const leaf of leaves) {
      const edge = leaf.edges[0];
      expect(edge?.points.at(-1)?.x).toBe((leaf.topLeft?.x ?? 0) + 30);
    }
  });

  it('leaves branches already in declared order where they are', () => {
    const { graph, leaves } = fan([0, 100, 200]);
    orderEquivalentBranchSlots(graph, graph);
    expect(leaves.map((n) => n.topLeft?.x)).toEqual([0, 100, 200]);
  });

  it('needs three members of a hierarchy', () => {
    const { graph, leaves } = fan([200, 0, 100]);
    for (const n of graph.nodes.slice(2)) n.hierarchy = undefined;
    orderEquivalentBranchSlots(graph, graph);
    expect(leaves.map((n) => n.topLeft?.x)).toEqual([200, 0, 100]);
  });
});
