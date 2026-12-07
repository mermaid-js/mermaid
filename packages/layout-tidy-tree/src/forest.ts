// Spanning forest construction in source order (D285): first incoming edge wins, cycles break at
// their earliest node in source order, and remaining nodes become roots.
import type { LayoutGraph } from '@mermaid-js/core/layout';

/** Spanning forest extracted from a LayoutGraph. */
export interface Forest {
  /** Edge index of the chosen incoming tree edge per node, or -1 for roots. */
  readonly via: Int32Array;
  /** Parent node index per node, or -1 for roots. */
  readonly parent: Int32Array;
  /** Ordered child node indices per node. */
  readonly children: readonly (readonly number[])[];
  /** Root node indices in source order. */
  readonly roots: readonly number[];
}

function assignFirstParents(
  graph: LayoutGraph,
  nodeIndex: ReadonlyMap<string, number>
): { parent: Int32Array; via: Int32Array } {
  const count = graph.nodes.length;
  const parent = new Int32Array(count).fill(-1);
  const via = new Int32Array(count).fill(-1);

  for (let edgeIdx = 0; edgeIdx < graph.edges.length; edgeIdx++) {
    const edge = graph.edges[edgeIdx]!;
    const src = nodeIndex.get(edge.source);
    const dst = nodeIndex.get(edge.target);
    if (src === undefined || dst === undefined || src === dst) continue;
    if (via[dst] !== -1) continue;
    parent[dst] = src;
    via[dst] = edgeIdx;
  }
  return { parent, via };
}

/** Walks parent pointers from `start`; if a cycle is reached, cuts the lowest-index node on it. */
function detachCycleFrom(
  start: number,
  parent: Int32Array,
  via: Int32Array,
  visitMark: Int32Array,
  generation: number
): void {
  let cursor = start;
  while (cursor !== -1 && visitMark[cursor] === 0) {
    visitMark[cursor] = generation;
    cursor = parent[cursor]!;
  }
  if (cursor === -1 || visitMark[cursor] !== generation) return;

  let earliest = cursor;
  let member = parent[cursor]!;
  while (member !== cursor) {
    if (member < earliest) earliest = member;
    member = parent[member]!;
  }
  parent[earliest] = -1;
  via[earliest] = -1;
}

/** Builds a deterministic D285 spanning forest from `graph` in source order. */
export function buildForest(graph: LayoutGraph, nodeIndex: ReadonlyMap<string, number>): Forest {
  const count = graph.nodes.length;
  const { parent, via } = assignFirstParents(graph, nodeIndex);
  const visitMark = new Int32Array(count);

  for (let idx = 0; idx < count; idx++) {
    if (visitMark[idx] === 0) {
      detachCycleFrom(idx, parent, via, visitMark, idx + 1);
    }
  }

  const children: number[][] = Array.from({ length: count }, () => []);
  const childByEdge = new Int32Array(graph.edges.length).fill(-1);
  const roots: number[] = [];

  for (let idx = 0; idx < count; idx++) {
    const edgeIdx = via[idx]!;
    if (edgeIdx === -1) {
      roots.push(idx);
    } else {
      childByEdge[edgeIdx] = idx;
    }
  }
  for (const childIdx of childByEdge) {
    if (childIdx !== -1) {
      children[parent[childIdx]!]!.push(childIdx);
    }
  }
  return { via, parent, children, roots };
}
