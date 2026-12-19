// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/fixed_hierarchy_correctness_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/fixed_hierarchy_correctness_test.go
// (d2 411e9ce52).

import { describe, expect, it } from 'vitest';
import { copyPoint, newPoint } from '../geo/point.ts';
import { GoRand } from '../go-rand/index.ts';
import { TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { entityId } from '../layoutgraph/id.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { assign } from './discovery.ts';
import { candidates } from './eligibility.ts';
import { place } from './placement.ts';
import { newHierarchyWithLevels } from './testing/discovery-graphs.ts';

const ctx = () => newRunContext('test');

/** Go's `connectFixedHierarchyTestEdge`. */
function connectFixed(g: Graph, from: Node, to: Node): void {
  connect(g, from, to).targetArrowhead = TRIANGLE_ARROWHEAD;
}

function pinnedNode(id: number, width: number, height: number, x: number, y: number): Node {
  const node = newNode(id, width, height);
  node.topLeft = newPoint(x, y);
  node.fixedTopLeft = copyPoint(node.topLeft);
  return node;
}

describe('hierarchies and pinned nodes (fixed_hierarchy_correctness_test.go)', () => {
  it('TestAssignNodeHierarchyKeepsUnrelatedForcedComponent', () => {
    const g = newGraph();
    g.isRootHierarchy = true;
    const chain = [1, 2, 3].map((id) => newNode(id, 40, 30));
    for (const node of chain) addNewNodeToContainer(g, undefined, node);
    connectFixed(g, chain[0] as Node, chain[1] as Node);
    connectFixed(g, chain[1] as Node, chain[2] as Node);
    const fixed = pinnedNode(10, 40, 30, 700, 350);
    addNewNodeToContainer(g, undefined, fixed);
    assign(ctx(), g, undefined, candidates(g));
    for (const node of chain) expect(node.hierarchy).toBeDefined();
    expect(fixed.hierarchy).toBeUndefined();
    const before = copyPoint(fixed.topLeft as NonNullable<Node['topLeft']>);
    place(ctx(), g, undefined, new GoRand(1));
    expect(fixed.topLeft).toEqual(before);
  });

  it('TestAssignNodeHierarchyKeepsUnrelatedAutomaticComponent', () => {
    const g = newGraph();
    const nodes: Node[] = [];
    for (let index = 0; index < 8; index++) {
      const node = newNode(entityId(index + 1), 40, 30);
      nodes.push(node);
      addNewNodeToContainer(g, undefined, node);
    }
    for (const [a, b] of [
      [0, 2],
      [1, 3],
      [2, 4],
      [3, 5],
      [2, 5],
      [4, 6],
      [5, 7],
    ] as const) {
      connectFixed(g, nodes[a] as Node, nodes[b] as Node);
    }
    const fixed = pinnedNode(20, 40, 30, 700, 350);
    addNewNodeToContainer(g, undefined, fixed);
    assign(ctx(), g, undefined, candidates(g));
    const hierarchy = (nodes[0] as Node).hierarchy;
    expect(hierarchy).toBeDefined();
    for (const node of nodes) expect(node.hierarchy).toBe(hierarchy);
    expect(fixed.hierarchy).toBeUndefined();
  });

  it('TestPlaceHierarchiesDoesNotMoveFixedDescendant', () => {
    const g = newGraph();
    const container = newNode(1, 200, 160);
    container.topLeft = newPoint(100, 100);
    const peer = newNode(2, 50, 40);
    peer.topLeft = newPoint(500, 100);
    const fixedChild = pinnedNode(3, 50, 40, 130, 130);
    addNewNodeToContainer(g, undefined, container);
    addNewNodeToContainer(g, undefined, peer);
    addNewNodeToContainer(g, container, fixedChild);
    connectFixed(g, container, peer);
    const hierarchy = newHierarchyWithLevels(
      new Map([
        [container, 0],
        [fixedChild, 0],
        [peer, 1],
      ])
    );
    container.hierarchy = hierarchy;
    fixedChild.hierarchy = hierarchy;
    peer.hierarchy = hierarchy;
    const before = copyPoint(fixedChild.topLeft as NonNullable<Node['topLeft']>);
    place(ctx(), g, undefined, new GoRand(1));
    expect(fixedChild.topLeft).toEqual(before);
  });

  it('TestAssignNodeHierarchyRejectsContainerWithFixedDescendant', () => {
    const g = newGraph();
    g.isRootHierarchy = true;
    const container = newNode(1, 200, 160);
    const peer = newNode(2, 50, 40);
    const fixedChild = pinnedNode(3, 50, 40, 130, 130);
    addNewNodeToContainer(g, undefined, container);
    addNewNodeToContainer(g, undefined, peer);
    addNewNodeToContainer(g, container, fixedChild);
    connectFixed(g, container, peer);
    assign(ctx(), g, undefined, candidates(g));
    for (const node of [container, peer, fixedChild]) expect(node.hierarchy).toBeUndefined();
  });
});
