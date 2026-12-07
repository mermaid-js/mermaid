// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/proximity/hubs.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/proximity/hubs.go (d2 411e9ce52): `AddHubs`.
//
// Go first calls `layoutgraph.Validate(ctx, "AddHubs", graph)`, the engine's topology preflight
// (topology_preflight.go), which #1479 ports. It changes nothing on a valid graph.

import type { Graph } from '../layoutgraph/graph.ts';
import { adjacent } from '../layoutgraph/node-geometry.ts';
import { owningContainer } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import { validate } from '../layoutgraph/topology-preflight.ts';

/**
 * Go's `AddHubs`: the nodes that have both a leaf spoke and another connection within the same
 * containing layout group, each with its spokes. The graph's hubs change only when the whole
 * scan fits the work limit.
 */
export function addHubs(graph: Graph): void {
  validate('AddHubs', graph);
  const guard = new WorkGuard('AddHubs', MAX_ENGINE_WORK_UNITS, graph.renderBudget);
  const hubs = new Map<Node, Node[]>();
  for (const node of graph.nodes) {
    guard.step();
    let hasConnected = false;
    const spokes: Node[] = [];
    for (const edge of node.edges) {
      guard.step();
      const other = adjacent(node, edge);
      if (owningContainer(other) !== owningContainer(node)) continue;
      if (other.edges.length === 1) spokes.push(other);
      else hasConnected = true;
    }
    if (hasConnected && spokes.length > 0) hubs.set(node, spokes);
  }
  graph.hubs = hubs;
}
