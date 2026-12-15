// Fixed layering (#1426 prototype, not v12): the caller gives each node its layer, for a diagram
// whose columns are part of its meaning, such as an event model's frames in time order.
import type { Graph, Layering, NodeId } from './helpers.ts';
import { buildLayersFromRanks, normalizeGraph, topoSortIfAcyclic } from './phase0.helpers.ts';

// cspell:ignore topo

/**
 * Each node in `ranks` goes to that layer. A node without one (an edge label node the engine
 * added, for example) goes one layer past the highest of its predecessors, or to layer 0. Groups
 * get no layer. The caller keeps every edge pointing forward or within a layer; the engine's
 * cycle removal has run before.
 */
export function assignLayers_Fixed(
  gAcyclic: Graph,
  ranks: Readonly<Record<NodeId, number>>
): Layering {
  const g = normalizeGraph(gAcyclic);
  const order = topoSortIfAcyclic(g) ?? [...g.nodes].sort();
  const rankOf = Object.create(null) as Record<NodeId, number>;
  for (const v of order) {
    if (g.nodeById.get(v)?.isGroup) continue;
    const given = Object.hasOwn(ranks, v) ? ranks[v] : undefined;
    if (given !== undefined) {
      rankOf[v] = given;
      continue;
    }
    let base = 0;
    for (const e of g.edges) if (e.dst === v) base = Math.max(base, (rankOf[e.src] ?? -1) + 1);
    rankOf[v] = base;
  }
  return {
    layers: buildLayersFromRanks(g, order, rankOf, { skipGroups: true }),
    rankOf,
    dummy: new Set(),
  };
}
