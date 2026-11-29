// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/discovery_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/discovery_test.go (d2 411e9ce52).
// TestRemoveDuplicateEdgesCancellationPreservesGraphAndWeights is a cancellation test and has
// no counterpart: the port has no context.

import { describe, expect, it } from 'vitest';
import { NO_ARROWHEAD, TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { isDirected } from '../layoutgraph/edge-arrows.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { hierarchyRankWeight } from '../layoutgraph/hierarchy-access.ts';
import { newHierarchy } from '../layoutgraph/hierarchy.ts';
import type { Hierarchy } from '../layoutgraph/hierarchy.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import type { Cluster } from '../layoutgraph/cluster.ts';
import type { Sequence } from '../layoutgraph/sequence.ts';
import { countEdgeDirection, isValid } from './discovery-checks.ts';
import { findCycleEdges } from './discovery-cycles.ts';
import { makeSimpleDAG, removeDuplicateEdges } from './discovery-dag.ts';
import { assign, build } from './discovery.ts';
import type { HierarchyDiscovery } from './discovery.ts';
import { candidates } from './eligibility.ts';
import { isSink, isSource } from './placement-geometry.ts';
import {
  addNodes,
  connectDirected,
  disconnect,
  setContainerChildrenForTest,
} from './testing/discovery-graphs.ts';

const newDiscovery = (): HierarchyDiscovery => ({
  skipDirectedSplitJoins: false,
  usedDirectedSplitJoin: false,
});

const ctx = () => newRunContext('test');

function level(h: Hierarchy | undefined, node: Node): number | undefined {
  return h?.levels.get(node) ?? (h === undefined ? undefined : 0);
}

/** The graph of TestBuildHierarchy and TestCountHierarchyEdgeDirections. */
function buildHierarchyGraph(): {
  g: Graph;
  n: Node[];
  edges: ReturnType<typeof connectDirected>[];
} {
  const g = newGraph();
  const n = [
    undefined,
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => addNode(g, newNode(i, 1, 1))),
  ] as Node[];
  const edges = [
    [1, 6],
    [1, 4],
    [5, 4],
    [5, 3],
    [4, 2],
    [3, 2],
    [5, 2],
    [2, 6],
    [7, 8],
    [8, 6],
  ].map(([a, b]) => connectDirected(g, n[a as number] as Node, n[b as number] as Node));
  return { g, n, edges };
}

