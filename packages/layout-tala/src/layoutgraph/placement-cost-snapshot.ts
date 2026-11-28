// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/placement_cost.go (d2 411e9ce52):
// `EdgeLengthCacheEntries`, `PlacementCostSnapshot`, `SnapshotPlacementCosts` and `Restore`.
// Go's mutex around the costs is gone: one run owns its graph.

import type { Graph } from './graph.ts';

/** Go's `PlacementCostSnapshot`: the graph's placement scoring state, to roll a stage back. */
export interface PlacementCostSnapshot {
  readonly graph: Graph;
  /** The cache map the graph had, and a copy of its entries. */
  readonly cacheRef: Map<bigint, number>;
  readonly cache: ReadonlyMap<bigint, number>;
  readonly crossingCost: number;
  readonly turnCost: number;
  readonly nonCenterPortCost: number;
}

/** Go's `(*Graph).EdgeLengthCacheEntries`. */
export function edgeLengthCacheEntries(graph: Graph): number {
  return graph.edgeLengthCache.size;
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

/** Go's `(*PlacementCostSnapshot).Restore`: the costs and the very cache map, refilled. */
export function restorePlacementCostSnapshot(snapshot: PlacementCostSnapshot): void {
  const { graph, cacheRef } = snapshot;
  cacheRef.clear();
  for (const [state, cost] of snapshot.cache) cacheRef.set(state, cost);
  graph.edgeLengthCache = cacheRef;
  graph.crossingCost = snapshot.crossingCost;
  graph.turnCost = snapshot.turnCost;
  graph.nonCenterPortCost = snapshot.nonCenterPortCost;
}
