// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/trees/domain_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/trees/domain_test.go, placement_test.go,
// placement_correctness_test.go and direction_order_test.go (d2 411e9ce52): the extraction of
// trees (`TestExtractTreesDirected`, `…Undirected`, `…Mixed`, `TestExtractDirectedPair`,
// `TestExtractLineGraph`, `TestExtractDirectedGraph1` to `3`, `TestSqlTableTree`), the placement
// of the extracted trees (`TestPlaceTreesMixed`), and the placement trees built from them
// (`TestBuildPlacementTreesForIsolatedTree`, `TestPlacementTreesDoNotMergeDisconnectedSentinels`,
// `TestPlacementTreesInDirectionOrder`).
import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import { TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import {
  addNewNodeToContainer,
  addNodeToContainer,
  addNodeUnchecked,
  connect,
  newGraph,
} from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { orientation } from '../layoutgraph/node-geometry.ts';
import { newNode, setShape } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { sortedTreeDirections, treesPlace, treesPreprocess } from './layout.ts';
import { treeSize } from './preprocess-helpers.ts';
import {
  createDirectedGraph1,
  createDirectedGraph2,
  createDirectedGraph3,
  createDirectedPairGraph,
  createDirectedTreeGraph,
  createLineGraph,
  createMixedTreeGraph,
  createUndirectedTreeGraph,
  makeNode,
  mustBuildPlacementTrees,
  mustExtractTrees,
} from './testing/tree-graphs.ts';
import { BIDIRECTIONAL, INWARDS, newWorkGuard, OUTWARDS } from './types.ts';
import type { TreeEdgeDirection } from './types.ts';

/** The checks every extract test makes of what stays in the graph. */
function expectRemaining(g: Graph, nodes: readonly number[], edgeCount: number): void {
  expect(g.nodes).toHaveLength(nodes.length);
  expect(g.edges).toHaveLength(edgeCount);
  for (const n of g.nodes) expect(nodes).toContain(Number(n.id));
  for (const e of g.edges) {
    expect(nodes).toContain(Number(e.to.id));
    expect(nodes).toContain(Number(e.from.id));
  }
}

describe('extractTrees', () => {
  it('takes the directed trees off the core (TestExtractTreesDirected)', () => {
    const { g, getNode } = createDirectedTreeGraph();
    expect(g.nodes).toHaveLength(7);
    expect(g.edges).toHaveLength(7);
    const nodeToTreeRoots = mustExtractTrees(g);
    expectRemaining(g, [0, 2], 2);
    expect(nodeToTreeRoots.size).toBe(1);
    const roots = nodeToTreeRoots.get(getNode.get(2) as Node) ?? [];
    expect(roots).toHaveLength(3);
    for (const root of roots) expect([1, 3, 4]).toContain(Number(root.node.id));
  });

  it('takes the undirected trees off the core (TestExtractTreesUndirected)', () => {
    const { g, getNode } = createUndirectedTreeGraph();
    expect(g.nodes).toHaveLength(7);
    expect(g.edges).toHaveLength(7);
    const nodeToTreeRoots = mustExtractTrees(g);
    expectRemaining(g, [0, 2], 2);
    expect(nodeToTreeRoots.size).toBe(1);
    const roots = nodeToTreeRoots.get(getNode.get(2) as Node) ?? [];
    expect(roots).toHaveLength(3);
    for (const root of roots) expect([1, 3, 4]).toContain(Number(root.node.id));
  });

  it('takes trees of mixed directions off the core (TestExtractTreesMixed)', () => {
    const { g, getNode } = createMixedTreeGraph();
    expect(g.nodes).toHaveLength(16);
    expect(g.edges).toHaveLength(16);
    const nodeToTreeRoots = mustExtractTrees(g);
    expectRemaining(g, [4, 5], 2);
    expect(nodeToTreeRoots.size).toBe(2);
    const roots4 = nodeToTreeRoots.get(getNode.get(4) as Node) ?? [];
    expect(roots4).toHaveLength(3);
    for (const root of roots4) expect([0, 6, 7]).toContain(Number(root.node.id));
    const roots5 = nodeToTreeRoots.get(getNode.get(5) as Node) ?? [];
    expect(roots5).toHaveLength(1);
    expect(roots5[0]?.node).toBe(getNode.get(9));
  });

  it('takes the leaf of a directed pair (TestExtractDirectedPair)', () => {
    const { g, getNode } = createDirectedPairGraph();
    expect(g.nodes).toHaveLength(2);
    expect(g.edges).toHaveLength(1);
    const nodeToTreeRoots = mustExtractTrees(g);
    expectRemaining(g, [0], 0);
    expect(nodeToTreeRoots.size).toBe(1);
    const roots = nodeToTreeRoots.get(getNode.get(0) as Node) ?? [];
    expect(roots).toHaveLength(1);
    expect(roots[0]?.node).toBe(getNode.get(1));
    expect(roots[0]?.children).toHaveLength(0);
  });

  it('takes a line as one tree (TestExtractLineGraph)', () => {
    const { g, getNode } = createLineGraph();
    expect(g.nodes).toHaveLength(3);
    expect(g.edges).toHaveLength(2);
    const nodeToTreeRoots = mustExtractTrees(g);
    expectRemaining(g, [0], 0);
    expect(nodeToTreeRoots.size).toBe(1);
    const roots = nodeToTreeRoots.get(getNode.get(0) as Node) ?? [];
    expect(roots).toHaveLength(1);
    expect(roots[0]?.node).toBe(getNode.get(1));
  });

  it('merges roots that point at one node (TestExtractDirectedGraph1)', () => {
    const { g, getNode } = createDirectedGraph1();
    expect(g.nodes).toHaveLength(6);
    expect(g.edges).toHaveLength(5);
    const nodeToTreeRoots = mustExtractTrees(g);
    expectRemaining(g, [3], 0);
    expect(nodeToTreeRoots.size).toBe(1);
    const roots = nodeToTreeRoots.get(getNode.get(3) as Node) ?? [];
    expect(roots).toHaveLength(3);
    for (const root of roots) expect([0, 2, 4]).toContain(Number(root.node.id));
  });

  it('merges a chain whose edges lead out (TestExtractDirectedGraph2)', () => {
    const { g, getNode } = createDirectedGraph2();
    expect(g.nodes).toHaveLength(6);
    expect(g.edges).toHaveLength(5);
    const nodeToTreeRoots = mustExtractTrees(g);
    expectRemaining(g, [2], 0);
    expect(nodeToTreeRoots.size).toBe(1);
    const roots = nodeToTreeRoots.get(getNode.get(2) as Node) ?? [];
    expect(roots).toHaveLength(1);
    expect(roots[0]?.node.id).toBe(3);
    expect(treeSize(roots[0], newWorkGuard('TreeSize'))).toBe(5);
  });

  it('merges a line with branches into one tree (TestExtractDirectedGraph3)', () => {
    const { g, getNode } = createDirectedGraph3();
    expect(g.nodes).toHaveLength(7);
    expect(g.edges).toHaveLength(6);
    const nodeToTreeRoots = mustExtractTrees(g);
    expectRemaining(g, [2], 0);
    expect(nodeToTreeRoots.size).toBe(1);
    const roots = nodeToTreeRoots.get(getNode.get(2) as Node) ?? [];
    expect(roots).toHaveLength(1);
    expect(roots[0]?.node.id).toBe(3);
    expect(treeSize(roots[0], newWorkGuard('TreeSize'))).toBe(6);
  });

  it('skips a container that forces a hierarchy (extractTrees)', () => {
    const g = newGraph();
    const box = makeNode(1);
    box.isContainer = true;
    box.forceHierarchy = true;
    addNodeUnchecked(g, box);
    addNodeToContainer(g, undefined, box);
    const members = [2, 3, 4].map((id) => makeNode(id));
    for (const m of members) {
      addNodeUnchecked(g, m);
      addNodeToContainer(g, box, m);
    }
    connect(g, members[0] as Node, members[1] as Node);
    connect(g, members[1] as Node, members[2] as Node);
    expect(mustExtractTrees(g).size).toBe(0);
    expect(g.nodes).toHaveLength(4);
    expect(g.edges).toHaveLength(2);
    // The same line in a container that does not force one is a tree.
    box.forceHierarchy = false;
    expect(mustExtractTrees(g).size).toBe(1);
    expect(g.nodes).toHaveLength(2);
  });

  it('leaves a table with its component in the graph (TestSqlTableTree)', () => {
    const { g } = createDirectedGraph3();
    setShape(g.nodes[3] as Node, 'Table');
    expect(mustExtractTrees(g).size).toBe(0);
  });
});

describe('treesPlace', () => {
  it('puts the extracted trees round their sentinels (TestPlaceTreesMixed)', () => {
    const { g, getNode } = createMixedTreeGraph();
    g.trees = mustExtractTrees(g);
    treesPlace(newRunContext('PlaceTreesTest'), g, undefined);
    const at = (n: number): Node => getNode.get(n) as Node;
    const expected: [number, number, Orientation][] = [
      [4, 5, Orientation.Left],
      [4, 0, Orientation.Top],
      [0, 1, Orientation.Top],
      [1, 2, Orientation.Top],
      [2, 3, Orientation.Top],
      [4, 6, Orientation.Bottom],
      [6, 12, Orientation.Bottom],
      [6, 11, Orientation.Bottom],
      [4, 7, Orientation.Right],
      [7, 8, Orientation.Right],
      [7, 13, Orientation.Right],
      [5, 9, Orientation.Left],
      [9, 10, Orientation.Left],
      [10, 14, Orientation.Left],
      [10, 15, Orientation.Left],
    ];
    for (const [a, b, want] of expected) {
      expect(orientation(at(a), at(b)), `${a} to ${b}`).toBe(want);
    }
    const positions: [number, number, number][] = [
      [0, 300, 400],
      [1, 300, 600],
      [2, 300, 800],
      [3, 300, 1000],
      [4, 300, 200],
      [5, 800, 200],
      [6, 300, 0],
      [7, 100, 200],
      [8, -100, 275],
      [9, 1000, 200],
      [10, 1200, 200],
      [11, 375, -200],
      [12, 225, -200],
      [13, -100, 125],
      [14, 1400, 125],
      [15, 1400, 275],
    ];
    for (const [n, x, y] of positions) expect(at(n).topLeft, `node ${n}`).toEqual(newPoint(x, y));
  });
});

describe('buildPlacementTrees', () => {
  it('merges the roots of an isolated tree that match (TestBuildPlacementTreesForIsolatedTree)', () => {
    // Trees 7 and 8 merge: same direction, same arrowhead at 0. Trees 1 and 8 or 7 do not: other
    // direction. Trees 4 and 7 or 8 do not: another arrowhead at 0.
    const g = newGraph();
    const nodes = Array.from({ length: 13 }, (_, i) => newNode(i + 1, 10, 10));
    for (const n of nodes) addNewNodeToContainer(g, undefined, n);
    const link = (i: number, j: number, source: boolean, target: boolean): void => {
      const e = connect(g, nodes[i] as Node, nodes[j] as Node);
      if (source) e.sourceArrowhead = TRIANGLE_ARROWHEAD;
      if (target) e.targetArrowhead = TRIANGLE_ARROWHEAD;
    };
    link(0, 1, false, true);
    link(2, 1, false, true);
    link(3, 1, false, true);
    link(4, 0, false, true);
    link(4, 5, false, true);
    link(4, 6, false, true);
    link(0, 8, false, true);
    link(8, 9, false, true);
    link(8, 10, false, true);
    link(0, 7, false, false);
    link(7, 11, false, true);
    link(7, 12, false, true);
    g.trees = mustExtractTrees(g);

    const trees = mustBuildPlacementTrees(g);
    expect(trees).toHaveLength(3);
    for (const tree of trees) {
      if (tree.children.length === 2) {
        const set = new Set(tree.children.map((c) => c.node));
        set.delete(nodes[7] as Node);
        set.delete(nodes[8] as Node);
        expect(set.size, 'nodes 7 and 8 are siblings').toBe(0);
      } else {
        expect(tree.children).toHaveLength(1);
        const c = tree.children[0]?.node;
        expect(c === nodes[4] || c === nodes[1], 'only nodes 1 and 4 are isolated children').toBe(
          true
        );
      }
    }
  });

  it('does not merge trees of disconnected sentinels (TestPlacementTreesDoNotMergeDisconnectedSentinels)', () => {
    const g = newGraph();
    const directedCenter = newNode(101, 10, 10);
    addNewNodeToContainer(g, undefined, directedCenter);
    for (let i = 0; i < 3; i++) {
      const leaf = newNode(102 + i, 10, 10);
      addNewNodeToContainer(g, undefined, leaf);
      connect(g, directedCenter, leaf).targetArrowhead = TRIANGLE_ARROWHEAD;
    }
    const undirectedCenter = newNode(201, 10, 10);
    addNewNodeToContainer(g, undefined, undirectedCenter);
    for (let i = 0; i < 3; i++) {
      const leaf = newNode(202 + i, 10, 10);
      addNewNodeToContainer(g, undefined, leaf);
      connect(g, undirectedCenter, leaf);
    }

    treesPreprocess(g);
    expect(g.trees.size).toBe(2);
    const placementTrees = mustBuildPlacementTrees(g);
    expect(placementTrees).toHaveLength(2);
    for (const placementTree of placementTrees) {
      for (const child of placementTree.children) {
        const edge = child.sentinelEdge;
        expect(edge?.from === placementTree.node || edge?.to === placementTree.node).toBe(true);
      }
    }
  });

  it('creates the placement trees of a tree in a fixed order (TestPlacementTreesInDirectionOrder)', () => {
    let want = '';
    for (let run = 0; run < 40; run++) {
      const g = newGraph();
      const nodes = Array.from({ length: 7 }, (_, i) => makeNode(i));
      nodes.forEach((n, i) => {
        n.topLeft = newPoint(200 * i, 0);
        addNodeUnchecked(g, n);
        addNodeToContainer(g, undefined, n);
      });
      const directed = (a: number, b: number): void => {
        connect(g, nodes[a] as Node, nodes[b] as Node).targetArrowhead = TRIANGLE_ARROWHEAD;
      };
      // Hub 0: leaves 1-3 point at it, it points at leaves 4-6.
      for (const [a, b] of [
        [1, 0],
        [2, 0],
        [3, 0],
        [0, 4],
        [0, 5],
        [0, 6],
      ] as const)
        directed(a, b);
      g.trees = mustExtractTrees(g);
      const placement = mustBuildPlacementTrees(g);
      const got = placement
        .map((tree) => `[${tree.children.map((child) => ` ${String(child.node.id)}`).join('')} ]`)
        .join('');
      if (run === 0) {
        want = got;
        expect(placement.length, got).toBeGreaterThanOrEqual(2);
        continue;
      }
      expect(got, `run ${run}`).toBe(want);
    }
    const byDirection = new Map<TreeEdgeDirection, never[]>([
      [BIDIRECTIONAL, []],
      [INWARDS, []],
      [OUTWARDS, []],
      ['Other' as TreeEdgeDirection, []],
    ]);
    expect(sortedTreeDirections(byDirection)).toEqual([OUTWARDS, INWARDS, BIDIRECTIONAL, 'Other']);
  });
});
