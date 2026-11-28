// Ported from d2 d2layouts/d2talalayout/internal/grouping/lifecycle.go (d2 411e9ce52):
// `ResetClusters`. `Cleanup` comes with #1467.

import { reconnect } from '../layoutgraph/edge.ts';
import type { Cluster } from '../layoutgraph/cluster.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';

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
  for (const abduction of cluster.edgeAbductions) {
    if (abduction.originallyFrom !== undefined) {
      reconnect(abduction.edge, abduction.originallyFrom, false);
    }
    if (abduction.originallyTo !== undefined) {
      reconnect(abduction.edge, abduction.originallyTo, true);
    }
  }
  for (const node of cluster.nodes) {
    if (node.cluster === cluster) node.cluster = undefined;
    node.nears.delete(vessel);
  }
}
