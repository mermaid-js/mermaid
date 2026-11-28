// Ported from d2 d2layouts/d2talalayout/internal/grouping/lifecycle_reset_test.go (d2 411e9ce52):
// TestResetClustersMatchesLegacyRelayoutState, with its fixture (`AddClusters`, then `Cleanup`)
// and `resetClustersLegacy`. Go compares the two graphs' graph JSON; graphjson is test-only and
// lives in packages/conformance, so here the two graphs' nodes, edges, containers and nears are
// compared by id.
//
// Not ported: TestResetClustersPreservesLegacyEdgeCases, TestResetClustersBulkFilterBranches and
// TestResetClustersSingleEntryEdgeCases. They check the three ways Go's `ResetClusters` filters
// its node lists, with nil clusters and nil keys; the port filters once, and its records hold no
// nil cluster or nil key (lifecycle.ts).
import { describe, expect, it } from 'vitest';
import { GoRand } from '../go-rand/index.ts';
import { reconnect } from '../layoutgraph/edge.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { addClusters } from './add-clusters.ts';
import { cleanup, resetClusters } from './lifecycle.ts';

/** Go's `newResetClustersRelayoutFixture`: `clusterCount` forks, clustered and cleaned up. */
function fixture(clusterCount: number): Graph {
  const graph = newGraph();
  for (let i = 0; i < clusterCount; i++) {
    const anchor = newNode(i * 3 + 1, 20, 20);
    const first = newNode(i * 3 + 2, 10, 10);
    const second = newNode(i * 3 + 3, 10, 10);
    for (const n of [anchor, first, second]) addNewNodeToContainer(graph, undefined, n);
    connect(graph, anchor, first);
    connect(graph, anchor, second);
  }
  addClusters(newRunContext('AddClustersTransactions'), graph, 1, new GoRand(1));
  expect(graph.clusters.size).toBe(clusterCount);
  cleanup(graph);
  return graph;
}

/** Go's `resetClustersLegacy`: the reset with one filter pass for each vessel. */
function resetClustersLegacy(graph: Graph): void {
  for (const [vessel, cluster] of graph.clusters) {
    for (const abduction of cluster.edgeAbductions) {
      if (abduction.originallyFrom !== undefined) {
        reconnect(abduction.edge, abduction.originallyFrom, false);
      }
      if (abduction.originallyTo !== undefined)
        reconnect(abduction.edge, abduction.originallyTo, true);
    }
    for (const node of cluster.nodes) {
      if (node.cluster === cluster) node.cluster = undefined;
      node.nears.delete(vessel);
    }
    for (const near of vessel.nears) near.nears.delete(vessel);
    vessel.nears = new Set();
    graph.nodes = graph.nodes.filter((node) => node !== vessel);
    for (const [container, children] of graph.containers) {
      graph.containers.set(
        container,
        children.filter((child) => child !== vessel)
      );
    }
    vessel.container = undefined;
    vessel.graph = undefined;
    vessel.isClusterVessel = false;
  }
  graph.clusters.clear();
}

/** What graph JSON shows of the fixture, by id. */
function shape(graph: Graph) {
  const id = (node: Node | undefined) => (node === undefined ? 0 : node.id);
  return {
    nodes: graph.nodes.map((n) => ({
      id: n.id,
      box: [n.topLeft?.x, n.topLeft?.y, n.width, n.height],
      cluster: n.cluster === undefined ? 0 : n.cluster.vessel.id,
      nears: [...n.nears].map(id),
    })),
    edges: graph.edges.map((e) => [id(e.from), id(e.to)]),
    containers: [...graph.containers].map(([c, children]) => [id(c), children.map(id)]),
    clusters: [...graph.clusters.keys()].map(id),
  };
}

describe('ResetClusters after AddClusters and Cleanup', () => {
  it.each([1, 2, 10, 100])(
    'TestResetClustersMatchesLegacyRelayoutState (%i clusters)',
    (clusterCount) => {
      const legacy = fixture(clusterCount);
      const got = fixture(clusterCount);
      const vessels = [...got.clusters.keys()];
      resetClustersLegacy(legacy);
      resetClusters(got);
      expect(shape(got)).toEqual(shape(legacy));
      for (const vessel of vessels) {
        expect(vessel.graph).toBeUndefined();
        expect(vessel.container).toBeUndefined();
        expect(vessel.isClusterVessel).toBe(false);
        expect(vessel.nears.size).toBe(0);
      }
    }
  );

  it('Cleanup puts the members back and keeps their cluster for rediscovery', () => {
    const graph = newGraph();
    const anchor = newNode(1, 20, 20);
    const first = newNode(2, 10, 10);
    const second = newNode(3, 10, 10);
    for (const n of [anchor, first, second]) addNewNodeToContainer(graph, undefined, n);
    const edges = [connect(graph, anchor, first), connect(graph, anchor, second)];
    addClusters(newRunContext('AddClustersTransactions'), graph, 1, new GoRand(1));
    const [vessel, cluster] = [...graph.clusters][0] ?? [];
    expect(graph.nodes).toEqual([anchor, vessel]);
    first.herdAssignment = undefined;
    anchor.herdAssignment = {
      oppositeSidePaired: new Set(),
      sameSidePaired: new Set(),
      orientation: 0,
      val: 0,
    };
    cleanup(graph);
    expect(graph.nodes).toEqual([anchor, first, second]);
    expect(graph.containers.get(undefined)).toEqual([anchor, first, second]);
    expect(edges.map((e) => [e.from, e.to])).toEqual([
      [anchor, first],
      [anchor, second],
    ]);
    expect(vessel?.graph).toBeUndefined();
    expect(first.cluster).toBe(cluster);
    expect(anchor.herdAssignment).toBeUndefined();
  });
});
