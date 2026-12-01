// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/node_graph_ownership.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/node_graph_ownership.go
// (d2 411e9ce52): `NodeGraphOwnershipSnapshot` and `SnapshotNodeGraphOwnership`.

import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import type { Graph } from './graph.ts';
import type { Node } from './node.ts';
import { collectRuntimeObjects } from './transaction-snapshot.ts';

const NODE_GRAPH_OWNERSHIP_SNAPSHOT_LOCATION = 'NodeGraphOwnershipSnapshot';

/** Go's `NodeGraphOwnershipSnapshot`: each reachable node with the graph that owned it. */
export interface NodeGraphOwnershipSnapshot {
  owners: { node: Node; graph: Graph | undefined }[];
}

/** Go's `(NodeGraphOwnershipSnapshot).Restore`: gives every node back its graph. */
export function restoreNodeGraphOwnership(snapshot: NodeGraphOwnershipSnapshot): void {
  for (const owner of snapshot.owners) owner.node.graph = owner.graph;
}

/**
 * Go's `SnapshotNodeGraphOwnership`: the owner of every node the graph's runtime topology
 * reaches (grouping, trees, nears, hubs and hierarchies included). It changes nothing. Go's
 * own guard of `MaxEngineWorkUnits`, one unit per reference and one per node captured.
 */
export function snapshotNodeGraphOwnership(graph: Graph): NodeGraphOwnershipSnapshot {
  const guard = new WorkGuard(
    NODE_GRAPH_OWNERSHIP_SNAPSHOT_LOCATION,
    MAX_ENGINE_WORK_UNITS,
    graph.renderBudget
  );
  const objects = collectRuntimeObjects(graph, guard, 'ownership runtime');
  const owners: NodeGraphOwnershipSnapshot['owners'] = [];
  for (const node of objects.nodes) {
    guard.step();
    owners.push({ node, graph: node.graph });
  }
  return { owners };
}
