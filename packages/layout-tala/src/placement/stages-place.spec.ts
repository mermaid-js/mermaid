// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/place_ownership_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/place_ownership_test.go (d2
// 411e9ce52): TestPlaceSuccessCommitsFinalOwners and TestPlaceRejectsNilGraph. Not ported:
// TestPlaceCancellationRestoresExactPreexistingOwners, TestPlacePanicRestoresExactPreexisting-
// Owners and TestPlaceSnapshotCancellationRestoresPriorState, which interrupt `Place` from a
// context's `Err` (the port has no cancellation, README "Context"), and the two benchmarks.
// Go's `grouping.CreateVessel` and `grouping.AddCluster` are local helpers: the port has no
// grouping stage yet.
import { describe, expect, it } from 'vitest';
import { resizeCluster, UNMETERED_GROUP_GEOMETRY } from '../layoutgraph/cluster-geometry.ts';
import { ROW } from '../layoutgraph/cluster.ts';
import type { Cluster } from '../layoutgraph/cluster.ts';
import { copyEntitiesFrom } from '../layoutgraph/graph-placement.ts';
import { addNewNodeToContainer, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { placementPlace } from './stages.ts';

/** Go's `grouping.CreateVessel` for members without positions. */
function createVessel(cluster: Cluster, vesselId: number): Node {
  const vessel = newNode(vesselId, 0, 0);
  vessel.isClusterVessel = true;
  resizeCluster(cluster, vessel, UNMETERED_GROUP_GEOMETRY);
  return vessel;
}

/** Go's `grouping.AddCluster`. */
function addCluster(graph: Graph, cluster: Cluster): void {
  addNewNodeToContainer(graph, cluster.container, cluster.vessel);
  for (const node of cluster.nodes) node.cluster = cluster;
  const children = graph.containers.get(cluster.container) ?? [];
  graph.containers.set(
    cluster.container,
    children.filter((child) => child.cluster !== cluster)
  );
  for (const node of cluster.nodes) {
    graph.nodes = graph.nodes.filter((n) => n !== node);
    node.container = undefined;
  }
  graph.clusters.set(cluster.vessel, cluster);
}

function newPlaceOwnerFixture(): { graph: Graph; nodes: Node[] } {
  const graph = newGraph();
  const first = newNode(1, 20, 10);
  const second = newNode(2, 20, 10);
  addNewNodeToContainer(graph, undefined, first);
  addNewNodeToContainer(graph, undefined, second);
  const cluster: Cluster = {
    nodes: [first, second],
    graph,
    arrangement: ROW,
    desiredArrangement: ROW,
    vessel: first,
    edgeAbductions: [],
    padding: 0,
    fixedSize: false,
    container: undefined,
  };
  cluster.vessel = createVessel(cluster, 3);
  addCluster(graph, cluster);

  const ordinary = newNode(4, 20, 10);
  addNewNodeToContainer(graph, undefined, ordinary);
  graph.commonUncleSiblings = new Map([[ordinary, [cluster.vessel]]]);
  const nodes = [cluster.vessel, first, second, ordinary];
  for (const node of nodes) {
    const owner = newGraph();
    copyEntitiesFrom(owner, graph);
    node.graph = owner;
  }
  return { graph, nodes };
}

describe('placementPlace', () => {
  it('commits the final owners and drops the proximity hints (TestPlaceSuccessCommitsFinalOwners)', () => {
    const { graph, nodes } = newPlaceOwnerFixture();
    placementPlace(newRunContext('Test'), graph, 1);
    for (const node of nodes) expect(node.graph).toBe(graph);
    expect(graph.commonUncleSiblings).toBeUndefined();
  });

  it('rejects a missing graph (TestPlaceRejectsNilGraph)', () => {
    expect(() => placementPlace(newRunContext('Test'), undefined, 1)).toThrow(
      /Place requires a graph/
    );
  });
});
