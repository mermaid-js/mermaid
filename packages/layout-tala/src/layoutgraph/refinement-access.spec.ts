// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/node_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/node_test.go (d2 411e9ce52):
// TestHasLeakyEdge. Go's `Disconnect` is written out. The other cases are the port's own: Go
// tests these helpers only through the placement refinement stages, which the stage snapshots
// check; tree-edges.ts's helpers are checked here too.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { COLUMN } from './cluster.ts';
import type { Cluster } from './cluster.ts';
import { addNewNodeToContainer, connect, newGraph } from './graph.ts';
import type { Graph } from './graph.ts';
import { newNode, removeEdgeFromNode } from './node.ts';
import type { Node } from './node.ts';
import {
  abductedNodeByEdge,
  clusterRdfsOrder,
  hasLeakyEdge,
  isAxisAligned,
  numSegments,
  orthogonalDistanceTo,
  spillsOutOf,
} from './refinement-access.ts';
import { newTree } from './tree.ts';
import { addIsolatedTreeEdges, treeEdgeMap } from './tree-edges.ts';

function placed(id: number, x: number, y: number, w: number, h: number): Node {
  const node = newNode(id, w, h);
  node.topLeft = newPoint(x, y);
  return node;
}

describe('hasLeakyEdge (TestHasLeakyEdge)', () => {
  it('finds a descendant edge that leaves the container', () => {
    const graph = newGraph();
    const n1 = newNode(1, 1000, 1000);
    const n2 = newNode(2, 100, 100);
    const n3 = newNode(3, 10, 10);
    const n4 = newNode(4, 1, 1);
    addNewNodeToContainer(graph, undefined, n1);
    addNewNodeToContainer(graph, n1, n2);
    addNewNodeToContainer(graph, n2, n3);
    addNewNodeToContainer(graph, n3, n4);
    const first = connect(graph, n1, n4);

    expect(hasLeakyEdge(n1)).toBe(false);
    expect(hasLeakyEdge(n4)).toBe(false);
    expect(hasLeakyEdge(n3)).toBe(true);
    expect(hasLeakyEdge(n2)).toBe(true);

    const n5 = newNode(5, 10, 10);
    const n6 = newNode(6, 1, 1);
    addNewNodeToContainer(graph, n2, n5);
    addNewNodeToContainer(graph, n5, n6);
    graph.edges = graph.edges.filter((e) => e !== first);
    removeEdgeFromNode(n1, first);
    removeEdgeFromNode(n4, first);
    connect(graph, n4, n6);

    expect(hasLeakyEdge(n3)).toBe(true);
    expect(hasLeakyEdge(n5)).toBe(true);
    expect(hasLeakyEdge(n2)).toBe(false);
  });
});

describe('the edge and node geometry of the refinement', () => {
  it('counts route segments', () => {
    const g = newGraph();
    const e = connect(g, newNode(1, 1, 1), newNode(2, 1, 1));
    e.points = [newPoint(0, 0), newPoint(5, 0), newPoint(5, 5)];
    expect(numSegments(e)).toBe(2);
  });

  it('sees ends aligned on either axis within the tolerance', () => {
    const g = newGraph();
    const a = placed(1, 0, 0, 10, 10);
    const b = placed(2, 100, 0.5, 10, 10);
    const c = placed(3, 50, 50, 10, 10);
    expect(isAxisAligned(connect(g, a, b))).toBe(true);
    expect(isAxisAligned(connect(g, a, c))).toBe(false);
    const d = placed(4, 0.5, 200, 10, 10);
    expect(isAxisAligned(connect(g, a, d))).toBe(true);
  });

  it('counts stacked tables without facing ports as aligned on a shared side', () => {
    const g = newGraph();
    const a = placed(1, 0, 0, 100, 40);
    const b = placed(2, 0, 200, 60, 40);
    const e = connect(g, a, b);
    e.fromTableColumnIndex = 0;
    expect(isAxisAligned(e)).toBe(true);
    (b.topLeft as { x: number }).x = 40;
    expect(isAxisAligned(e)).toBe(true);
    (b.topLeft as { x: number }).x = 20;
    expect(isAxisAligned(e)).toBe(false);
  });

  it('measures the gaps between diagonal boxes', () => {
    const a = placed(1, 0, 0, 10, 10);
    const b = placed(2, 30, 50, 10, 10);
    expect(orthogonalDistanceTo(a, b)).toEqual({ x: 20, y: 40 });
    expect(orthogonalDistanceTo(b, a)).toEqual({ x: 20, y: 40 });
    const c = placed(3, 5, 5, 10, 10);
    expect(orthogonalDistanceTo(a, c)).toEqual({ x: 0, y: 0 });
  });

  it('sees a node with corners on both sides of a container', () => {
    const container = placed(1, 0, 0, 100, 100);
    expect(spillsOutOf(placed(2, 10, 10, 10, 10), container)).toBe(false);
    expect(spillsOutOf(placed(3, 95, 10, 10, 10), container)).toBe(true);
    expect(spillsOutOf(placed(4, 200, 10, 10, 10), container)).toBe(false);
  });
});

