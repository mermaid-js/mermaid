// The title's room for a group whose title is at the bottom (D897).

import type { LayoutGraph } from './types.ts';

/**
 * The graph as the engines take it: a group whose title is at the bottom has its top and bottom
 * padding swapped, so that its title's room, which a diagram sets in `padding.top`, is below the
 * content. This is the one place that swaps. It returns a copy and never changes the input,
 * so a graph can be laid out again; a group with no bottom title is shared with the input.
 */
export function withTitleRoom(graph: LayoutGraph): LayoutGraph {
  const groups = graph.groups.map((g) => {
    const p = g.padding;
    return g.titlePosition?.startsWith('b')
      ? { ...g, padding: { ...p, top: p.bottom, bottom: p.top } }
      : g;
  });
  return { ...graph, groups };
}
