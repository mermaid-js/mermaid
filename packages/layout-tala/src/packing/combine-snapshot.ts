// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/combine_snapshot.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/combine_snapshot.go (d2 411e9ce52):
// `combineNodePositionSnapshot`, `restoreCombineNodePositions` and
// `snapshotCombineNodePositions`.

import type { Point } from '../geo/point.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { isContainerNode } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { MAX_ENGINE_NODES, MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import { packingSnapshotPointer } from './snapshot.ts';
import type { PackingPointerSnapshot } from './snapshot.ts';

/** Go's `combineNodePositionSnapshot`. */
export interface CombineNodePositionSnapshot {
  node: Node;
  topLeft: PackingPointerSnapshot<Point>;
}

/** Go's `restoreCombineNodePositions`. */
export function restoreCombineNodePositions(
  snapshots: readonly CombineNodePositionSnapshot[]
): void {
  for (const snapshot of snapshots) snapshot.node.topLeft = snapshot.topLeft.restore();
}

/** Go's `pendingNode`. */
interface PendingNode {
  node: Node;
  graph: Graph | undefined;
}

/** The children `snapshotCombineNodePositions` visits after `node`, in Go's order. */
function childrenOf(node: Node, graph: Graph): Node[][] {
  const lists: Node[][] = [];
  if (isContainerNode(node)) lists.push(graph.containers.get(node) ?? []);
  if (node.isClusterVessel) {
    const cluster = graph.clusters.get(node);
    if (cluster !== undefined) lists.push(cluster.nodes);
  }
  const sequence = graph.sequences.get(node);
  if (sequence !== undefined) lists.push(sequence.nodes);
  return lists;
}

/**
 * Go's `snapshotCombineNodePositions`: every position `CombineSubgraphs` can move, each point
 * kept as the same object.
 */
export function snapshotCombineNodePositions(
  ctx: RunContext,
  nodes: readonly (Node | undefined)[]
): CombineNodePositionSnapshot[] {
  const guard = new WorkGuard(
    'CombineSubgraphs',
    MAX_ENGINE_WORK_UNITS,
    ctx.renderBudget ?? nodes.find((n) => n?.graph?.renderBudget !== undefined)?.graph?.renderBudget
  );
  const seen = new Set<Node>();
  const snapshots: CombineNodePositionSnapshot[] = [];
  const queue: PendingNode[] = [];
  const enqueue = (node: Node | undefined, graph: Graph | undefined): void => {
    if (node === undefined) return;
    if (seen.has(node)) return;
    if (seen.size >= MAX_ENGINE_NODES) {
      throw new Error(`TALA CombineSubgraphs unique node count exceeds limit ${MAX_ENGINE_NODES}`);
    }
    guard.step();
    seen.add(node);
    snapshots.push({ node, topLeft: packingSnapshotPointer(node.topLeft) });
    queue.push({ node, graph });
  };
  for (const node of nodes) {
    if (node !== undefined) enqueue(node, node.graph);
  }
  // The queue grows while it is walked, as Go's indexed loop walks it.
  for (const current of queue) {
    if (current.graph === undefined) continue;
    for (const children of childrenOf(current.node, current.graph)) {
      for (const child of children) enqueue(child, current.graph);
    }
  }
  return snapshots;
}
