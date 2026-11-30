// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/tree_routing_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/tree_routing_test.go (d2 411e9ce52):
// `TestTreePathAlignment`. It needs `trees.Preprocess` and `trees.Place` (#1469), so it is here
// and not in coordinator-route-edges.spec.ts.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { addNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import { newNode, setShape } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { addIsolatedTreeEdges, treeEdgeMap } from '../layoutgraph/tree-edges.ts';
import { treesPlace, treesPreprocess } from '../trees/layout.ts';
import { routeSentinelEdge } from './coordinator-sentinel.ts';
import { buildOVGFromGraph } from './ovg-build.ts';

describe('tree routes', () => {
  it('routes a tree edge along a vertical line (TestTreePathAlignment)', () => {
    const g = newGraph();
    const make = (id: number, w: number, h: number, x: number, y: number) => {
      const node = addNode(g, newNode(id, w, h));
      node.topLeft = newPoint(x, y);
      return node;
    };
    const n0 = make(3607948159, 191, 111, 1000, 1000);
    const n1 = make(873436672, 158, 126, 919, 1211);
    const n2 = make(2541194078, 130, 126, 1127, 1211);
    setShape(n2, 'StoredData');
    const n3 = make(4207512678, 158, 126, 919, 1437);
    const n4 = make(974102386, 100, 100, 1142, 1450);
    for (const [a, b] of [
      [n0, n1],
      [n0, n2],
      [n1, n3],
      [n2, n4],
    ] as const) {
      connect(g, a, b).targetArrowhead = TRIANGLE_ARROWHEAD;
    }
    for (const node of g.nodes) addNodeToContainer(g, undefined, node);
    treesPreprocess(g);
    treesPlace(newRunContext('TreePathAlignment'), g, undefined);

    const ovg = buildOVGFromGraph(g, []);
    const isTreeEdge = treeEdgeMap(g);
    addIsolatedTreeEdges(g, isTreeEdge);

    const tree = g.nodeToTree.get(n4);
    expect(tree).toBeDefined();
    const route = routeSentinelEdge(
      tree as NonNullable<typeof tree>,
      ovg.ports,
      ovg.centers,
      new Map()
    );
    expect(ovg.ports.get(n4)).toHaveLength(13);
    for (let i = 1; i < route.ovgNodes.length - 3; i++) {
      expect(route.ovgNodes[i]?.point.x, `bend at ${i}`).toBe(route.ovgNodes[i + 1]?.point.x);
    }
  });
});