function cluster(graph: Graph, vessel: Node, container: Node | undefined): Cluster {
  vessel.isClusterVessel = true;
  addNewNodeToContainer(graph, container, vessel);
  const c: Cluster = {
    nodes: [],
    vessel,
    graph,
    container,
    arrangement: COLUMN,
    desiredArrangement: COLUMN,
    padding: 0,
    edgeAbductions: [],
    fixedSize: false,
  };
  graph.clusters.set(vessel, c);
  return c;
}

describe('clusterRdfsOrder', () => {
  it('lists the vessels of the innermost containers first, the top level last', () => {
    const graph = newGraph();
    const outer = newNode(1, 100, 100);
    const inner = newNode(2, 50, 50);
    addNewNodeToContainer(graph, undefined, outer);
    addNewNodeToContainer(graph, outer, inner);
    const top = newNode(10, 1, 1);
    const inOuter = newNode(11, 1, 1);
    const inInner = newNode(12, 1, 1);
    cluster(graph, top, undefined);
    cluster(graph, inOuter, outer);
    cluster(graph, inInner, inner);
    expect(clusterRdfsOrder(graph)).toEqual([inInner, inOuter, top]);
  });
});

describe('abductedNodeByEdge', () => {
  it('names the step an edge was moved from to the vessel', () => {
    const graph = newGraph();
    const vessel = newNode(1, 10, 10);
    const step = newNode(2, 10, 10);
    const other = newNode(3, 10, 10);
    const edge = connect(graph, vessel, other);
    const sequence = {
      vessel,
      nodes: [step],
      graph,
      container: undefined,
      edgeAbductions: [
        {
          edge,
          originallyFrom: step,
          originallyTo: undefined,
          currentFrom: vessel,
          currentTo: other,
        },
      ],
    };
    expect(abductedNodeByEdge(sequence, edge)).toBe(step);
    expect(abductedNodeByEdge(sequence, connect(graph, other, vessel))).toBeUndefined();
  });
});

describe('treeEdgeMap and addIsolatedTreeEdges', () => {
  it('holds the inner tree edges, and the sentinel edges of an isolated sentinel', () => {
    const graph = newGraph();
    const sentinel = newNode(1, 10, 10);
    const rootNode = newNode(2, 10, 10);
    const childNode = newNode(3, 10, 10);
    for (const n of [sentinel, rootNode, childNode]) addNewNodeToContainer(graph, undefined, n);
    const rootEdge = connect(graph, sentinel, rootNode);
    const childEdge = connect(graph, rootNode, childNode);
    const root = newTree(rootNode);
    root.sentinelEdge = rootEdge;
    const child = newTree(childNode);
    child.parent = root;
    child.sentinelEdge = childEdge;
    root.children.push(child);
    graph.trees.set(sentinel, [root]);

    const edges = treeEdgeMap(graph);
    expect([...edges]).toEqual([childEdge]);
    addIsolatedTreeEdges(graph, edges);
    expect([...edges]).toEqual([childEdge, rootEdge]);

    // A sentinel with an edge of its own is not isolated.
    const other = connect(graph, sentinel, newNode(4, 10, 10));
    const again = treeEdgeMap(graph);
    addIsolatedTreeEdges(graph, again);
    expect([...again]).toEqual([childEdge]);
    expect(other.from).toBe(sentinel);
  });
});
