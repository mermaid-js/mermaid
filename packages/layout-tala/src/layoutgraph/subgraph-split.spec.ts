// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/graph_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/graph_test.go (TestGraphSplitting,
// TestGraphSplittingNears, TestSplitSubgraphsCopyEntities) and resource_cancellation_test.go
// (TestSplitSubgraphsPreservesDuplicateEdgeDeduplication) (d2 411e9ce52).
// TestSplitSubgraphsMidLoopCancellationRestoresGraphReferences is not ported: the port has no
// cancellation (README, "Context"). Go's `AddNode` is `addNodeUnchecked` here: the nodes have
// no position, so Go's occupancy check never finds one.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Cluster } from './cluster.ts';
import { addNodeUnchecked, connect, newGraph } from './graph.ts';
import type { Graph } from './graph.ts';
import { addNear, newNode } from './node.ts';
import type { Node } from './node.ts';
import type { Sequence } from './sequence.ts';
import { splitSubgraphs } from './subgraph-split.ts';

const NO_EXTRAS = { includeContainers: false, includeNears: false, traverseTrees: false };
const NEARS = { ...NO_EXTRAS, includeNears: true };

function addNode(g: Graph, id: number, width: number, height: number): Node {
  const node = newNode(id, width, height);
  addNodeUnchecked(g, node);
  return node;
}

/** Go's test helper `connectByID`. */
function connectById(g: Graph, a: number, b: number): void {
  const nodeA = g.nodes.find((n) => n.id === a);
  const nodeB = g.nodes.find((n) => n.id === b);
  if (nodeA === undefined || nodeB === undefined) throw new Error('no such node');
  connect(g, nodeA, nodeB);
}

describe('splitSubgraphs', () => {
  it('splits by edges (TestGraphSplitting)', () => {
    let g = newGraph();
    addNode(g, 1, 5, 5);
    addNode(g, 2, 2, 5);
    connectById(g, 1, 2);
    addNode(g, 3, 5, 5);
    addNode(g, 4, 2, 5);
    connectById(g, 3, 4);
    expect(splitSubgraphs(g, NEARS)).toHaveLength(2);

    g = newGraph();
    addNode(g, 1, 5, 5);
    addNode(g, 2, 2, 5);
    addNode(g, 3, 2, 5);
    addNode(g, 4, 2, 5);
    connectById(g, 1, 2);
    connectById(g, 2, 3);
    connectById(g, 1, 4);
    addNode(g, 5, 5, 5);
    addNode(g, 6, 2, 5);
    connectById(g, 5, 6);
    addNode(g, 7, 5, 5);
    addNode(g, 8, 2, 5);
    expect(splitSubgraphs(g, NEARS)).toHaveLength(4);
  });

  it('joins nears only when asked (TestGraphSplittingNears)', () => {
    const g = newGraph();
    const n1 = addNode(g, 1, 5, 5);
    const n2 = addNode(g, 2, 2, 5);
    const n3 = addNode(g, 3, 2, 5);
    const n4 = addNode(g, 4, 2, 5);
    addNear(n1, n2);
    addNear(n2, n3);
    addNear(n3, n4);

    expect(splitSubgraphs(g, NEARS)).toHaveLength(1);

    const subgraphs = splitSubgraphs(g, NO_EXTRAS);
    expect(subgraphs).toHaveLength(4);
    for (const sg of subgraphs) expect(sg.nodes).toHaveLength(1);
  });

  it('shares the entities with every subgraph (TestSplitSubgraphsCopyEntities)', () => {
    const g = newGraph();
    g.containers.set(newNode(1, 1, 1), []);
    const clusterVessel = newNode(2, 1, 1);
    const cluster: Cluster = {
      vessel: clusterVessel,
      nodes: [],
      arrangement: '',
      desiredArrangement: '',
      graph: g,
      edgeAbductions: [],
      padding: 0,
      fixedSize: false,
      container: undefined,
    };
    g.clusters.set(clusterVessel, cluster);
    g.trees.set(newNode(4, 1, 1), []);
    const sequenceVessel = newNode(5, 1, 1);
    const sequence: Sequence = {
      vessel: sequenceVessel,
      nodes: [],
      graph: g,
      edgeAbductions: [],
      container: undefined,
    };
    g.sequences.set(sequenceVessel, sequence);
    addNode(g, 1, 5, 5);
    addNode(g, 2, 2, 5);

    const subgraphs = splitSubgraphs(g, NO_EXTRAS);
    expect(subgraphs).toHaveLength(2);
    for (const sg of subgraphs) {
      expect(sg.containers).toBe(g.containers);
      expect(sg.clusters).toBe(g.clusters);
      expect(sg.trees).toBe(g.trees);
      expect(sg.sequences).toBe(g.sequences);
    }
  });

  it('keeps one copy of a duplicated edge (TestSplitSubgraphsPreservesDuplicateEdgeDeduplication)', () => {
    const g = newGraph();
    const from = newNode(1, 10, 10);
    from.topLeft = newPoint(0, 0);
    const to = newNode(2, 10, 10);
    to.topLeft = newPoint(20, 0);
    addNodeUnchecked(g, from);
    addNodeUnchecked(g, to);
    const edge = connect(g, from, to);
    g.edges.push(edge);

    const graphs = splitSubgraphs(g, NO_EXTRAS);
    expect(graphs).toHaveLength(1);
    expect(graphs[0]?.edges).toEqual([edge]);
    expect(graphs[0]?.edges[0]).toBe(edge);
  });
});
