// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/brandes_kopf_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/brandes_kopf_test.go (d2 411e9ce52):
// the tests of alignment nodes, conflicts, compaction and wrapped containers. The vertical
// alignment and block placement tests are in brandes-kopf.spec.ts.
import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { addNodeUnchecked, connect, newGraph } from '../layoutgraph/graph.ts';
import { newHierarchy } from '../layoutgraph/hierarchy.ts';
import type { Hierarchy } from '../layoutgraph/hierarchy.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { horizontalCompaction, verticalAlignment } from './brandes-kopf-compaction.ts';
import type { AlignmentNode } from './brandes-kopf-nodes.ts';
import { alignmentGraphNode } from './brandes-kopf-nodes.ts';
import { initializeRanks, levelNodes } from './crossing.ts';
import type { ByLevel } from './crossing.ts';
import { assign } from './discovery.ts';
import { candidates } from './eligibility.ts';
import {
  breakLongConnections,
  connectPlacementNodes,
  createPlacementNodes,
  groupPlacementNodesByLevel,
} from './placement-levels.ts';
import { SIBLING_SPACING } from './placement-node.ts';
import { place } from './placement.ts';
import {
  buildHierarchicalGraph,
  mustCreateAlignmentNodes,
  mustMarkConflicts,
} from './testing/brandes-kopf-graphs.ts';
import { flowRuleGraph, setContainerChildrenForTest } from './testing/discovery-graphs.ts';

/** A fresh node, unaligned: its own block, root and sink, at `x` and `shift`. */
function expectFresh(n: AlignmentNode, rank: number, x: number, shift: number): void {
  expect(n.blockSize).toBe(alignmentGraphNode(n).width);
  expect(n.root).toBe(n);
  expect(n.alignedWith).toBe(n);
  expect(n.sink).toBe(n);
  expect(n.pn.rank).toBe(rank);
  expect(n.x).toBe(x);
  expect(n.shift).toBe(shift);
}

/** `count` nodes of size 10 in one hierarchy, at `levels`. */
function levelledNodes(levels: readonly number[]): {
  g: ReturnType<typeof newGraph>;
  nodes: Node[];
  hierarchy: Hierarchy;
} {
  const g = newGraph();
  const hierarchy = newHierarchy();
  const nodes = levels.map((level, i) => {
    const node = addNode(g, newNode(i + 1, 10, 10));
    node.hierarchy = hierarchy;
    hierarchy.levels.set(node, level);
    return node;
  });
  return { g, nodes, hierarchy };
}

/** Every node of `g` in one hierarchy, at `levels` by index. */
function setLevels(g: ReturnType<typeof newGraph>, levels: readonly number[]): void {
  const h = newHierarchy();
  levels.forEach((level, i) => {
    const node = g.nodes[i]!;
    node.hierarchy = h;
    h.levels.set(node, level);
  });
}

function layered(g: ReturnType<typeof newGraph>) {
  const nodes = createPlacementNodes(g, g.nodes, undefined);
  connectPlacementNodes(g, nodes);
  const rows: ByLevel = groupPlacementNodesByLevel(nodes);
  initializeRanks(rows);
  return { nodes, rows };
}

