// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/layout_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/layout_test.go (d2 411e9ce52):
// TestRestoreSubgraphEdgeAbductions. layout_test.go's other test, TestIsDescendantOfClusterVessel,
// is in node-geometry.spec.ts. Go has no unit test of `ApplyEdgeAbductions`.
import { describe, expect, it } from 'vitest';
import type { EdgeAbduction } from './cluster.ts';
import { NO_ARROWHEAD, TRIANGLE_ARROWHEAD } from './edge-style.ts';
import { addNodeToContainer, addNodeUnchecked, connect, newGraph } from './graph.ts';
import type { Graph } from './graph.ts';
import { copyEntitiesFrom } from './graph-placement.ts';
import { abductEdges, restoreEdgeAbductions } from './layout-abductions.ts';
import { newNode } from './node.ts';
import type { Node } from './node.ts';
import { splitSubgraphs } from './subgraph-split.ts';

const NO_EXTRAS = { includeContainers: false, includeNears: false, traverseTrees: false };

// ┌────────────┐   ┌──────────────┐
// │ 0  ┌───┐   │   │ 4 ┌────────┐ │
// │    │ 1 │   │   │   │ 6 ┌──┐ │ │
// │    └───┘   │   │   │   │7 │ │ │
// └────────────┘   │   │   └──┘ │ │
//   0,1 → 2,3      │   └────────┘ │
// ┌────────────┐   └──────────────┘
// │ 2  ┌───┐   │     4,6,7 → 5
// │    │ 3 │   │   ┌──────────────┐
// │    └───┘   │   │ 5            │
// └────────────┘   └──────────────┘
function abductionGraph(): Graph {
  const g1 = newGraph();
  for (let i = 0; i < 8; i++) addNodeUnchecked(g1, newNode(i, 50, 50));
  const n = (i: number): Node => g1.nodes[i] as Node;
  addNodeToContainer(g1, undefined, n(0));
  addNodeToContainer(g1, n(0), n(1));
  addNodeToContainer(g1, undefined, n(2));
  addNodeToContainer(g1, n(2), n(3));
  addNodeToContainer(g1, undefined, n(4));
  addNodeToContainer(g1, n(4), n(6));
  addNodeToContainer(g1, n(6), n(7));
  addNodeToContainer(g1, undefined, n(5));
  for (const [i, j] of [
    [0, 2],
    [0, 3],
    [1, 2],
    [1, 3],
    [4, 5],
    [6, 5],
    [7, 5],
  ] as const) {
    const e = connect(g1, n(i), n(j));
    e.sourceArrowhead = NO_ARROWHEAD;
    e.targetArrowhead = TRIANGLE_ARROWHEAD;
  }
  return g1;
}

/** The edge counts of nodes 0 to 7. */
function edgeCounts(g: Graph): number[] {
  return g.nodes.map((n) => n.edges.length);
}

describe('restoreEdgeAbductions', () => {
  it('restores one subgraph at a time (TestRestoreSubgraphEdgeAbductions)', () => {
    const g1 = abductionGraph();
    const g2 = newGraph();
    copyEntitiesFrom(g2, g1);
    for (const child of g1.containers.get(undefined) ?? []) addNodeUnchecked(g2, child);

    let abductions: EdgeAbduction[] | undefined = abductEdges(g1, undefined, g2);
    expect(abductions).toHaveLength(5);

    const subgraphs = splitSubgraphs(g2, NO_EXTRAS);
    expect(subgraphs).toHaveLength(2);
    const [left, right] = subgraphs as [Graph, Graph];

    //                        0  1  2  3  4  5  6  7
    expect(edgeCounts(g1)).toEqual([4, 0, 4, 0, 3, 3, 0, 0]);

    // The left subgraph's abductions come back; the right's stay.
    abductions = restoreEdgeAbductions(left, abductions);
    expect(abductions).toHaveLength(2);
    expect(edgeCounts(g1)).toEqual([2, 2, 2, 2, 3, 3, 0, 0]);

    // Again: nothing changes.
    abductions = restoreEdgeAbductions(left, abductions);
    expect(abductions).toHaveLength(2);
    expect(edgeCounts(g1)).toEqual([2, 2, 2, 2, 3, 3, 0, 0]);

    // The right subgraph's: none is left, which Go returns as nil.
    abductions = restoreEdgeAbductions(right, abductions);
    expect(abductions).toBeUndefined();
    expect(edgeCounts(g1)).toEqual([2, 2, 2, 2, 1, 3, 1, 1]);
  });
});
