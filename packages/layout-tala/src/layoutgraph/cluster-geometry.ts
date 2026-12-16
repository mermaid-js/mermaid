// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/cluster.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/cluster.go and group_geometry.go
// (d2 411e9ce52): `Resize`, `resizeWithWork`, `maximumsWithWork`, `ArrangeClusterNodes`,
// `arrangeNodesWithWork`, `SyncGeometry`, `SyncGeometryWithWork`, `SyncClusters`,
// `ClusterGeometryWork` and Go's unmetered work. A transaction syncs every cluster after each
// operation (#1488); #1467 uses the same functions.

import { InvariantError } from '../invariant/errors.ts';
import { newPoint } from '../geo/point.ts';
import { round as goRound } from '../go-math/index.ts';
import { COLUMN, ROW } from './cluster.ts';
import type { Cluster } from './cluster.ts';
import type { Graph } from './graph.ts';
import { rdfsWalk } from './graph-walk.ts';
import { positionContainerChildren } from './node-fit.ts';
import { moveNodeWithChildren } from './node-overlap.ts';
import type { Node } from './node.ts';
import type { WorkStepper } from './work.ts';

/**
 * Go's `ClusterGeometryWork`: the work account of a cluster or sequence sync, with the moves it
 * makes. Go's `Finish` only polls the context, which the port does not have.
 */
export interface ClusterGeometryWork extends WorkStepper {
  moveNodeWithChildren(node: Node, dx: number, dy: number): void;
  positionContainerChildren(node: Node): void;
}

/** Go's `unmeteredGroupGeometry`. It holds no state. */
export const UNMETERED_GROUP_GEOMETRY: ClusterGeometryWork = {
  step: () => undefined,
  moveNodeWithChildren,
  positionContainerChildren: (node) => positionContainerChildren(node, false),
};

/** Go's `(*Cluster).maximumsWithWork`: the widest and the tallest member. */
function maximumsWithWork(cluster: Cluster, work: WorkStepper): { width: number; height: number } {
  let width = 0;
  let height = 0;
  for (const node of cluster.nodes) {
    work.step();
    width = Math.max(width, node.width);
  }
  for (const node of cluster.nodes) {
    work.step();
    height = Math.max(height, node.height);
  }
  return { width, height };
}

/**
 * Go's `(*Cluster).resizeWithWork` (and `Resize`, with unmetered work): gives the members one
 * size, unless the cluster's size is fixed, and fits the vessel to them.
 */
export function resizeCluster(cluster: Cluster, vessel: Node, work: WorkStepper): void {
  if (!cluster.fixedSize) {
    const size = maximumsWithWork(cluster, work);
    for (const node of cluster.nodes) {
      work.step();
      node.width = size.width;
      node.height = size.height;
    }
  }
  const size = maximumsWithWork(cluster, work);
  const count = cluster.nodes.length;
  if (cluster.arrangement === ROW) {
    vessel.width = size.width * count + cluster.padding * (count - 1);
    vessel.height = size.height;
  }
  if (cluster.arrangement === COLUMN) {
    vessel.width = size.width;
    vessel.height = size.height * count + cluster.padding * (count - 1);
  }
}

function arrangeRow(
  cluster: Cluster,
  vesselTopLeft: { x: number; y: number },
  work: ClusterGeometryWork
): void {
  let position = vesselTopLeft.x;
  const vesselCenter = vesselTopLeft.y + cluster.vessel.height / 2;
  for (const node of cluster.nodes) {
    work.step();
    if (node.topLeft !== undefined) {
      const dx = position - node.topLeft.x;
      const dy = goRound(vesselCenter - (node.topLeft.y + node.height / 2));
      work.moveNodeWithChildren(node, dx, dy);
    } else {
      node.topLeft = newPoint(position, goRound(vesselCenter - node.height / 2));
      work.positionContainerChildren(node);
    }
    position += node.width + cluster.padding;
  }
}

function arrangeColumn(
  cluster: Cluster,
  vesselTopLeft: { x: number; y: number },
  work: ClusterGeometryWork
): void {
  let position = vesselTopLeft.y;
  const vesselCenter = vesselTopLeft.x + cluster.vessel.width / 2;
  for (const node of cluster.nodes) {
    work.step();
    if (node.topLeft !== undefined) {
      const dx = goRound(vesselCenter - (node.topLeft.x + node.width / 2));
      const dy = position - node.topLeft.y;
      work.moveNodeWithChildren(node, dx, dy);
    } else {
      node.topLeft = newPoint(goRound(vesselCenter - node.width / 2), position);
      work.positionContainerChildren(node);
    }
    position += node.height + cluster.padding;
  }
}

/**
 * Go's `(*Cluster).arrangeNodesWithWork` (and `ArrangeClusterNodes`): moves the members to
 * their places in the vessel, in a row or a column. Nothing moves before the vessel is placed.
 */
export function arrangeClusterNodes(cluster: Cluster, work: ClusterGeometryWork): void {
  const topLeft = cluster.vessel.topLeft;
  if (topLeft === undefined) return;
  if (cluster.arrangement === ROW) arrangeRow(cluster, topLeft, work);
  if (cluster.arrangement === COLUMN) arrangeColumn(cluster, topLeft, work);
}

/**
 * Go's `(*Cluster).SyncGeometryWithWork` (and `SyncGeometry`, with unmetered work): resizes
 * the vessel, then arranges the members.
 */
export function syncClusterGeometry(
  cluster: Cluster,
  work: ClusterGeometryWork = UNMETERED_GROUP_GEOMETRY
): void {
  work.step();
  resizeCluster(cluster, cluster.vessel, work);
  arrangeClusterNodes(cluster, work);
}

/** Go's `(*Graph).SyncClusters`: syncs every cluster, nested ones first. */
export function syncClusters(graph: Graph): void {
  if (graph.clusters.size === 0) return;
  const sync = (node: Node): void => {
    if (!node.isClusterVessel) return;
    const cluster = graph.clusters.get(node);
    if (cluster === undefined) throw new InvariantError('cluster is missing its vessel');
    syncClusterGeometry(cluster);
  };
  for (const node of graph.nodes) rdfsWalk(node, sync);
}
