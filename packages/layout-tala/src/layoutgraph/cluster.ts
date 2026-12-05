// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/cluster.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/cluster.go (d2 411e9ce52): the
// cluster record and `isActive`, and `EdgeAbduction` from layout.go. Resizing and arranging a
// cluster are in cluster-geometry.ts (#1488), finding clusters in grouping/ (#1467).

import type { Edge } from './edge.ts';
import type { Graph } from './graph.ts';
import type { Node } from './node.ts';

/**
 * Go's `layoutgraph.EdgeAbduction`: an edge moved for a while from a member to the vessel that
 * stands in for it during node placement.
 */
export interface EdgeAbduction {
  edge: Edge;
  originallyFrom: Node | undefined;
  originallyTo: Node | undefined;
  currentFrom: Node | undefined;
  currentTo: Node | undefined;
}

/** Go's `layoutgraph.ClusterArrangement`: `Row` or `Column` (fixtures may hold other text). */
export type ClusterArrangement = string;

export const ROW: ClusterArrangement = 'Row';
export const COLUMN: ClusterArrangement = 'Column';

/** Go's `layoutgraph.Cluster`: nodes of one size that stay together, in a row or a column. */
export interface Cluster {
  /** The node that node placement moves in place of the members. */
  vessel: Node;
  nodes: Node[];
  arrangement: ClusterArrangement;
  desiredArrangement: ClusterArrangement;
  graph: Graph | undefined;
  edgeAbductions: EdgeAbduction[];
  padding: number;
  fixedSize: boolean;
  container: Node | undefined;
}

/** Go's `(*Cluster).isActive`: the cluster's vessel is in a graph. */
export function isActiveCluster(cluster: Cluster | undefined): boolean {
  return cluster?.vessel.graph !== undefined;
}
