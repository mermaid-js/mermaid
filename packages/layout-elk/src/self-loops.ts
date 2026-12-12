import { pxProfile, type Dir, type LayoutGraph } from '@mermaid-js/core/layout';
import type { ElkNode } from 'elkjs/lib/elk-api.js';

/** The corner margin ELK reserves on either end of a side. */
export const PORT_MARGIN = 12;

/**
 * ELK stacks automatic self-loops on one side. The nearest enclosing loop spans at least
 * three port intervals, so leave room there for a label and clearance on both ends.
 */
function reserveLoopLabelSpan(
  node: ElkNode,
  shape: string | undefined,
  loops: LayoutGraph['edges'],
  direction: Dir,
  gap: number
): void {
  if (loops.length < 2 || node.layoutOptions?.['elk.portConstraints']) return;
  const horizontal = direction === 'LR' || direction === 'RL';
  const dimension = horizontal ? 'width' : 'height';
  const label = loops.reduce((max, edge) => Math.max(max, edge.label?.[dimension] ?? 0), 0);
  if (label === 0) return;
  const interval = (label + 2 * gap) / 3;
  // Two ports per loop, spread evenly between the corner margins.
  const span = 2 * PORT_MARGIN + (2 * loops.length - 1) * interval;
  // Both circles draw their outer ring from the width. Give ELK the same square for routing.
  if (shape === 'circle' || shape === 'dbl-circ') {
    const diameter = Math.max(node.width!, node.height!, span);
    node.width = diameter;
    node.height = diameter;
  } else node[dimension] = Math.max(node[dimension]!, span);
}

/**
 * Self-loops under ELK layered (D719). ELK runs a loop 10 out from its node (its
 * `spacing.nodeSelfLoop`), less than an ER mark takes, so each node or group with a self-loop
 * gets the graph's `loop` there, and `loopGap` between the loop and its label, as `layered`
 * draws them (D77). ELK reads both from the node's individual spacing, whose entries it splits
 * on `;,;`. Its loop ends sit on the sides across the flow, which are `north` and `south` in
 * ELK's own frame whatever the direction; `JUSTIFIED` spreads them to the corner margins
 * (`PORT_MARGIN`) rather than a third of the side apart, so a mark at each end has room.
 * Nodes with no self-loop, and the algorithms other than layered, are left as they are.
 */
export function loopRoom(
  graph: LayoutGraph,
  nodes: Map<string, ElkNode>,
  layered: boolean,
  directionOf: (id: string) => Dir
): void {
  if (!layered) return;
  const { loop, loopGap } = graph.metrics ?? pxProfile.engine;
  const looped = new Map<string, LayoutGraph['edges']>();
  for (const edge of graph.edges) {
    if (edge.source !== edge.target) continue;
    const loops = looped.get(edge.source);
    if (loops) loops.push(edge);
    else looped.set(edge.source, [edge]);
  }
  if (looped.size === 0) return;
  for (const { id, shape } of graph.nodes) {
    const loops = looped.get(id);
    if (loops) reserveLoopLabelSpan(nodes.get(id)!, shape, loops, directionOf(id), loopGap);
  }
  for (const id of looped.keys()) {
    const n = nodes.get(id)!;
    n.layoutOptions = {
      ...n.layoutOptions,
      'elk.spacing.individual': `spacing.nodeSelfLoop:${loop};,;spacing.edgeLabel:${loopGap}`,
      'elk.portAlignment.north': 'JUSTIFIED',
      'elk.portAlignment.south': 'JUSTIFIED',
    };
  }
}
