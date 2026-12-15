// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/node.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/node.go and structure_api.go
// (d2 411e9ce52): `Nodes.clusters` and `Nodes.clustersWithWorkGuard` (exported as
// `DistanceClusters` and `DistanceClustersWithWorkGuard`): nodes grouped by distance.

import { PRECISION, precisionCompare } from '../geo/precision.ts';
import { InvariantError } from '../invariant/errors.ts';
import type { WorkGuard } from '../limits/work.ts';
import { sortOrdered } from '../xsort/index.ts';
import { adjacent } from './node-geometry.ts';
import { nodeDistance, treeRoot } from './node-placement-access.ts';
import { sentinelNode } from './node-routing.ts';
import { orderedNears, sortNodesById } from './node.ts';
import type { Node } from './node.ts';
import { nodesHasFixedNode } from './node-fit-placement.ts';

/** The work account of one clustering; Go charges nothing without a guard. */
class Charges {
  constructor(readonly guard: WorkGuard | undefined) {}

  charge(units: number): void {
    this.guard?.add(units);
  }

  /** Go's `chargeSort`: `length` units per merge pass. */
  chargeSort(length: number): void {
    for (let width = 1; width < length; width *= 2) {
      this.charge(length);
      if (width > Math.trunc(length / 2)) break;
    }
  }
}

/** The vessel or tree sentinel that stands for `near` (step 1 of Go's clustering). */
function nearStandIn(n: Node, near: Node, charges: Charges): Node {
  if (near.cluster !== undefined) return near.cluster.vessel;
  if (near.sequence !== undefined) return near.sequence.vessel;
  let tree = n.graph?.nodeToTree.get(near);
  if (tree === undefined) return near;
  if (charges.guard === undefined) return sentinelNode(treeRoot(tree));
  while (tree.parent !== undefined) {
    charges.guard.step();
    tree = tree.parent;
  }
  return sentinelNode(tree);
}

/** Step 1: seed pairs, connected or near and further apart than the threshold. */
function seedNodes(nodes: readonly Node[], distanceThreshold: number, charges: Charges): Node[] {
  const seeds: Node[] = [];
  const maybeAddSeedNodes = (n: Node, adj: Node): void => {
    const d = nodeDistance(n, adj, true);
    if (precisionCompare(d, distanceThreshold, PRECISION) > 0) seeds.push(n, adj);
  };
  for (const n of nodes) {
    charges.charge(1 + n.edges.length + n.nears.size);
    for (const e of n.edges) maybeAddSeedNodes(n, adjacent(n, e));
    charges.chargeSort(n.nears.size);
    for (const near of orderedNears(n)) {
      const standIn = nearStandIn(n, near, charges);
      if (standIn.container !== n.container) continue;
      maybeAddSeedNodes(n, standIn);
    }
  }
  return seeds;
}

/** Step 2: Go's recursive `mergeNodesInPerimeter`. */
function mergeNodesInPerimeter(
  n: Node,
  nodes: readonly Node[],
  distanceThreshold: number,
  nodeToCluster: Map<Node, number>,
  charges: Charges
): void {
  charges.charge(nodes.length);
  const clusterId = nodeToCluster.get(n);
  for (const otherN of nodes) {
    if (otherN === n || otherN.fixedTopLeft !== undefined) continue;
    const d = nodeDistance(n, otherN, true);
    if (precisionCompare(d, distanceThreshold, PRECISION) > 0) continue;
    const otherClusterId = nodeToCluster.get(otherN);
    const inCluster = otherClusterId !== undefined;
    if (inCluster && otherClusterId === clusterId) continue;
    nodeToCluster.set(otherN, nodeToCluster.get(n) ?? 0);
    if (!inCluster) mergeNodesInPerimeter(otherN, nodes, distanceThreshold, nodeToCluster, charges);
  }
}

/** The clusters by id, each sorted by node id. */
function clusterLists(nodeToCluster: ReadonlyMap<Node, number>, charges: Charges): Node[][] {
  const clusterMapping = new Map<number, Node[]>();
  charges.charge(nodeToCluster.size);
  for (const [node, clusterId] of nodeToCluster) {
    const list = clusterMapping.get(clusterId);
    if (list === undefined) clusterMapping.set(clusterId, [node]);
    else list.push(node);
  }
  for (const cluster of clusterMapping.values()) {
    charges.chargeSort(cluster.length);
    sortNodesById(cluster);
  }
  const clusterIds: number[] = [];
  charges.charge(clusterMapping.size);
  for (const clusterId of clusterMapping.keys()) clusterIds.push(clusterId);
  charges.chargeSort(clusterIds.length);
  sortOrdered(clusterIds);
  const clusters: Node[][] = [];
  charges.charge(clusterIds.length);
  for (const clusterId of clusterIds) clusters.push(clusterMapping.get(clusterId) as Node[]);
  return clusters;
}

/**
 * Go's `Nodes.clustersWithWorkGuard` (`DistanceClustersWithWorkGuard`; `DistanceClusters`
 * with no guard): seeds clusters with connected or near nodes further apart than
 * `distanceThreshold`, then merges every node within the threshold into the scanning node's
 * cluster. `undefined` (Go's nil) when there are fewer than two seeds.
 */
export function nodesDistanceClustersWithWorkGuard(
  nodes: readonly Node[],
  distanceThreshold: number,
  guard: WorkGuard | undefined
): Node[][] | undefined {
  const charges = new Charges(guard);
  const nodeToCluster = new Map<Node, number>();
  let nextGeneratedClusterId = 0;

  const seeds = seedNodes(nodes, distanceThreshold, charges);
  if (seeds.length < 2) return undefined;

  charges.charge(seeds.length);
  for (const node of seeds) {
    if (node.fixedTopLeft !== undefined) continue;
    if (!nodeToCluster.has(node)) nodeToCluster.set(node, nextGeneratedClusterId++);
    mergeNodesInPerimeter(node, nodes, distanceThreshold, nodeToCluster, charges);
  }

  charges.charge(nodes.length);
  if (!nodesHasFixedNode(nodes) && nodeToCluster.size !== nodes.length) {
    throw new InvariantError(`Clustered nodes: ${nodeToCluster.size}. Total: ${nodes.length}`);
  }
  return clusterLists(nodeToCluster, charges);
}
