// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/grouping/clusters_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/grouping/clusters_test.go (d2 411e9ce52):
// TestJointDistancedClustersWithNears and TestDistanceClustersChargesNearTreeDepth, with their
// helpers `distanceClustersTreeNearGraph` and `distanceClustersTreeNearWork`. Both build their
// graphs by hand and call `Nodes.DistanceClusters` and `DistanceClustersWithWorkGuard`.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { MAX_TRANSACTION_WORK_UNITS, WorkGuard, WorkLimitError } from '../limits/work.ts';
import { newEdge } from './edge.ts';
import { connect, newGraph } from './graph.ts';
import type { Graph } from './graph.ts';
import { addNode } from './graph-validation.ts';
import { addNear, newNode } from './node.ts';
import type { Node } from './node.ts';
import { nodesDistanceClustersWithWorkGuard } from './nodes-clusters.ts';
import { newTree } from './tree.ts';

/** Adds a node of the given id and size at the given top-left. */
function placedNode(g: Graph, id: number, width: number, height: number, x: number, y: number) {
  const node = newNode(id, width, height);
  node.topLeft = newPoint(x, y);
  return addNode(g, node);
}

/** The graph of TestJointDistancedClustersWithNears. */
function jointNearsGraph(): Graph {
  const g = newGraph();
  g.cellSize = 58;
  const n3 = placedNode(g, 3, 50, 57, 58, 116);
  const n9 = placedNode(g, 9, 56, 45, -58, 116);
  const n11 = placedNode(g, 11, 52, 55, 174, 174);
  const n4 = placedNode(g, 4, 58, 49, 290, 116);
  const n5 = placedNode(g, 5, 54, 50, 174, 348);
  const n6 = placedNode(g, 6, 53, 44, 174, 58);
  const n8 = placedNode(g, 8, 44, 54, 290, -58);
  const n7 = placedNode(g, 7, 57, 49, 522, 174);
  const n10 = placedNode(g, 10, 47, 56, 522, 0);
  connect(g, n5, n11);
  connect(g, n9, n3);
  connect(g, n3, n11);
  connect(g, n11, n6);
  connect(g, n3, n4);
  connect(g, n4, n8);
  connect(g, n10, n7);
  addNear(n5, n7);
  addNear(n7, n5);
  return g;
}

/** Go's `distanceClustersTreeNearGraph`: a Near whose tree is `depth` parent hops deep. */
function distanceClustersTreeNearGraph(depth: number): Graph {
  const graph = newGraph();
  graph.cellSize = 10;
  const source = placedNode(graph, 1, 10, 10, 0, 0);
  const treeNode = placedNode(graph, 2, 10, 10, 980, 0);
  const sentinel = placedNode(graph, 3, 10, 10, 1000, 0);

  const root = newTree(treeNode);
  root.sentinelEdge = newEdge(treeNode, sentinel);
  let leaf = root;
  for (let i = 0; i < depth; i++) {
    const child = newTree(treeNode);
    child.parent = leaf;
    leaf.children.push(child);
    leaf = child;
  }
  graph.nodeToTree = new Map([[treeNode, leaf]]);
  addNear(source, treeNode);
  return graph;
}

/** Go's `distanceClustersTreeNearWork`: the work of clustering that graph. */
function distanceClustersTreeNearWork(depth: number): number {
  const graph = distanceClustersTreeNearGraph(depth);
  const guard = new WorkGuard('DistanceClustersTreeNear', MAX_TRANSACTION_WORK_UNITS);
  const clusters = nodesDistanceClustersWithWorkGuard(graph.nodes, 3 * graph.cellSize, guard);
  expect(clusters?.length ?? 0).toBeGreaterThan(0);
  return guard.used;
}

const ids = (nodes: readonly Node[] | undefined) => nodes?.map((node) => node.id);

describe('nodesDistanceClustersWithWorkGuard', () => {
  it('clusters nodes joined only by a Near, with and without a guard (TestJointDistancedClustersWithNears)', () => {
    const g = jointNearsGraph();
    // This is the call in g.joinDistancedClusters.
    const clusters = nodesDistanceClustersWithWorkGuard(g.nodes, 3 * g.cellSize, undefined) ?? [];
    expect(clusters).toHaveLength(2);
    expect(ids(clusters[0])).toEqual([3, 4, 5, 6, 8, 9, 11]);
    expect(ids(clusters[1])).toEqual([7, 10]);

    const guard = new WorkGuard('DistanceClustersParity', MAX_TRANSACTION_WORK_UNITS);
    const guarded = nodesDistanceClustersWithWorkGuard(g.nodes, 3 * g.cellSize, guard) ?? [];
    expect(guarded).toHaveLength(clusters.length);
    clusters.forEach((cluster, index) => {
      expect(guarded[index]).toHaveLength(cluster.length);
      cluster.forEach((node, i) => expect(guarded[index]?.[i]).toBe(node));
    });
    expect(guard.used).not.toBe(0);
  });

  it('charges one unit per parent hop of a Near tree (TestDistanceClustersChargesNearTreeDepth)', () => {
    const depth = 128;
    const shallowWork = distanceClustersTreeNearWork(0);
    const deepWork = distanceClustersTreeNearWork(depth);
    expect(deepWork - shallowWork).toBe(depth);

    const graph = distanceClustersTreeNearGraph(depth);
    const guard = new WorkGuard('DistanceClustersTreeNear', deepWork - 1);
    let error: unknown;
    try {
      nodesDistanceClustersWithWorkGuard(graph.nodes, 3 * graph.cellSize, guard);
    } catch (thrown) {
      error = thrown;
    }
    expect(error).toBeInstanceOf(WorkLimitError);
    expect((error as Error).message).toContain('work exceeds limit');
    expect(guard.used).toBe(deepWork);
  });
});
