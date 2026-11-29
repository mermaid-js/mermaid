// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/hierarchy_access.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/hierarchy_access.go and
// hierarchy.go (d2 411e9ce52): what the hierarchy package (#1468) asks of the layout graph and
// no other file has: `ForcesHierarchy`, `ReplaceEdgesUnchecked`, `UniformSpacing`,
// `HierarchyRankWeight` and `SetHierarchyRankWeight`. The rest of hierarchy_access.go wraps
// functions that live in their own files (`node-fit.ts`, `node-routing.ts`, `edge-arrows.ts`,
// `nodes-nears.ts` and the others), and `Hierarchy.Levels`, `ReplaceLevels` and
// `HierarchyLevel` are the record's `levels` map and `hierarchyLevel` of `node-routing.ts`.

import type { Edge } from './edge.ts';
import type { Graph } from './graph.ts';
import { addEdgeToNode } from './node.ts';
import type { Node, Spacing } from './node.ts';

/** Go's `(*Graph).ForcesHierarchy`: the diagram asks for layered placement in `container`. */
export function forcesHierarchy(g: Graph, container: Node | undefined): boolean {
  if (container === undefined) return g.isRootHierarchy;
  return container.forceHierarchy;
}

/**
 * Go's `(*Graph).ReplaceEdgesUnchecked`: the graph's edges become `edges`, and both ends'
 * incidence lists are rebuilt from them.
 */
export function replaceEdgesUnchecked(g: Graph, edges: Edge[]): void {
  for (const edge of g.edges) {
    edge.from.edges = [];
    edge.to.edges = [];
  }
  g.edges = edges;
  for (const edge of edges) {
    addEdgeToNode(edge.from, edge);
    addEdgeToNode(edge.to, edge);
  }
}

/** Go's `UniformSpacing`. */
export function uniformSpacing(value: number): Spacing {
  return { top: value, bottom: value, left: value, right: value };
}

/**
 * Go's `(*Edge).HierarchyRankWeight`: the number of authored edges a hierarchy DAG edge stands
 * for. An ordinary edge has weight 1.
 */
export function hierarchyRankWeight(edge: Edge | undefined): number {
  if (edge?.hierarchyRankWeightSet !== true) return 1;
  return edge.hierarchyRankWeight;
}

/** Go's `(*Edge).SetHierarchyRankWeight`. */
export function setHierarchyRankWeight(edge: Edge, weight: number): void {
  edge.hierarchyRankWeight = weight;
  edge.hierarchyRankWeightSet = true;
}
