// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/optimization_guard.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/optimization_guard.go (d2 411e9ce52):
// the optimizer's rollback point, `optimizerMutationSnapshot` with `release` and `restore`,
// `captureOptimizerMutationState` and `captureOptimizerMutationStateInto`. Go reuses the
// snapshot's buffers between calls; the port's `release` drops them.

import type { Cluster, ClusterArrangement } from '../layoutgraph/cluster.ts';
import {
  edgeLengthCacheEntries,
  restorePlacementCosts,
  snapshotPlacementCosts,
} from '../layoutgraph/graph-costs.ts';
import type { PlacementCostSnapshot } from '../layoutgraph/graph-costs.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { HerdAssignment, Node } from '../layoutgraph/node.ts';
import { MAX_TOPOLOGY_REFERENCES } from '../layoutgraph/structure-limits.ts';
import type { OptimizationWorkGuard } from '../limits/optimization.ts';
import { MAX_ENGINE_NODES } from '../limits/work.ts';
import { restoreNodePositions, snapshotPointer } from './types.ts';
import type { NodePositionSnapshot, PointerSnapshot } from './types.ts';

/** Go's `optimizerNodeMutationSnapshot`: a node's position and size. */
export interface OptimizerNodeMutationSnapshot extends NodePositionSnapshot {
  node: Node;
  topLeft: PointerSnapshot;
  width: number;
  height: number;
}

/** Go's `optimizerClusterMutationSnapshot`. */
export interface OptimizerClusterMutationSnapshot {
  cluster: Cluster;
  arrangement: ClusterArrangement;
  desired: ClusterArrangement;
  padding: number;
}

/** Go's `optimizerHerdMutationSnapshot`: the record and a shallow copy of its value. */
export interface OptimizerHerdMutationSnapshot {
  herd: HerdAssignment;
  value: HerdAssignment;
}

/**
 * Go's `optimizerMutationSnapshot`: everything an optimizer pass may change (node positions and
 * sizes, cluster arrangements, herd assignments, the graph's placement costs), to roll a failed
 * pass back.
 */
export class OptimizerMutationSnapshot {
  nodes: OptimizerNodeMutationSnapshot[] = [];
  clusters: OptimizerClusterMutationSnapshot[] = [];
  herds: OptimizerHerdMutationSnapshot[] = [];
  costSnapshot: PlacementCostSnapshot | undefined = undefined;
  seenNodes = new Set<Node>();
  seenClusters = new Set<Cluster>();
  seenHerds = new Set<HerdAssignment>();

  /** Go's `release`: drops the graph references. Safe after an interrupted capture. */
  release(): void {
    this.nodes = [];
    this.clusters = [];
    this.herds = [];
    this.costSnapshot = undefined;
    this.seenNodes.clear();
    this.seenClusters.clear();
    this.seenHerds.clear();
  }

  /** Go's `restore`. */
  restore(): void {
    restoreNodePositions(this.nodes);
    for (const node of this.nodes) {
      node.node.width = node.width;
      node.node.height = node.height;
    }
    for (const cluster of this.clusters) {
      cluster.cluster.arrangement = cluster.arrangement;
      cluster.cluster.desiredArrangement = cluster.desired;
      cluster.cluster.padding = cluster.padding;
    }
    for (const herd of this.herds) Object.assign(herd.herd, herd.value);
    restorePlacementCosts(this.costSnapshot);
  }
}

function checkTopology(g: Graph, guard: OptimizationWorkGuard): void {
  if (g.nodes.length > MAX_ENGINE_NODES) {
    throw new Error(`TALA ${guard.location} snapshot node count exceeds limit ${MAX_ENGINE_NODES}`);
  }
  if (
    g.containers.size > MAX_ENGINE_NODES + 1 ||
    g.clusters.size > MAX_ENGINE_NODES ||
    g.sequences.size > MAX_ENGINE_NODES
  ) {
    throw new Error(
      `TALA ${guard.location} optimizer topology maps exceed node limit ${MAX_ENGINE_NODES}`
    );
  }
}

