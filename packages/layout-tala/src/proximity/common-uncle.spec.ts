// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/proximity), Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/proximity (d2 411e9ce52): common_uncle_test.go
// (`TestCommonUncleTieAcrossContainers`) and proximity_test.go
// (`TestCommonUncleSiblingsUsesLargestGroup`).
import { describe, expect, it } from 'vitest';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { commonUncleSiblings } from './common-uncle.ts';

describe('commonUncleSiblings', () => {
  it('keeps the discovery order of equal-size groups across containers (TestCommonUncleTieAcrossContainers)', () => {
    const g = newGraph();
    const add = (parent: Node | undefined): Node => {
      const n = newNode(g.nodes.length + 1, 80, 60);
      addNewNodeToContainer(g, parent, n);
      return n;
    };
    // Containers are visited in reverse sibling order. Discover a first, then visit a
    // container whose children encounter b before a.
    const late = add(undefined);
    const early = add(undefined);
    const a = add(undefined);
    const b = add(undefined);
    connect(g, add(early), a);
    const x = add(late);
    const y = add(late);
    const z = add(late);
    connect(g, x, b);
    connect(g, x, a);
    connect(g, x, b); // a second edge to b still counts x only once
    connect(g, y, b);
    connect(g, z, a);
    const got = commonUncleSiblings(g);
    expect(got.size).toBe(3);
    expect(got.get(x)).toEqual([x, z]);
    expect(got.get(y)).toEqual([x, y]);
    expect(got.get(z)).toEqual([x, z]);
  });

  it('uses the largest group (TestCommonUncleSiblingsUsesLargestGroup)', () => {
    const graph = newGraph();
    const container = newNode(1, 100, 100);
    const first = newNode(2, 10, 10);
    const second = newNode(3, 10, 10);
    const third = newNode(4, 10, 10);
    const uncle = newNode(5, 10, 10);
    addNewNodeToContainer(graph, undefined, container);
    for (const node of [first, second, third]) {
      addNewNodeToContainer(graph, container, node);
      connect(graph, node, uncle);
    }
    addNewNodeToContainer(graph, undefined, uncle);
    const common = commonUncleSiblings(graph);
    for (const node of [first, second, third]) {
      expect(common.get(node)?.length).toBe(3);
    }
  });
});
