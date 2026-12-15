// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph (d2 411e9ce52): the costs a graph
// keeps for scoring. From graph.go: `turnCostValue`, `nonCenterPortCostValue`,
// `crossingCostValue`, `resetTurnCost`, `maxEdgeLength` and `isSequence`; from
// routing_access.go: `RoutingCostState`, `RoutingCosts` and `RestoreRoutingCosts`; from
// placement_cost.go: the edge-length cache and `PlacementCostSnapshot`; from placement_access.go:
// `HalveTurnCost`. `ResetPlacementCosts` is in `graph.ts`.
//
// Go guards the three costs with a mutex. One run owns its graph here (seeds run one after
// another), so the guard is gone.

import {
  CENTER_PORT_MULTIPLIER,
  CONNECTED_NODE_GAP,
  CROSSING_COST_WEIGHT,
  TURN_PENALTY_MULTIPLIER,
} from './geometry-policy.ts';
import type { Graph } from './graph.ts';
import { adjacent, distanceTo } from './node-geometry.ts';
import type { Node } from './node.ts';

/** Go's `layoutgraph.RoutingCostState`: the cached routing costs a stage restores on failure. */
export interface RoutingCostState {
  crossing: number;
  turn: number;
  nonCenterPort: number;
}

/** Go's `(*Graph).RoutingCosts`. */
export function routingCosts(graph: Graph): RoutingCostState {
  return {
    crossing: graph.crossingCost,
    turn: graph.turnCost,
    nonCenterPort: graph.nonCenterPortCost,
  };
}

/** Go's `(*Graph).RestoreRoutingCosts`. */
export function restoreRoutingCosts(graph: Graph, state: RoutingCostState): void {
  graph.crossingCost = state.crossing;
  graph.turnCost = state.turn;
  graph.nonCenterPortCost = state.nonCenterPort;
}

/** Go's `(*Graph).isSequence` (exported as `IsSequenceVessel`). */
export function isSequenceVessel(graph: Graph, node: Node | undefined): boolean {
  return node !== undefined && graph.sequences.has(node);
}

/**
 * Go's `(*Graph).maxEdgeLength`: the longest distance between two connected, positioned nodes
 * (at least the connected node gap), or 0 when no edge has both ends placed.
 */
function maxEdgeLength(graph: Graph): number {
  let hasLength = false;
  let maxLength = CONNECTED_NODE_GAP;
  for (const node of graph.nodes) {
    if (node.topLeft === undefined) continue;
    for (const edge of node.edges) {
      const adj = adjacent(node, edge);
      if (adj.topLeft === undefined) continue;
      hasLength = true;
      maxLength = Math.max(maxLength, distanceTo(node, adj, true));
    }
  }
  return hasLength ? maxLength : 0;
}

/**
 * Go's `(*Graph).TurnCost`: the cost of one turn. It is derived from the geometry on first use
 * and kept until the next reset.
 */
export function graphTurnCost(graph: Graph): number {
  if (graph.turnCost !== 0) return graph.turnCost;
  const cost = TURN_PENALTY_MULTIPLIER * graph.edges.length * maxEdgeLength(graph);
  graph.turnCost = cost;
  return cost;
}

/** Go's `(*Graph).HalveTurnCost`. */
export function halveTurnCost(graph: Graph): void {
  graph.turnCost /= 2;
}

/** Go's `(*Graph).ResetTurnCost`. */
export function resetTurnCost(graph: Graph): void {
  graph.turnCost = 0;
}

/** Go's `(*Graph).NonCenterPortCost`: derived on first use and kept until the next reset. */
export function graphNonCenterPortCost(graph: Graph): number {
  if (graph.nonCenterPortCost !== 0) return graph.nonCenterPortCost;
  if (graph.edges.length === 0) return 0;
  let cost = CENTER_PORT_MULTIPLIER * graph.edges.length * maxEdgeLength(graph);

  // For certain diagrams the cost above can be smaller than the distance between ports, and
  // then edge routing does not prefer center ports as expected. The routine below estimates
  // another cost from the smallest node size.
  let minSize = Infinity;
  for (const node of graph.nodes) {
    if (node.isContainer) continue;
    minSize = Math.min(minSize, node.height);
    minSize = Math.min(minSize, node.width);
  }
  if (minSize !== Infinity) cost = Math.max(cost, minSize / 3);
  graph.nonCenterPortCost = cost;
  return cost;
}

/** Go's `(*Graph).CrossingCost`: derived on first use and kept until the next reset. */
export function graphCrossingCost(graph: Graph): number {
  if (graph.crossingCost !== 0) return graph.crossingCost;
  // c * (m * l_max)
  const cost = CROSSING_COST_WEIGHT * graph.edges.length * maxEdgeLength(graph);
  graph.crossingCost = cost;
  return cost;
}

/** Go's `(*Graph).LookupEdgeLengthCost`: one entry of the graph's placement cache. */
export function lookupEdgeLengthCost(graph: Graph, state: bigint): number | undefined {
  return graph.edgeLengthCache.get(state);
}

/** Go's `(*Graph).StoreEdgeLengthCost`. */
export function storeEdgeLengthCost(graph: Graph, state: bigint, cost: number): void {
  graph.edgeLengthCache.set(state, cost);
}

/** Go's `(*Graph).EdgeLengthCacheEntries`. */
export function edgeLengthCacheEntries(graph: Graph): number {
  return graph.edgeLengthCache.size;
}

/**
 * Go's `PlacementCostSnapshot`: a copy of the graph's scoring state, to roll back a rejected
 * optimizer candidate. `cacheRef` is the cache map the graph had; `restore` puts the copy back
 * into that same map.
 */
export interface PlacementCostSnapshot {
  graph: Graph;
  cacheRef: Map<bigint, number>;
  cache: Map<bigint, number>;
  crossingCost: number;
  turnCost: number;
  nonCenterPortCost: number;
}

/** Go's `(*Graph).SnapshotPlacementCosts`. */
export function snapshotPlacementCosts(graph: Graph): PlacementCostSnapshot {
  return {
    graph,
    cacheRef: graph.edgeLengthCache,
    cache: new Map(graph.edgeLengthCache),
    crossingCost: graph.crossingCost,
    turnCost: graph.turnCost,
    nonCenterPortCost: graph.nonCenterPortCost,
  };
}

/** Go's `(*PlacementCostSnapshot).Restore`. */
export function restorePlacementCosts(snapshot: PlacementCostSnapshot | undefined): void {
  if (snapshot === undefined) return;
  snapshot.cacheRef.clear();
  for (const [key, value] of snapshot.cache) snapshot.cacheRef.set(key, value);
  snapshot.graph.edgeLengthCache = snapshot.cacheRef;
  snapshot.graph.crossingCost = snapshot.crossingCost;
  snapshot.graph.turnCost = snapshot.turnCost;
  snapshot.graph.nonCenterPortCost = snapshot.nonCenterPortCost;
}
