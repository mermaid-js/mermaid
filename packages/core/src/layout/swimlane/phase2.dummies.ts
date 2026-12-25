// Ported from v12 `swimlanes/phase2.dummies.ts` at upstream `c9b12739f` (D532).
import { byCodeUnit } from './compare.ts';
import type { Graph, Layering, Node, NodeId, EdgeRef } from './helpers.ts';
import { normalizeGraph } from './phase0.helpers.ts';

export function makeProperLayering(
  layering: Layering,
  gAcyclic: Graph
): { layering: Layering; graphWithDummies: Graph } {
  const g = normalizeGraph(gAcyclic);
  const { rankOf } = layering;
  const layers = layering.layers.map((l) => [...l]);
  const dummy = new Set<NodeId>(layering.dummy ? [...layering.dummy] : []);

  // Helper to create a dummy node at layer L
  let dummySeq = 0;
  const nodeById = new Map(g.nodeById);
  const addDummyAt = (L: number): NodeId => {
    // A `\0` keeps the id apart from every author id (v12: `placeholder-N`).
    const id: NodeId = `\0placeholder\0${dummySeq++}`;
    const dn: Node = { id, isGroup: false, isDummy: true, width: 0, height: 0 };
    nodeById.set(id, dn);
    dummy.add(id);
    // Ensure layers[L] exists
    while (layers.length <= L) {
      layers.push([]);
    }
    layers[L]!.push(id);
    rankOf[id] = L;
    return id;
  };

  // Sort edges deterministically to stabilize dummy creation order
  const edgesSorted = [...g.edges].sort((a, b) => {
    if (a.id !== b.id) {
      return byCodeUnit(a.id, b.id);
    }
    return a.src === b.src ? byCodeUnit(a.dst, b.dst) : byCodeUnit(a.src, b.src);
  });

  const newEdges: EdgeRef[] = [];
  for (const e of edgesSorted) {
    const rU = rankOf[e.src] ?? 0;
    const rV = rankOf[e.dst] ?? 0;
    if (rV - rU <= 1) {
      newEdges.push(e);
      continue;
    }
    // Need to insert dummies on intermediate layers rU+1..rV-1
    let prev = e.src;
    for (let L = rU + 1, k = 0; L < rV; L++, k++) {
      const d = addDummyAt(L);
      // chain prev -> d
      newEdges.push({ id: `${e.id}#${k}`, src: prev, dst: d, weight: e.weight, ref: e.ref });
      prev = d;
    }
    // last dummy (or src if no dummies) -> dst
    const lastIndex = rV - rU - 2; // -2 because we added k from 0..(rV-rU-2)
    newEdges.push({
      id: `${e.id}#${Math.max(lastIndex + 1, 0)}`,
      src: prev,
      dst: e.dst,
      weight: e.weight,
      ref: e.ref,
    });
  }

  // Build new nodes list (preserve original order, then dummies by creation order)
  const original = new Set(g.nodes);
  const nodes = [...g.nodes, ...[...dummy].filter((id) => !original.has(id))];
  const graphWithDummies: Graph = { nodes, edges: newEdges, layout: g.layout, nodeById };

  return { layering: { layers, rankOf, dummy }, graphWithDummies };
}
