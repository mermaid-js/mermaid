// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/grouping/lifecycle_reset_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/grouping/lifecycle_reset_test.go (d2 411e9ce52):
// TestResetClustersMatchesLegacyRelayoutState, with its fixture (`AddClusters`, then `Cleanup`)
// and `resetClustersLegacy`. Go compares the two graphs' graph JSON; graphjson is test-only and
// lives in packages/conformance, so here the two graphs' nodes, edges, containers and nears are
// compared by id.
//
// TestResetClustersPreservesLegacyEdgeCases, without its nil entries: a live vessel listed
// twice and in another container's list leaves everywhere, a member of another cluster keeps
// it, both abducted ends reconnect, the vessel leaves its nears and its own fields are reset.
//
// Not ported: the nil entries of that test (a nil cluster value, a nil key, nil members and
// abductions, a nil child list), TestResetClustersBulkFilterBranches and
// TestResetClustersSingleEntryEdgeCases. They need a nil cluster value or a nil key to reach the
// three ways Go's `ResetClusters` filters its node lists; the port filters once, and its records
// hold no nil cluster or nil key (lifecycle.ts). The random differential
// (engine/discovery-differential.spec.ts) also runs `ResetClusters` on live clusters.
import { describe, expect, it } from 'vitest';
import { GoRand } from '../go-rand/index.ts';
import { reconnect } from '../layoutgraph/edge.ts';
import type { Cluster } from '../layoutgraph/cluster.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { addNear, newNode } from '../layoutgraph/node.ts';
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

/** A cluster record for the reset tests. */
function clusterOf(vessel: Node, graph: Graph, nodes: Node[]): Cluster {
  return {
    vessel,
    nodes,
    arrangement: '',
    desiredArrangement: '',
    graph,
    edgeAbductions: [],
    padding: 0,
    fixedSize: false,
    container: undefined,
  };
}

describe('ResetClusters on live clusters', () => {
  it('TestResetClustersPreservesLegacyEdgeCases, without its nil entries', () => {
    const graph = newGraph();
    const [ordinary, survivor, member, mismatchedMember, vesselA, vesselB, root, nested, empty] = [
      1, 3, 4, 5, 6, 7, 8, 9, 11,
    ].map((id) => addNode(graph, newNode(id, 10, 10))) as [
      Node,
      Node,
      Node,
      Node,
      Node,
      Node,
      Node,
      Node,
      Node,
    ];
    const clusterA = clusterOf(vesselA, graph, [member, mismatchedMember]);
    const clusterB = clusterOf(vesselB, graph, []);
    const otherCluster = clusterOf(newNode(12, 10, 10), graph, []);
    member.cluster = clusterA;
    mismatchedMember.cluster = otherCluster;
    vesselA.isClusterVessel = true;
    vesselB.isClusterVessel = true;
    vesselA.container = root;
    vesselB.container = nested;
    addNear(member, vesselA);
    addNear(ordinary, vesselA);
    const fromEdge = connect(graph, vesselA, ordinary);
    const toEdge = connect(graph, ordinary, vesselA);
    clusterA.edgeAbductions = [
      {
        edge: fromEdge,
        originallyFrom: member,
        originallyTo: undefined,
        currentFrom: undefined,
        currentTo: undefined,
      },
      {
        edge: toEdge,
        originallyFrom: undefined,
        originallyTo: member,
        currentFrom: undefined,
        currentTo: undefined,
      },
    ];
    graph.clusters = new Map([
      [vesselA, clusterA],
      [vesselB, clusterB],
    ]);
    // A vessel listed twice, and in the children of a container it is not in.
    graph.nodes = [ordinary, vesselA, vesselB, vesselA, survivor];
    graph.containers = new Map<Node | undefined, Node[]>([
      [root, [ordinary, vesselB, vesselA, survivor, vesselB]],
      [nested, [vesselA, ordinary]],
      [empty, []],
    ]);

    resetClusters(graph);

    expect(graph.nodes).toEqual([ordinary, survivor]);
    expect(graph.containers.get(root)).toEqual([ordinary, survivor]);
    expect(graph.containers.get(nested)).toEqual([ordinary]);
    expect(graph.containers.get(empty)).toEqual([]);
    expect(graph.clusters.size).toBe(0);
    expect(member.cluster).toBeUndefined();
    expect(mismatchedMember.cluster).toBe(otherCluster);
    expect(member.nears.has(vesselA)).toBe(false);
    expect(ordinary.nears.has(vesselA)).toBe(false);
    expect(vesselA.nears.size).toBe(0);
    expect(vesselB.nears.size).toBe(0);
    expect(fromEdge.from).toBe(member);
    expect(toEdge.to).toBe(member);
    for (const vessel of [vesselA, vesselB]) {
      expect(vessel.graph).toBeUndefined();
      expect(vessel.container).toBeUndefined();
      expect(vessel.isClusterVessel).toBe(false);
    }
  });
});
