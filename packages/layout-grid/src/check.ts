// Input validation for LayoutGraph, matching Core's graph checks
// (Core's internal `check.ts` is not publicly exported).
import type { LayoutEdge, LayoutGraph, LayoutGroup } from '@mermaid-js/core/layout';

function nonNegative(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`layout: ${label} must be a finite number >= 0, got ${value}`);
  }
}

function validateGroup(group: LayoutGroup): void {
  const { top, right, bottom, left } = group.padding;
  for (const side of [top, right, bottom, left])
    nonNegative(side, `padding of group '${group.id}'`);
  if (group.title) {
    nonNegative(group.title.width, `title width of group '${group.id}'`);
    nonNegative(group.title.height, `title height of group '${group.id}'`);
  }
}

function validateEdgeLabels(edge: LayoutEdge): void {
  for (const box of [edge.label, edge.startLabel, edge.endLabel]) {
    if (!box) continue;
    nonNegative(box.width, `label width of edge '${edge.id}'`);
    nonNegative(box.height, `label height of edge '${edge.id}'`);
  }
}

function validateEdges(edges: readonly LayoutEdge[], knownIds: ReadonlySet<string>): void {
  const edgeIds = new Set<string>();
  for (const edge of edges) {
    if (edgeIds.has(edge.id)) throw new Error(`layout: duplicate edge id '${edge.id}'`);
    edgeIds.add(edge.id);
    if (!knownIds.has(edge.source))
      throw new Error(`layout: edge '${edge.id}' has unknown source '${edge.source}'`);
    if (!knownIds.has(edge.target))
      throw new Error(`layout: edge '${edge.id}' has unknown target '${edge.target}'`);
    validateEdgeLabels(edge);
  }
}

/** Validates a LayoutGraph before grid layout; throws Error or RangeError on the first fault. */
export function checkGridGraph(graph: LayoutGraph): void {
  const seen = new Set<string>();
  const register = (id: string, kind: 'node' | 'group'): void => {
    if (seen.has(id)) throw new Error(`layout: duplicate ${kind} id '${id}'`);
    seen.add(id);
  };
  for (const node of graph.nodes) {
    register(node.id, 'node');
    nonNegative(node.width, `width of node '${node.id}'`);
    nonNegative(node.height, `height of node '${node.id}'`);
  }
  for (const group of graph.groups) {
    register(group.id, 'group');
    validateGroup(group);
  }
  validateEdges(graph.edges, seen);
  nonNegative(graph.spacing.node, 'spacing.node');
  nonNegative(graph.spacing.rank, 'spacing.rank');
  nonNegative(graph.spacing.edge, 'spacing.edge');
  nonNegative(graph.diagramPadding ?? 0, 'diagramPadding');
  if (graph.headRoom !== undefined) nonNegative(graph.headRoom, 'headRoom');
}