describe('hierarchy discovery (discovery_test.go)', () => {
  it('TestBuildPropagatesRankErrors', () => {
    const graph = newGraph();
    const source = newNode(1, 10, 10);
    const target = newNode(1, 10, 10);
    addNewNodeToContainer(graph, undefined, source);
    addNewNodeToContainer(graph, undefined, target);
    const edge = connect(graph, source, target);
    edge.targetArrowhead = TRIANGLE_ARROWHEAD;
    let hierarchy: Hierarchy | undefined;
    let error: unknown;
    try {
      hierarchy = build(newDiscovery(), graph, true, candidates(graph), undefined);
    } catch (e) {
      error = e;
    }
    expect(hierarchy).toBeUndefined();
    expect(String(error)).toContain('TALA RankDAG failed');
    expect(String(error)).toContain('duplicate node ID 1');
  });

  it('Test1N1Hierarchies', () => {
    for (const full of [true, false]) {
      const g = newGraph();
      for (let i = 0; i < 8; i++) addNewNodeToContainer(g, undefined, newNode(i, 50, 50));
      for (let i = 1; i < 7; i++) {
        connectDirected(g, g.nodes[0] as Node, g.nodes[i] as Node);
        if (full || i % 2 === 0) connectDirected(g, g.nodes[i] as Node, g.nodes[7] as Node);
      }
      assign(ctx(), g, undefined, candidates(g));
      // Ignore1N1: a plain 1-N-1 is no hierarchy; NotFull1N1: some middle nodes lack a branch.
      for (const node of g.nodes) expect(node.hierarchy !== undefined).toBe(!full);
    }
  });

  it('TestBuildHierarchy', () => {
    const { g, n } = buildHierarchyGraph();
    const hierarchy = build(newDiscovery(), g, false, candidates(g), undefined);
    const want = [undefined, 0, 2, 1, 1, 0, 3, 1, 2];
    for (let i = 1; i <= 8; i++) expect(level(hierarchy, n[i] as Node)).toBe(want[i]);

    const assertNoHierarchy = (): void => {
      expect(build(newDiscovery(), g, false, candidates(g), undefined)).toBeUndefined();
    };
    const n4 = n[4] as Node;
    // clusters
    n4.isClusterVessel = true;
    g.clusters.set(n4, {} as Cluster);
    assertNoHierarchy();
    g.clusters.delete(n4);
    n4.isClusterVessel = false;
    // trees
    g.trees.set(n4, []);
    assertNoHierarchy();
    g.trees.delete(n4);
    // sequences
    g.sequences.set(n4, {} as Sequence);
    assertNoHierarchy();
    g.sequences.delete(n4);
    // no sink
    const e6To1 = connectDirected(g, n[6] as Node, n[1] as Node);
    assertNoHierarchy();
    disconnect(g, e6To1);
    // no source
    connectDirected(g, n[5] as Node, n[1] as Node);
    connectDirected(g, n[1] as Node, n[5] as Node);
    assertNoHierarchy();
  });

  it('TestCountHierarchyEdgeDirections', () => {
    const { g, edges } = buildHierarchyGraph();
    const hierarchy = build(newDiscovery(), g, false, candidates(g), undefined) as Hierarchy;
    expect(countEdgeDirection(hierarchy, g)).toEqual({ forward: 10, backOrNeutral: 0 });
    (edges[3] as ReturnType<typeof connectDirected>).targetArrowhead = NO_ARROWHEAD;
    (edges[4] as ReturnType<typeof connectDirected>).sourceArrowhead = TRIANGLE_ARROWHEAD;
    expect(countEdgeDirection(hierarchy, g)).toEqual({ forward: 8, backOrNeutral: 2 });
  });

  it('TestIsValidHierarchy', () => {
    const g = newGraph();
    const ids = [1, 2, 3, 4, 5, 6, 6];
    const [n1, n2, n3, n4, n5, n6, n7] = ids.map((id) => addNode(g, newNode(id, 1, 1))) as [
      Node,
      Node,
      Node,
      Node,
      Node,
      Node,
      Node,
    ];
    const hierarchy = newHierarchy();
    for (const [a, b] of [
      [n1, n2],
      [n1, n3],
      [n3, n4],
      [n3, n5],
      [n2, n5],
      [n5, n6],
      [n5, n7],
      [n4, n7],
      [n4, n6],
    ] as const) {
      connect(g, a, b);
    }
    const check = (levelCount: number, levels: number[], sources: number, sinks: number) => {
      hierarchy.levelCount = levelCount;
      hierarchy.levels = new Map(
        [n1, n2, n3, n4, n5, n6, n7].map((node, i) => [node, levels[i] as number])
      );
      return isValid(newDiscovery(), hierarchy, g, undefined, sources, sinks);
    };
    // not enough forward edges
    expect(check(4, [0, 1, 1, 2, 2, 3, 3], 0, 0)).toBe(false);
    // too wide
    expect(check(3, [0, 1, 1, 2, 1, 1, 1], 0, 0)).toBe(false);
    // too tall
    expect(check(6, [0, 1, 2, 3, 3, 4, 5], 0, 0)).toBe(false);
    // all forward edges
    for (const e of g.edges) {
      e.sourceArrowhead = NO_ARROWHEAD;
      e.targetArrowhead = TRIANGLE_ARROWHEAD;
    }
    expect(check(3, [0, 1, 1, 1, 2, 2, 2], 1, 2)).toBe(true);
    expect(check(2, [0, 1, 1, 0, 0, 1, 1], 1, 2)).toBe(false);
  });

  it('TestAssignNodeHierarchyInsideContainers', () => {
    const g = newGraph();
    const n1 = addNode(g, newNode(1, 100, 100));
    addNewNodeToContainer(g, undefined, n1);
    const sizes = [30, 30, 50, 50, 50];
    const [n2, n3, n4, n5, n6] = sizes.map((size, i) => {
      const node = newNode(i + 2, size, size);
      addNewNodeToContainer(g, n1, node);
      return node;
    }) as [Node, Node, Node, Node, Node];
    for (const [a, b] of [
      [n2, n4],
      [n3, n4],
      [n3, n5],
      [n4, n6],
      [n5, n6],
    ] as const) {
      connectDirected(g, a, b);
    }
    assign(ctx(), g, undefined, candidates(g));
    expect(level(n2.hierarchy, n2)).toBe(0);
    expect(level(n3.hierarchy, n3)).toBe(0);
    expect(level(n4.hierarchy, n4)).toBe(1);
    expect(level(n5.hierarchy, n5)).toBe(1);
    expect(level(n6.hierarchy, n6)).toBe(2);
    expect(n1.hierarchy).toBeUndefined();
  });

  /** The containers of TestAssignNodeHierarchyWithContainers and the two after it. */
  function containerGraph(edges: readonly (readonly [number, number])[]): Graph {
    const g = newGraph();
    const nodes = addNodes(g, 8, 50);
    const containers: [Node | undefined, Node[]][] = [
      [undefined, [nodes[0], nodes[1], nodes[2], nodes[7]] as Node[]],
      [nodes[2], [nodes[3], nodes[5], nodes[6]] as Node[]],
      [nodes[3], [nodes[4]] as Node[]],
    ];
    g.containers = new Map();
    for (const [container, children] of containers)
      setContainerChildrenForTest(g, container, children);
    for (const [a, b] of edges) connectDirected(g, nodes[a] as Node, nodes[b] as Node);
    return g;
  }

  const containerLevels = [0, 0, 1, 1, 1, 1, 1, 2];

  it('TestAssignNodeHierarchyWithContainers', () => {
    const g = containerGraph([
      [0, 4],
      [0, 5],
      [1, 6],
      [6, 7],
      [3, 7],
    ]);
    assign(ctx(), g, undefined, candidates(g));
    g.nodes.forEach((node, i) => expect(level(node.hierarchy, node)).toBe(containerLevels[i]));
  });

  it('TestAssignNodeHierarchyWithContainersAndNoEdgesToDescendants', () => {
    const g = containerGraph([
      [0, 2],
      [0, 2],
      [1, 2],
      [2, 7],
      [2, 7],
    ]);
    assign(ctx(), g, undefined, candidates(g));
    g.nodes.forEach((node, i) => expect(level(node.hierarchy, node)).toBe(containerLevels[i]));
  });

  it('TestAssignNodeHierarchyWithContainersAndInternalEdges', () => {
    const g = containerGraph([
      [0, 4],
      [0, 5],
      [1, 6],
      [6, 7],
      [3, 7],
      [4, 5],
    ]);
    assign(ctx(), g, undefined, candidates(g));
    for (const node of g.nodes) expect(node.hierarchy).toBeUndefined();
  });

  it('TestIgnoreAbductionsForNodeDensityInHierarchies', () => {
    const g = newGraph();
    const nodes = addNodes(g, 12, 50);
    for (const [a, b] of [
      [0, 3],
      [1, 3],
      [1, 4],
      [1, 5],
      [4, 6],
      [4, 7],
      [4, 8],
      [5, 9],
      [5, 10],
      [5, 11],
    ] as const) {
      connectDirected(g, nodes[a] as Node, nodes[b] as Node);
    }
    g.containers = new Map();
    setContainerChildrenForTest(
      g,
      undefined,
      [0, 1, 2, 6, 7, 8, 9, 10, 11].map((i) => nodes[i] as Node)
    );
    setContainerChildrenForTest(
      g,
      nodes[2],
      [3, 4, 5].map((i) => nodes[i] as Node)
    );
    assign(ctx(), g, undefined, candidates(g));
    const want = [0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2];
    g.nodes.forEach((node, i) => expect(level(node.hierarchy, node)).toBe(want[i]));
  });

  it('TestMakeSimpleDAG', () => {
    const g = newGraph();
    const [a, b, c] = [1, 2, 3].map((id) => {
      const node = addNode(g, newNode(id, 10 + id, 10 + id));
      node.d2Id = 'abc'[id - 1];
      return node;
    }) as [Node, Node, Node];
    // undirected
    connect(g, a, b);
    // bidirectional
    const both = connect(g, b, c);
    both.sourceArrowhead = TRIANGLE_ARROWHEAD;
    both.targetArrowhead = TRIANGLE_ARROWHEAD;
    // directed
    connectDirected(g, c, a);
    // loops are ignored
    connect(g, a, a);

    const dag = makeSimpleDAG(g);
    expect(dag.nodes.length).toBe(3);
    expect(dag.edges.length).toBe(3);
    let hasSource = false;
    let hasSink = false;
    g.nodes.forEach((n, i) => {
      const d = dag.nodes[i] as Node;
      expect(d.id).toBe(n.id);
      expect(d.d2Id).toBe(n.d2Id);
      expect(d.width).toBe(n.width);
      expect(d.height).toBe(n.height);
      expect(d.edges.length).toBe(2);
      hasSource = hasSource || isSource(d);
      hasSink = hasSink || isSink(d);
    });
    const pairs = new Set<string>();
    for (const e of dag.edges) {
      expect(e.id).not.toBe(0);
      expect(isDirected(e)).toBe(true);
      pairs.add([e.from.id, e.to.id].sort().join(','));
    }
    expect(pairs).toEqual(new Set(['1,2', '1,3', '2,3']));
  });

  it('TestRemoveDuplicateEdges', () => {
    const g = newGraph();
    const [a, b, c] = [1, 2, 3].map((id) => addNode(g, newNode(id, 10, 10))) as [Node, Node, Node];
    connect(g, a, c);
    connect(g, a, b);
    connect(g, a, b);
    removeDuplicateEdges(g);
    expect(g.edges.length).toBe(2);
    expect(a.edges.length).toBe(2);
    expect(b.edges.length).toBe(1);
    expect(c.edges.length).toBe(1);
    expect(hierarchyRankWeight(g.edges[1])).toBe(2);
  });

  it('TestMakeSimpleDAGPreservesOneRankWeightPerAuthoredEdge', () => {
    const g = newGraph();
    const a = addNode(g, newNode(1, 10, 10));
    const b = addNode(g, newNode(2, 10, 10));
    for (const [source, target] of [
      [NO_ARROWHEAD, TRIANGLE_ARROWHEAD],
      [NO_ARROWHEAD, TRIANGLE_ARROWHEAD],
      [TRIANGLE_ARROWHEAD, NO_ARROWHEAD],
      [NO_ARROWHEAD, NO_ARROWHEAD],
      [TRIANGLE_ARROWHEAD, TRIANGLE_ARROWHEAD],
    ] as const) {
      const edge = connect(g, a, b);
      edge.sourceArrowhead = source;
      edge.targetArrowhead = target;
    }
    // Loops are not structural and add no rank weight.
    connect(g, a, a);
    const dag = makeSimpleDAG(g);
    expect(dag.edges.length).toBe(1);
    expect(hierarchyRankWeight(dag.edges[0])).toBe(5);
  });

  it('TestMakeSimpleDAGNeutralExpansionKeepsUnitRankWeight', () => {
    for (const [source, target] of [
      [NO_ARROWHEAD, NO_ARROWHEAD],
      [TRIANGLE_ARROWHEAD, TRIANGLE_ARROWHEAD],
    ] as const) {
      for (const reverseDeclaration of [false, true]) {
        const g = newGraph();
        const a = addNode(g, newNode(1, 10, 10));
        const b = addNode(g, newNode(2, 10, 10));
        const edge = reverseDeclaration ? connect(g, b, a) : connect(g, a, b);
        edge.sourceArrowhead = source;
        edge.targetArrowhead = target;
        const dag = makeSimpleDAG(g);
        expect(dag.edges.length).toBe(1);
        expect(hierarchyRankWeight(dag.edges[0])).toBe(1);
      }
    }
  });

  it('TestFindCycles', () => {
    const g = newGraph();
    const nodes = addNodes(g, 12, 10);
    const edges = [
      [11, 8],
      [11, 9],
      [11, 10],
      [8, 7],
      [9, 7],
      [10, 5],
      [7, 6],
      [7, 3],
      [7, 4],
      [6, 3],
      [6, 4],
      [3, 8],
      [3, 2],
      [4, 9],
      [4, 2],
      [5, 0],
      [1, 0],
      [2, 0],
    ].map(([a, b]) => connectDirected(g, nodes[a as number] as Node, nodes[b as number] as Node));
    const edgesToReverse = findCycleEdges(g);
    expect(edgesToReverse.size).toBe(2);
    expect(edgesToReverse.has(edges[3] as (typeof edges)[number])).toBe(true);
    expect(edgesToReverse.has(edges[4] as (typeof edges)[number])).toBe(true);
  });
});