function checkChildren(count: number, what: string, guard: OptimizationWorkGuard): void {
  if (count > MAX_ENGINE_NODES) {
    throw new Error(
      `TALA ${guard.location} ${what} child references exceed node limit ${MAX_ENGINE_NODES}`
    );
  }
}

/** The nodes of the graph and, breadth first, their members. */
function captureNodes(
  g: Graph,
  guard: OptimizationWorkGuard,
  snapshot: OptimizerMutationSnapshot
): void {
  const seenNodes = snapshot.seenNodes;
  const enqueue = (node: Node): void => {
    guard.step();
    if (seenNodes.has(node)) return;
    if (seenNodes.size >= MAX_ENGINE_NODES) {
      throw new Error(
        `TALA ${guard.location} snapshot node count exceeds limit ${MAX_ENGINE_NODES}`
      );
    }
    seenNodes.add(node);
    snapshot.nodes.push({
      node,
      topLeft: snapshotPointer(node.topLeft),
      width: node.width,
      height: node.height,
    });
  };
  for (const node of g.nodes) enqueue(node);
  // The snapshot already holds the queue in discovery order: the walk visits what it appends.
  for (const { node } of snapshot.nodes) {
    const children = g.containers.get(node) ?? [];
    checkChildren(children.length, 'container', guard);
    for (const child of children) enqueue(child);
    const cluster = g.clusters.get(node);
    if (cluster !== undefined) {
      checkChildren(cluster.nodes.length, 'cluster', guard);
      for (const child of cluster.nodes) enqueue(child);
    }
    const sequence = g.sequences.get(node);
    if (sequence !== undefined) {
      checkChildren(sequence.nodes.length, 'sequence', guard);
      for (const child of sequence.nodes) enqueue(child);
    }
  }
}

/** The clusters (Go walks its map, in a random order) and the herd records of the nodes. */
function captureClustersAndHerds(
  g: Graph,
  guard: OptimizationWorkGuard,
  snapshot: OptimizerMutationSnapshot
): void {
  for (const cluster of g.clusters.values()) {
    guard.step();
    if (snapshot.seenClusters.has(cluster)) continue;
    snapshot.seenClusters.add(cluster);
    snapshot.clusters.push({
      cluster,
      arrangement: cluster.arrangement,
      desired: cluster.desiredArrangement,
      padding: cluster.padding,
    });
  }
  for (const nodeSnapshot of snapshot.nodes) {
    guard.step();
    const herd = nodeSnapshot.node.herdAssignment;
    if (herd === undefined || snapshot.seenHerds.has(herd)) continue;
    snapshot.seenHerds.add(herd);
    snapshot.herds.push({ herd, value: { ...herd } });
  }
}

/**
 * Go's `captureOptimizerMutationStateInto`: fills `snapshot` with the graph's state. One step per
 * edge-length cache entry, per node visit, per cluster and per captured node's herd check.
 */
export function captureOptimizerMutationStateInto(
  g: Graph | undefined,
  guard: OptimizationWorkGuard,
  snapshot: OptimizerMutationSnapshot
): OptimizerMutationSnapshot {
  snapshot.release();
  if (g === undefined) throw new Error(`TALA ${guard.location} requires a graph`);
  checkTopology(g, guard);
  const cacheEntries = edgeLengthCacheEntries(g);
  if (cacheEntries > MAX_TOPOLOGY_REFERENCES) {
    throw new Error(
      `TALA ${guard.location} edge-length cache entries exceed limit ${MAX_TOPOLOGY_REFERENCES}`
    );
  }
  for (let i = 0; i < cacheEntries; i++) guard.step();
  snapshot.costSnapshot = snapshotPlacementCosts(g);
  captureNodes(g, guard, snapshot);
  captureClustersAndHerds(g, guard, snapshot);
  return snapshot;
}
