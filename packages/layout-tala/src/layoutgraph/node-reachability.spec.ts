// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/node_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/node_test.go (d2 411e9ce52):
// TestReachableNodes, TestReachableNodesWithContainers, TestReachableNodesNears and
// TestReachableNodesNearsDeterminism, through Go's test helper `allReachableNodes` with an
// unbounded guard. Go's `AddNode` is `addNodeUnchecked`: the nodes have no position.
import { describe, expect, it } from 'vitest';
import { addNodeUnchecked, connect, newGraph } from './graph.ts';
import type { Graph } from './graph.ts';
import { addNear, newNode } from './node.ts';
import type { Node } from './node.ts';
import { allReachableNodesContext } from './node-reachability.ts';
import type { ReachOptions } from './node-reachability.ts';
import { UNBOUNDED_WORK } from './work.ts';

/** Go's `allReachableNodes(includeContainers, includeNears, traverseTrees, nil)`. */
function allReachable(node: Node, includeContainers: boolean, includeNears: boolean): Node[] {
  const options: ReachOptions = { includeContainers, includeNears, traverseTrees: false };
  return allReachableNodesContext(node, options, undefined, UNBOUNDED_WORK);
}

function addNode(g: Graph, id: number, width: number, height: number): Node {
  const node = newNode(id, width, height);
  addNodeUnchecked(g, node);
  return node;
}

describe('allReachableNodesContext', () => {
  it('follows edges (TestReachableNodes)', () => {
    const g = newGraph();
    const n1 = addNode(g, 1, 5, 5);
    const n2 = addNode(g, 2, 2, 5);
    connect(g, n1, n2);
    expect(allReachable(n1, false, true)).toHaveLength(2);

    const n3 = addNode(g, 3, 5, 5);
    expect(allReachable(n3, false, true)).toHaveLength(1);

    const n4 = addNode(g, 4, 5, 5);
    const n5 = addNode(g, 5, 5, 5);
    const n6 = addNode(g, 6, 5, 5);
    connect(g, n4, n5);
    connect(g, n5, n6);
    connect(g, n4, n6);
    expect(allReachable(n4, false, true)).toHaveLength(3);
  });

  it('does not cross containers when they are left out (TestReachableNodesWithContainers)', () => {
    const g = newGraph();
    const a = addNode(g, 1, 5, 5);
    const b = addNode(g, 2, 5, 5);
    const c = addNode(g, 3, 5, 5);
    const d = addNode(g, 4, 5, 5);
    connect(g, a, b);
    connect(g, c, d);
    g.containers.set(b, [c]);
    const e = addNode(g, 5, 5, 5);
    const f = addNode(g, 6, 2, 5);
    connect(g, e, f);
    g.containers.set(undefined, [a, b, d, e, f]);

    for (const n of [a, b, c, d]) expect(allReachable(n, false, true)).toHaveLength(2);
  });

  it('follows nears when asked (TestReachableNodesNears)', () => {
    const g = newGraph();
    const n1 = addNode(g, 1, 10, 10);
    const n2 = addNode(g, 2, 10, 10);
    addNear(n1, n2);

    expect(allReachable(n1, true, true)).toEqual([n1, n2]);
    expect(allReachable(n1, true, false)).toEqual([n1]);
  });

  it('visits nears in id order (TestReachableNodesNearsDeterminism)', () => {
    const g = newGraph();
    const n1 = addNode(g, 1, 10, 10);
    const n2 = addNode(g, 2, 10, 10);
    const n3 = addNode(g, 3, 10, 10);
    const n4 = addNode(g, 4, 10, 10);
    addNear(n1, n2);
    addNear(n1, n3);
    addNear(n1, n4);

    for (let j = 0; j < 10; j++) {
      expect(allReachable(n1, true, true).map((n) => n.id)).toEqual([1, 2, 3, 4]);
    }
  });

  it('visits nears in id order whatever order they were added in', () => {
    const g = newGraph();
    const n1 = addNode(g, 1, 10, 10);
    const n2 = addNode(g, 2, 10, 10);
    const n3 = addNode(g, 3, 10, 10);
    const n4 = addNode(g, 4, 10, 10);
    addNear(n1, n4);
    addNear(n1, n2);
    addNear(n1, n3);
    expect(allReachable(n1, true, true)).toEqual([n1, n2, n3, n4]);
  });
});
