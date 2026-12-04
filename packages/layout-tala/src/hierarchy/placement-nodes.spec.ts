// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/placement_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/placement_test.go (d2 411e9ce52): the
// tests of connecting, grouping and ranking placement nodes, of sources and sinks, and of
// removing table columns. The placement tests are in placement.spec.ts.
import { describe, expect, it } from 'vitest';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { addNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newHierarchy } from '../layoutgraph/hierarchy.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { computeLevelRanks, initializeRanks, levelNodes } from './crossing.ts';
import { assign } from './discovery.ts';
import { candidates } from './eligibility.ts';
import { isSink, isSource } from './placement-geometry.ts';
import {
  breakLongConnections,
  connectPlacementNodes,
  createPlacementNodes,
  groupPlacementNodesByLevel,
  removeTableColumnNodes,
} from './placement-levels.ts';
import type { PlacementNode } from './placement-node.ts';
import {
  addTable,
  declareRootContainment,
  fiveNodeGraph,
  setArrows,
} from './testing/placement-graphs.ts';

/** Every node of `nodes` in one hierarchy, at the given levels. */
function setLevels(levels: readonly (readonly [Node, number])[]): void {
  const hierarchy = newHierarchy();
  for (const [node, level] of levels) {
    hierarchy.levels.set(node, level);
    node.hierarchy = hierarchy;
  }
}

function addNodes(g: Graph, count: number, size: number): Node[] {
  const nodes: Node[] = [];
  for (let i = 0; i < count; i++) nodes.push(addNode(g, newNode(i + 1, size, size)));
  return nodes;
}

/** Each edge kind in turn on `e`: only a forward edge makes `want` hold. */
function checkDirections(e: ReturnType<typeof connect>, want: () => boolean): void {
  // undirected, bidirectional, backward, forward
  setArrows(e, false, false);
  expect(want()).toBe(false);
  setArrows(e, true, true);
  expect(want()).toBe(false);
  setArrows(e, true, false);
  expect(want()).toBe(false);
  setArrows(e, false, true);
  expect(want()).toBe(true);
}

