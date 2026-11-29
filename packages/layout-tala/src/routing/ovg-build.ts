// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg.go (d2 411e9ce52): the OVG build,
// `buildOVGFromGraph`, `buildOVGFromGraphWithLimits`, `buildOVGFromGraphWithGuard` and
// `buildOVGFromGraphWithGuardSteps`. This is the entry the routing stage calls for each
// subgraph (#1476); each step is in the file named in its import.

import type { Graph } from '../layoutgraph/graph.ts';
import type { Hierarchy } from '../layoutgraph/hierarchy.ts';
import type { Node } from '../layoutgraph/node.ts';
import { addCornerNodes, addNewBoundaryLayers } from './ovg-boundaries.ts';
import { newBuildOVG, removeIsolatedNodes } from './ovg.ts';
import type { OVG } from './ovg.ts';
import {
  connectNodes,
  flagNodesNearPorts,
  mapNodesToContainer,
  mergeNonPorts,
  mergePorts,
} from './ovg-connect.ts';
import { addEdgesNodes, addTreeNodes, addTunnels } from './ovg-edge-points.ts';
import { addPortConnectionNodesAtBoundaries } from './ovg-fastpath-loops.ts';
import { newOVGForHierarchy, routingHierarchies } from './ovg-hierarchy.ts';
import { addNodesIntersections, addPorts, connectPortsToCenter } from './ovg-points.ts';
import { checkedOVGSliceCapacity, defaultOVGBuildLimits, OVGBuildGuard } from './ovg-resource.ts';
import type { OVGBuildLimits } from './ovg-resource.ts';
import type { WorkBudget } from './work.ts';

/**
 * Go's `buildOVGFromGraph`: the OVG of `graph`, routing round `nearbyNodes` too (nodes of
 * other subgraphs inside this one's bounds), with the default limits. `aggregate` is the
 * routing stage's guard, which Go finds in the context; a build alone has none.
 */
export function buildOVGFromGraph(
  graph: Graph,
  nearbyNodes: readonly Node[] = [],
  aggregate?: WorkBudget
): OVG {
  return buildOVGFromGraphWithLimits(graph, nearbyNodes, defaultOVGBuildLimits(), aggregate);
}

/** Go's `buildOVGFromGraphWithLimits`. */
export function buildOVGFromGraphWithLimits(
  graph: Graph,
  nearbyNodes: readonly Node[],
  limits: OVGBuildLimits,
  aggregate?: WorkBudget
): OVG {
  return buildOVGFromGraphWithGuard(graph, nearbyNodes, new OVGBuildGuard(limits, aggregate));
}

/**
 * Go's `buildOVGFromGraphWithGuard`. The routing stage passes one guard to the builds of all
 * its subgraphs, so their counts are the stage's.
 */
export function buildOVGFromGraphWithGuard(
  graph: Graph,
  nearbyNodes: readonly Node[],
  guard: OVGBuildGuard
): OVG {
  const orthogonalNodes: Node[] = [];
  checkedOVGSliceCapacity(graph.nodes.length, nearbyNodes.length);
  orthogonalNodes.push(...nearbyNodes);
  const hierarchies = routingHierarchies(graph, guard);
  const hierarchyOVGs: OVG[] = [];
  const seenHierarchies = new Set<Hierarchy>();
  for (const n of graph.nodes) {
    guard.step();
    const group = hierarchies.get(n);
    if (group === undefined) {
      orthogonalNodes.push(n);
    } else if (!seenHierarchies.has(group)) {
      seenHierarchies.add(group);
      hierarchyOVGs.push(newOVGForHierarchy(graph, group, guard));
    }
  }
  const ovg = newBuildOVG(orthogonalNodes, guard);
  addPorts(ovg, graph, guard);
  for (const hOVG of hierarchyOVGs) {
    guard.step();
    mergePorts(ovg, hOVG, guard);
  }
  addNodesIntersections(ovg, graph, guard);
  for (const hOVG of hierarchyOVGs) {
    guard.step();
    mergeNonPorts(ovg, hOVG, guard);
  }
  addRoutingPoints(ovg, graph, hierarchies, guard);
  connectNodes(ovg, graph, guard);
  connectPortsToCenter(ovg, guard);
  removeIsolatedNodes(ovg, guard);
  mapNodesToContainer(ovg, graph, guard);
  flagNodesNearPorts(ovg, guard);
  ovg.nodes.forEach((node, i) => {
    guard.step();
    node.index = i;
  });
  return ovg;
}

/** The points of edges, trees, the outer rings and tunnels, in Go's order. */
function addRoutingPoints(
  ovg: OVG,
  graph: Graph,
  hierarchies: ReadonlyMap<Node, Hierarchy>,
  guard: OVGBuildGuard
): void {
  addEdgesNodes(ovg, graph, hierarchies, guard);
  addTreeNodes(ovg, graph, guard);
  const { tl, br } = guard.tightBoundingBox(ovg.nodesInsideBoundingBox);
  addNewBoundaryLayers(ovg, graph, tl, br, guard);
  addPortConnectionNodesAtBoundaries(ovg, graph, tl, br, guard);
  addCornerNodes(ovg, graph, tl, br, guard);
  addTunnels(ovg, graph, guard);
}
