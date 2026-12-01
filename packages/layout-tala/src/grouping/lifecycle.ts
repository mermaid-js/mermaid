// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/grouping/lifecycle.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/grouping/lifecycle.go (d2 411e9ce52):
// `ResetClusters` and `Cleanup` (#1467).

import { arrangeClusterNodes, UNMETERED_GROUP_GEOMETRY } from '../layoutgraph/cluster-geometry.ts';
import type { Cluster, EdgeAbduction } from '../layoutgraph/cluster.ts';
import { reconnect } from '../layoutgraph/edge.ts';
import { addNewNodeToContainer, clusterOrder, sequenceOrder } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { removeNode } from '../layoutgraph/node-sequences.ts';
import { addNear, orderedNears } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { arrangeSequenceSteps } from '../layoutgraph/sequence-geometry.ts';
import { UNBOUNDED_WORK } from '../layoutgraph/work.ts';

/**
 * Go's `grouping.ResetClusters`: removes the clusters a graph came in with, so that the layout
 * finds them again from plain nodes and edges. Abducted edges go back to their members, and
 * each vessel leaves the graph.
 *
 * Go filters the node lists in one of three ways, by the number of vessels, to save work. All
 * three remove the same nodes: every vessel. This port filters once.
 */
export function resetClusters(graph: Graph): void {
  if (graph.clusters.size === 0) return;
  const retired = new Set<Node>();
  for (const [vessel, cluster] of graph.clusters) {
    restoreMembers(cluster, vessel);
    for (const near of vessel.nears) near.nears.delete(vessel);
    vessel.nears = new Set();
    retired.add(vessel);
    vessel.container = undefined;
    vessel.graph = undefined;
    vessel.isClusterVessel = false;
  }
  graph.nodes = graph.nodes.filter((node) => !retired.has(node));
  for (const [container, children] of graph.containers) {
    graph.containers.set(
      container,
      children.filter((child) => !retired.has(child))
    );
  }
  graph.clusters.clear();
}

function restoreMembers(cluster: Cluster, vessel: Node): void {
  restoreAbductions(cluster.edgeAbductions);
  for (const node of cluster.nodes) {
    if (node.cluster === cluster) node.cluster = undefined;
    node.nears.delete(vessel);
  }
}

/**
 * Go's `grouping.Cleanup`: after node placement, puts the members of every cluster and sequence
 * back in their container at the places their vessel gave them, returns their edges and nears,
 * and retires the vessels. The members keep their `cluster` and `sequence`, which a later
 * `AddSequences` reads to find a sequence again. Every node's herd assignment is cleared.
 */
export function cleanup(graph: Graph): void {
  for (const key of clusterOrder(graph)) {
    const cluster = graph.clusters.get(key) as Cluster;
    arrangeClusterNodes(cluster, UNMETERED_GROUP_GEOMETRY);
    retireVessel(graph, cluster.vessel, cluster.container, cluster.nodes, cluster.edgeAbductions);
  }
  for (const vessel of sequenceOrder(graph)) {
    const sequence = graph.sequences.get(vessel);
    if (sequence === undefined) continue;
    arrangeSequenceSteps(sequence, UNBOUNDED_WORK);
    retireVessel(graph, vessel, sequence.container, sequence.nodes, sequence.edgeAbductions);
  }
  for (const node of graph.nodes) node.herdAssignment = undefined;
}

/** The part of `Cleanup` that clusters and sequences share. */
function retireVessel(
  graph: Graph,
  vessel: Node,
  container: Node | undefined,
  members: readonly Node[],
  abductions: readonly EdgeAbduction[]
): void {
  for (const node of members) addNewNodeToContainer(graph, container, node);
  restoreAbductions(abductions);
  if (vessel.nears.size !== 0) {
    for (const near of orderedNears(vessel)) {
      near.nears.delete(vessel);
      for (const node of members) addNear(near, node);
    }
    vessel.nears = new Set();
  }
  removeNode(graph, vessel);
  graph.containers.set(
    container,
    (graph.containers.get(container) ?? []).filter((child) => child !== vessel)
  );
  vessel.container = undefined;
  vessel.graph = undefined;
}

/** Gives each abducted edge back its original ends. */
function restoreAbductions(abductions: readonly EdgeAbduction[]): void {
  for (const abduction of abductions) {
    if (abduction.originallyFrom !== undefined) {
      reconnect(abduction.edge, abduction.originallyFrom, false);
    }
    if (abduction.originallyTo !== undefined) {
      reconnect(abduction.edge, abduction.originallyTo, true);
    }
  }
}
