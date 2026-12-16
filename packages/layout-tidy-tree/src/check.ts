// Input validation for LayoutGraph, matching Core's `checkGraph` and `checkLabelSizes`
// (Core's internal `check.ts` is not publicly exported).
import type { LayoutEdge, LayoutGraph, LayoutGroup } from '@mermaid-js/core/layout';

function finiteNonNegative(value: number, what: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`layout: ${what} must be a finite number >= 0, got ${value}`);
  }
}

function checkGroup(group: LayoutGroup): void {
  for (const v of [
    group.padding.top,
    group.padding.right,
    group.padding.bottom,
    group.padding.left,
  ]) {
    finiteNonNegative(v, `padding of group '${group.id}'`);
  }
  if (group.title) {
    finiteNonNegative(group.title.width, `title width of group '${group.id}'`);
    finiteNonNegative(group.title.height, `title height of group '${group.id}'`);
  }
}

function checkEdgeSizes(edge: LayoutEdge): void {
  for (const size of [edge.label, edge.startLabel, edge.endLabel]) {
    if (!size) continue;
    finiteNonNegative(size.width, `label width of edge '${edge.id}'`);
    finiteNonNegative(size.height, `label height of edge '${edge.id}'`);
  }
  for (const [end, marker] of [
    ['start', edge.startMarker],
    ['end', edge.endMarker],
  ] as const) {
    if (!marker) continue;
    finiteNonNegative(marker.length, `${end} marker length of edge '${edge.id}'`);
    finiteNonNegative(marker.width, `${end} marker width of edge '${edge.id}'`);
  }
}

/** Validates a LayoutGraph before laying it out; throws Error or RangeError on the first fault. */
export function checkGraph(graph: LayoutGraph): Map<string, number> {
  const ids = new Set<string>();
  const nodeIndex = new Map<string, number>();

  graph.nodes.forEach((node, index) => {
    if (ids.has(node.id)) throw new Error(`layout: duplicate node id '${node.id}'`);
    ids.add(node.id);
    nodeIndex.set(node.id, index);
    finiteNonNegative(node.width, `width of node '${node.id}'`);
    finiteNonNegative(node.height, `height of node '${node.id}'`);
  });

  for (const group of graph.groups) {
    if (ids.has(group.id)) throw new Error(`layout: duplicate group id '${group.id}'`);
    ids.add(group.id);
    checkGroup(group);
  }

  const edgeIds = new Set<string>();
  for (const edge of graph.edges) {
    if (edgeIds.has(edge.id)) throw new Error(`layout: duplicate edge id '${edge.id}'`);
    edgeIds.add(edge.id);
    if (!ids.has(edge.source)) {
      throw new Error(`layout: edge '${edge.id}' has unknown source '${edge.source}'`);
    }
    if (!ids.has(edge.target)) {
      throw new Error(`layout: edge '${edge.id}' has unknown target '${edge.target}'`);
    }
    checkEdgeSizes(edge);
  }

  finiteNonNegative(graph.spacing.node, 'spacing.node');
  finiteNonNegative(graph.spacing.rank, 'spacing.rank');
  finiteNonNegative(graph.spacing.edge, 'spacing.edge');
  finiteNonNegative(graph.diagramPadding ?? 0, 'diagramPadding');
  if (graph.headRoom !== undefined) finiteNonNegative(graph.headRoom, 'headRoom');

  return nodeIndex;
}
