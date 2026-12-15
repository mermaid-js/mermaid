// The title's room for a group whose title is at the bottom (D899), and the room above a title at
// the top (D936).

import type { LayoutGraph, LayoutGroup } from './types.ts';

/**
 * The graph as the engines take it: a group whose title is at the bottom has its top and bottom
 * padding swapped, so that its title's room, which a diagram sets in `padding.top`, is below the
 * content. A group with a `titleRoom` loses it: a title at the top (or with no position) gets
 * that much taller, one at the bottom keeps its height. This is the one place that does both. It
 * returns a copy and never changes the input, so a graph can be laid out again; a group with
 * neither is shared with the input.
 */
export function withTitleRoom(graph: LayoutGraph): LayoutGraph {
  return { ...graph, groups: graph.groups.map(engineGroup) };
}

function engineGroup(group: LayoutGroup): LayoutGroup {
  const bottom = group.titlePosition?.startsWith('b') === true;
  if (!bottom && group.titleRoom === undefined) return group;
  const { titleRoom, ...g } = group;
  const p = g.padding;
  if (bottom) g.padding = { ...p, top: p.bottom, bottom: p.top };
  else if (g.title && titleRoom) g.title = { ...g.title, height: g.title.height + titleRoom };
  return g;
}
