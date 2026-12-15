// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/cluster_connections.go),
// Copyright 2022 Terrastruct Inc.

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