describe('placement_test.go', () => {
  it('TestConnectPlacementNodes', () => {
    const g = newGraph();
    const [a, b] = addNodes(g, 2, 50) as [Node, Node];
    connect(g, b, a);
    setLevels([
      [a, 0],
      [b, 1],
    ]);
    const pns = createPlacementNodes(g, g.nodes, undefined);
    connectPlacementNodes(g, pns);
    const [pnA, pnB] = pns as [PlacementNode, PlacementNode];
    expect(pnA.belows.has(pnB)).toBe(true);
    expect(pnB.aboves.has(pnA)).toBe(true);
    expect([pnA.aboves.size, pnA.belows.size, pnB.belows.size, pnB.aboves.size]).toEqual([
      0, 1, 0, 1,
    ]);
  });

  it('TestConnectPlacementNodesContainers', () => {
    const g = newGraph();
    const [a, b, c] = addNodes(g, 3, 50) as [Node, Node, Node];
    addNodeToContainer(g, undefined, a);
    addNodeToContainer(g, undefined, c);
    addNodeToContainer(g, c, b);
    connect(g, b, a);
    setLevels([
      [a, 0],
      [b, 1],
      [c, 1],
    ]);
    const pns = createPlacementNodes(g, g.containers.get(undefined)!, undefined);
    connectPlacementNodes(g, pns);
    const [pnA, pnC] = pns as [PlacementNode, PlacementNode];
    const pnB = pnC.children[0]!;
    expect(pnA.belows.has(pnB)).toBe(true);
    expect(pnB.aboves.has(pnA)).toBe(true);
    expect([pnA.aboves.size, pnA.belows.size, pnB.belows.size, pnB.aboves.size]).toEqual([
      0, 1, 0, 1,
    ]);
    expect([pnC.aboves.size, pnC.belows.size]).toEqual([0, 0]);
  });

  it('TestConnectTableColumns', () => {
    const g = newGraph();
    const a = addTable(g, 1, 50, 3);
    const b = addTable(g, 2, 50, 2);
    const e = connect(g, b, a);
    e.fromTableColumnIndex = 0;
    e.toTableColumnIndex = 0;
    setLevels([
      [a, 0],
      [b, 1],
    ]);
    const pns = createPlacementNodes(g, g.nodes, undefined);
    connectPlacementNodes(g, pns);
    const [tableA, tableB] = pns as [PlacementNode, PlacementNode];
    expect(tableA.belows.has(tableB)).toBe(true);
    expect(tableB.aboves.has(tableA)).toBe(true);
    expect([
      tableA.aboves.size,
      tableA.belows.size,
      tableB.belows.size,
      tableB.aboves.size,
    ]).toEqual([0, 1, 0, 1]);
    const a0 = tableA.children[0]!;
    const b0 = tableB.children[0]!;
    expect(a0.belows.has(b0)).toBe(true);
    expect(b0.aboves.has(a0)).toBe(true);
    expect([a0.aboves.size, a0.belows.size, b0.belows.size, b0.aboves.size]).toEqual([0, 1, 0, 1]);
    for (const n of [tableA.children[1]!, tableA.children[2]!, tableB.children[1]!]) {
      expect([n.aboves.size, n.belows.size]).toEqual([0, 0]);
    }
  });

  it('TestGroupPlacementNodesByLevel', () => {
    const { g, nodes } = fiveNodeGraph(true);
    const [n1, n2, n3, n4, n5] = nodes as [Node, Node, Node, Node, Node];
    declareRootContainment(g);
    assign(newRunContext('test'), g, undefined, candidates(g));
    const byLevel = groupPlacementNodesByLevel(createPlacementNodes(g, g.nodes, undefined));
    expect(levelNodes(byLevel, 0)).toHaveLength(1);
    expect(levelNodes(byLevel, 1)).toHaveLength(2);
    expect(levelNodes(byLevel, 2)).toHaveLength(2);
    expect(levelNodes(byLevel, 0)[0]!.graphNode).toBe(n1);
    for (const pn of levelNodes(byLevel, 1)) expect([n2, n4, undefined]).toContain(pn.graphNode);
    for (const pn of levelNodes(byLevel, 2)) expect([n3, n5]).toContain(pn.graphNode);
  });

  it('TestIsSource', () => {
    const g = newGraph();
    const [n1, n2] = addNodes(g, 2, 1) as [Node, Node];
    checkDirections(connect(g, n1, n2), () => isSource(n1));
    // a second edge: the node is a source only if all its edges are forward edges
    const n3 = addNode(g, newNode(3, 1, 1));
    checkDirections(connect(g, n1, n3), () => isSource(n1));
  });

  it('TestIsSink', () => {
    const g = newGraph();
    const [n1, n2] = addNodes(g, 2, 1) as [Node, Node];
    checkDirections(connect(g, n1, n2), () => isSink(n2));
    // a second edge: the node is a sink only if all its edges are forward edges
    const n3 = addNode(g, newNode(3, 1, 1));
    checkDirections(connect(g, n3, n2), () => isSink(n2));
  });

  it('TestComputeLevelRanks', () => {
    const g = newGraph();
    const [a, b, c, d, e, f] = addNodes(g, 6, 50) as [Node, Node, Node, Node, Node, Node];
    g.containers = new Map<Node | undefined, Node[]>([
      [undefined, [a, d, e]],
      [a, [b]],
      [b, [c]],
      [e, [f]],
    ]);
    setLevels(g.nodes.map((n) => [n, 0] as const));
    const pns = createPlacementNodes(g, g.containers.get(undefined)!, undefined);
    const byLevel = groupPlacementNodesByLevel(pns);
    const pnA = pns[0]!;
    const pnB = pnA.children[0]!;
    const pnC = pnB.children[0]!;
    const pnD = pns[1]!;
    const pnE = pns[2]!;
    const pnF = pnE.children[0]!;
    computeLevelRanks(levelNodes(byLevel, 0));
    expect([pnA, pnB, pnC, pnD, pnE, pnF].map((pn) => pn.rank)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('TestRemoveDummyNodes', () => {
    const g = newGraph();
    const n1 = addTable(g, 1, 100, 3);
    const n2 = addTable(g, 2, 100, 2);
    const e = connect(g, n1, n2);
    e.fromTableColumnIndex = 2; // 3rd column
    e.toTableColumnIndex = 1; // 2nd column
    setLevels([
      [n1, 0],
      [n2, 1],
    ]);
    const placementNodes = createPlacementNodes(g, g.nodes, undefined);
    connectPlacementNodes(g, placementNodes);
    removeTableColumnNodes(placementNodes);
    const [table1, table2] = placementNodes as [PlacementNode, PlacementNode];
    expect(table1.belows.size).toBe(1);
    expect(table1.children).toHaveLength(0);
    expect(table1.belows.has(table2)).toBe(true);
    expect(table2.aboves.size).toBe(1);
    expect(table2.children).toHaveLength(0);
    expect(table2.aboves.has(table1)).toBe(true);
  });

  it('TestRemoveDummyChainNodesForTables', () => {
    const g = newGraph();
    const a = addTable(g, 1, 50, 3);
    const b = addTable(g, 2, 50, 5);
    const e = connect(g, a, b);
    e.fromTableColumnIndex = 0; // 1st column
    e.toTableColumnIndex = 4; // 5th column
    setLevels([
      [a, 0],
      [b, 3],
    ]);
    let pns = createPlacementNodes(g, g.nodes, undefined);
    connectPlacementNodes(g, pns);
    const byLevel = groupPlacementNodesByLevel(pns);
    initializeRanks(byLevel);
    const dummies = breakLongConnections(pns, byLevel);
    pns = removeTableColumnNodes([...pns, ...dummies]);
    // Only the dummies between table columns go; those joining the tables stay.
    expect(pns).toHaveLength(4);
    expect(pns).toContain(dummies[0]);
    expect(pns).toContain(dummies[1]);
    expect(pns).not.toContain(dummies[2]);
    expect(pns).not.toContain(dummies[3]);
    expect(pns[0]!.belows.size).toBe(1);
    expect(pns[0]!.belows.has(dummies[0]!)).toBe(true);
    expect(pns[1]!.aboves.size).toBe(1);
    expect(pns[1]!.aboves.has(dummies[1]!)).toBe(true);
  });
});