describe('brandes_kopf_test.go', () => {
  it('TestCreateAlignmentNodesTopLeft', () => {
    const byLevel = buildHierarchicalGraph();
    const nodes = mustCreateAlignmentNodes(byLevel, Orientation.Top, Orientation.Left);
    expect(nodes).toHaveLength(7);
    const order = [
      [0, 0],
      [0, 1],
      [0, 2],
      [1, 0],
      [1, 1],
      [2, 0],
      [2, 1],
    ] as const;
    order.forEach(([level, i], k) => expect(nodes[k]!.pn).toBe(levelNodes(byLevel, level)[i]));
    const [a, b, c, d] = nodes as [AlignmentNode, AlignmentNode, AlignmentNode, AlignmentNode];
    expect(a.prevSibling).toBeUndefined();
    expectFresh(a, 0, -Infinity, Infinity);
    expect(a.medianNeighbors).toHaveLength(0);
    expect(c.prevSibling).toBe(b);
    expectFresh(c, 2, -Infinity, Infinity);
    expect(c.medianNeighbors).toHaveLength(0);
    expect(d.prevSibling).toBeUndefined();
    expectFresh(d, 0, -Infinity, Infinity);
    expect(d.medianNeighbors).toHaveLength(2);
    expect(d.medianNeighbors[0]).toBe(a);
    expect(d.medianNeighbors[1]).toBe(b);
  });

  it('TestCreateAlignmentNodesBottomRight', () => {
    const byLevel = buildHierarchicalGraph();
    const nodes = mustCreateAlignmentNodes(byLevel, Orientation.Bottom, Orientation.Right);
    expect(nodes).toHaveLength(7);
    const order = [
      [0, 0, 6],
      [0, 1, 5],
      [0, 2, 4],
      [1, 0, 3],
      [1, 1, 2],
      [2, 0, 1],
      [2, 1, 0],
    ] as const;
    for (const [level, i, k] of order) expect(nodes[k]!.pn).toBe(levelNodes(byLevel, level)[i]);
    const [g, f, e, d] = nodes as [AlignmentNode, AlignmentNode, AlignmentNode, AlignmentNode];
    expect(g.prevSibling).toBeUndefined();
    expectFresh(g, 1, Infinity, -Infinity);
    expect(g.medianNeighbors).toHaveLength(0);
    expect(f.prevSibling).toBe(g);
    expectFresh(f, 0, Infinity, -Infinity);
    expect(f.medianNeighbors).toHaveLength(0);
    expect(e.prevSibling).toBeUndefined();
    expectFresh(e, 1, Infinity, -Infinity);
    expect(e.medianNeighbors).toHaveLength(0);
    expect(d.medianNeighbors).toHaveLength(2);
    expect(d.medianNeighbors[0]).toBe(g);
    expect(d.medianNeighbors[1]).toBe(f);
  });

  it('TestMarkType0Conflicts', () => {
    // Two crossing graph edges: nothing to mark, as they cannot be aligned.
    const { g, nodes } = levelledNodes([0, 0, 1, 1]);
    const [a, b, c, d] = nodes as [Node, Node, Node, Node];
    connect(g, a, d);
    connect(g, b, c);
    const { nodes: pns, rows } = layered(g);
    breakLongConnections(pns, rows);
    a.topLeft = newPoint(0, 0);
    b.topLeft = newPoint(50, 0);
    c.topLeft = newPoint(0, 50);
    d.topLeft = newPoint(50, 50);
    expect(mustMarkConflicts(rows).size).toBe(0);
  });

  it('TestMarkType1Conflicts', () => {
    // A graph edge crossing the edge between two dummies of a long edge.
    const { g, nodes } = levelledNodes([0, 1, 1, 2, 2, 3]);
    const [a, b, c, d, e, f] = nodes as [Node, Node, Node, Node, Node, Node];
    for (const [from, to] of [
      [a, b],
      [a, c],
      [a, f],
      [b, d],
      [c, e],
      [d, f],
      [e, f],
    ] as const) {
      connect(g, from, to);
    }
    const { nodes: pns, rows } = layered(g);
    const dummies = breakLongConnections(pns, rows);
    expect(dummies).toHaveLength(2);
    const [d0, d1] = dummies as [(typeof pns)[0], (typeof pns)[0]];
    const [pnA, pnB, pnC, pnD, pnE, pnF] = pns as [
      (typeof pns)[0],
      (typeof pns)[0],
      (typeof pns)[0],
      (typeof pns)[0],
      (typeof pns)[0],
      (typeof pns)[0],
    ];
    const byLevel: ByLevel = new Map([
      [0, [pnA]],
      [1, [pnB, d0, pnC]],
      [2, [pnE, d1, pnD]],
      [3, [pnF]],
    ]);
    [pnB.rank, d0.rank, pnC.rank, pnE.rank, d1.rank, pnD.rank] = [0, 1, 2, 0, 1, 2];
    const conflicts = mustMarkConflicts(byLevel);
    // b–d and c–e cross the edge between the dummies
    expect(conflicts.size).toBe(4);
    expect([pnB.graphNode, pnC.graphNode, pnD.graphNode, pnE.graphNode]).toEqual([b, c, d, e]);
    expect(conflicts.get(pnB)?.has(pnD)).toBe(true);
    expect(conflicts.get(pnD)?.has(pnB)).toBe(true);
    expect(conflicts.get(pnC)?.has(pnE)).toBe(true);
    expect(conflicts.get(pnE)?.has(pnC)).toBe(true);
  });

  it('TestConflictRequiresAnInnerSegment', () => {
    // U | A B | C dummy D | E, the dummy on edge B -> E.
    const g = flowRuleGraph(6, [
      [0, 1],
      [0, 2],
      [1, 3],
      [2, 4],
      [2, 5],
      [3, 5],
      [4, 5],
    ]);
    setLevels(g, [0, 1, 1, 2, 2, 3]);
    const { nodes, rows } = layered(g);
    const dummies = breakLongConnections(nodes, rows);
    expect(dummies).toHaveLength(1);
    rows.set(2, [nodes[3]!, dummies[0]!, nodes[4]!]);
    initializeRanks(rows);
    expect(mustMarkConflicts(rows).size).toBe(0);
  });

  it('TestCompactionSeparatesClassesAcrossMultipleShifts', () => {
    // The first node of each row anchors a class; X aligns with X' and Y with Y'. Row 1 shifts
    // the B class relative to A; row 2 must then shift C relative to B's final position.
    const g = flowRuleGraph(7, [
      [1, 4],
      [3, 6],
    ]);
    setLevels(g, [0, 0, 1, 1, 1, 2, 2]);
    const { rows } = layered(g);
    const alignment = mustCreateAlignmentNodes(rows, Orientation.Top, Orientation.Left);
    verticalAlignment(alignment, new Map(), Orientation.Left);
    horizontalCompaction(alignment, Orientation.Left);
    expect(alignment[1]!.x).toBe(alignment[4]!.x);
    expect(alignment[3]!.x).toBe(alignment[6]!.x);
    for (const n of alignment) {
      const prev = n.prevSibling;
      if (prev === undefined) continue;
      expect(n.x - (prev.x + alignmentGraphNode(prev).width)).toBeGreaterThanOrEqual(
        SIBLING_SPACING
      );
    }
  });

  it('TestWrappedContainersKeepSiblingSeparation', () => {
    const g = flowRuleGraph(4, [
      [0, 1],
      [0, 2],
      [1, 3],
      [2, 3],
      [0, 3],
    ]);
    let left = g.nodes[1]!;
    let right = g.nodes[2]!;
    setContainerChildrenForTest(g, undefined, [...g.nodes]);
    const width = 450;
    left.desiredWidth = width;
    right.desiredWidth = width;
    let leftChild = newNode(20, 50, 40);
    let rightChild = newNode(21, 50, 40);
    addNodeUnchecked(g, leftChild);
    addNodeUnchecked(g, rightChild);
    setContainerChildrenForTest(g, left, [leftChild]);
    setContainerChildrenForTest(g, right, [rightChild]);
    g.isRootHierarchy = true;
    const ctx = newRunContext('test');
    assign(ctx, g, undefined, candidates(g));
    place(ctx, g, undefined, undefined);
    const x = (n: Node): number => n.topLeft!.x;
    if (x(left) > x(right)) {
      [left, right] = [right, left];
      [leftChild, rightChild] = [rightChild, leftChild];
    }
    expect(left.width).toBe(width);
    expect(right.width).toBe(width);
    expect(x(right) - x(left) - left.width).toBeGreaterThanOrEqual(SIBLING_SPACING);
    for (const [parent, child] of [
      [left, leftChild],
      [right, rightChild],
    ] as const) {
      expect(x(child)).toBeGreaterThanOrEqual(x(parent));
      expect(x(child) + child.width).toBeLessThanOrEqual(x(parent) + parent.width);
    }
  });
});
