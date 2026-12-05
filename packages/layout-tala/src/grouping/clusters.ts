// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/grouping/clusters.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/grouping/clusters.go (d2 411e9ce52):
// `AssignArrangement`, `averageClusterDimensions`, `PaddingBetween`, `CreateVessel`,
// `AddCluster` and `abductClusterEdges`. `AddClusters` is in add-clusters.ts.

import { round } from '../go-math/index.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { GoRand } from '../go-rand/index.ts';
import { PADDING } from '../label/position.ts';
import { UNMETERED_GROUP_GEOMETRY, resizeCluster } from '../layoutgraph/cluster-geometry.ts';
import { COLUMN, ROW } from '../layoutgraph/cluster.ts';
import type { Cluster, ClusterArrangement, EdgeAbduction } from '../layoutgraph/cluster.ts';
import { reconnect } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { NODE_GAP } from '../layoutgraph/geometry-gaps.ts';
import { addNewNodeToContainer } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { EntityId } from '../layoutgraph/id.ts';
import { distanceTo } from '../layoutgraph/node-geometry.ts';
import { removeNode } from '../layoutgraph/node-sequences.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { WorkGuard } from '../limits/work.ts';
import { sortSlice } from '../go-sort/sort.ts';

/**
 * Go's `AssignArrangement`: the cluster's axis from its members' dimensions. Randomness is
 * consumed only for square clusters, preserving the engine's seed contract.
 */
export function assignArrangement(
  cluster: Cluster,
  isConnectedToSequence: boolean,
  random: GoRand
): ClusterArrangement {
  const { width, height } = averageClusterDimensions(cluster);
  if (isConnectedToSequence) return ROW;
  if (width > height) return COLUMN;
  if (width < height) return ROW;
  return random.float64() > 0.5 ? COLUMN : ROW;
}

/** Go's `averageClusterDimensions`: the members' mean width and height, rounded. */
function averageClusterDimensions(cluster: Cluster): { width: number; height: number } {
  let width = 0;
  let height = 0;
  for (const node of cluster.nodes) {
    width += node.width;
    height += node.height;
  }
  const count = cluster.nodes.length;
  return { width: round(width / count), height: round(height / count) };
}

/** Go's `grouping.PaddingBetween`: the room between neighbouring members of a cluster. */
export function paddingBetween(cluster: Cluster, considerPositions: boolean): number {
  const { width: averageWidth, height: averageHeight } = averageClusterDimensions(cluster);
  let hasIcon = false;
  let maxLabelWidth = 0;
  let maxLabelHeight = 0;
  for (const node of cluster.nodes) {
    hasIcon = hasIcon || node.icon !== undefined;
    if (node.label !== undefined) {
      maxLabelWidth = Math.max(maxLabelWidth, node.label.width);
      maxLabelHeight = Math.max(maxLabelHeight, node.label.height);
    }
  }
  let given: number;
  if (cluster.arrangement === ROW) {
    given = Math.max(NODE_GAP, Math.ceil(averageWidth) * 0.1);
    if (hasIcon) given = Math.max(given, 2 * PADDING + maxLabelWidth);
  } else {
    given = Math.max(NODE_GAP, Math.ceil(averageHeight) * 0.1);
    if (hasIcon) given = Math.max(given, 2 * PADDING + maxLabelHeight);
  }
  if (considerPositions) {
    let total = 0;
    for (let index = 0; index < cluster.nodes.length - 1; index++) {
      total += distanceTo(cluster.nodes[index] as Node, cluster.nodes[index + 1] as Node, true);
    }
    const positionedPadding = total / (cluster.nodes.length - 1);
    if (positionedPadding > 0) return round(Math.min(positionedPadding, given));
  }
  return round(given);
}

/**
 * Go's `CreateVessel`: the temporary placement node that stands for the cluster, sized to it.
 * When the members are placed, they are put in order along the cluster's axis and the vessel
 * at their top-left.
 */
export function createVessel(cluster: Cluster, vesselId: EntityId): Node {
  let minimumX = Infinity;
  let minimumY = Infinity;
  for (const node of cluster.nodes) {
    if (node.topLeft !== undefined) {
      minimumX = Math.min(minimumX, node.topLeft.x);
      minimumY = Math.min(minimumY, node.topLeft.y);
    }
  }
  const vessel = newNode(vesselId, 0, 0);
  vessel.isClusterVessel = true;
  resizeCluster(cluster, vessel, UNMETERED_GROUP_GEOMETRY);
  const placed = minimumX !== Infinity && minimumY !== Infinity;
  const tl = (node: Node): Point => node.topLeft as Point;
  if (cluster.arrangement === ROW && placed) {
    sortSlice(cluster.nodes, (a, b) => tl(a).x < tl(b).x);
    vessel.topLeft = newPoint(minimumX, minimumY);
  }
  if (cluster.arrangement === COLUMN && placed) {
    sortSlice(cluster.nodes, (a, b) => tl(a).y < tl(b).y);
    vessel.topLeft = newPoint(minimumX, minimumY);
  }
  return vessel;
}

/** Go's `AddCluster`: installs the cluster and its vessel in the members' place. */
export function addCluster(graph: Graph, cluster: Cluster): void {
  addNewNodeToContainer(graph, cluster.container, cluster.vessel);
  for (const node of cluster.nodes) node.cluster = cluster;
  const children = graph.containers.get(cluster.container) ?? [];
  graph.containers.set(
    cluster.container,
    children.filter((child) => child.cluster !== cluster)
  );
  for (const node of cluster.nodes) {
    removeNode(graph, node);
    node.container = undefined;
  }
  graph.clusters.set(cluster.vessel, cluster);
}

/** Go's `abductClusterEdges`: moves each of `edges`' member ends to the vessel. */
export function abductClusterEdges(
  cluster: Cluster,
  edges: readonly Edge[],
  guard: WorkGuard
): void {
  const abductions: EdgeAbduction[] = [];
  const vessel = cluster.vessel;
  for (const edge of edges) {
    guard.step();
    if (edge.from.cluster === cluster) {
      guard.add(edge.from.edges.length + vessel.edges.length);
      abductions.push({
        edge,
        originallyFrom: edge.from,
        originallyTo: undefined,
        currentFrom: vessel,
        currentTo: edge.to,
      });
      reconnect(edge, vessel, false);
    }
    if (edge.to.cluster === cluster) {
      guard.add(edge.to.edges.length + vessel.edges.length);
      abductions.push({
        edge,
        originallyFrom: undefined,
        originallyTo: edge.to,
        currentFrom: edge.from,
        currentTo: vessel,
      });
      reconnect(edge, vessel, true);
    }
  }
  cluster.edgeAbductions = abductions;
}
