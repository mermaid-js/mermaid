// Ported from d2 d2layouts/d2talalayout/internal/placement/cluster_connections.go (d2
// 411e9ce52): `clusterExternalConnectedNodes`.

import { GoPanic } from '../go-runtime/panic.ts';
import type { Cluster } from '../layoutgraph/cluster.ts';
import type { Node } from '../layoutgraph/node.ts';

/**
 * Go's `clusterExternalConnectedNodes`: the placed endpoints outside the cluster that are in the
 * cluster nodes' current graph, in first-seen order of the edge abductions.
 */
export function clusterExternalConnectedNodes(cluster: Cluster): Node[] {
  const first = cluster.nodes[0];
  if (first === undefined) throw new GoPanic('TALA cluster has no nodes');
  const currentGraph = first.graph;
  const set = new Set<Node>();
  const externalNodes: Node[] = [];
  const add = (node: Node | undefined): void => {
    if (node === undefined) throw new GoPanic('TALA edge abduction has no current endpoint');
    if (node.topLeft !== undefined && node.graph === currentGraph && !set.has(node)) {
      externalNodes.push(node);
      set.add(node);
    }
  };
  for (const edgeAbduction of cluster.edgeAbductions) {
    if (edgeAbduction.originallyFrom === undefined && edgeAbduction.originallyTo !== undefined) {
      add(edgeAbduction.currentFrom);
    } else if (
      edgeAbduction.originallyTo === undefined &&
      edgeAbduction.originallyFrom !== undefined
    ) {
      add(edgeAbduction.currentTo);
    }
  }
  return externalNodes;
}
