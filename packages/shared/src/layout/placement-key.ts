/**
 * `@mermaid-js/shared/layout/placement-key`: the id `grid.placements` names a layout node or group
 * by, for a diagram whose layout ids are not the ids its author writes (D871): a class `Foo` is the
 * layout node `c:Foo`. The `grid` engine reads the map; this only says which key is whose.
 */
import type { LayoutGraph, LayoutPlacement } from '@mermaid-js/core/layout';

/**
 * `graph` with `placement.key` set on every node and group whose authored id `keyOf` gives and
 * differs from its layout id, when `grid` lays it out (`config.layout`); otherwise `graph` as it
 * is. Items with the same key take the map's array entries in graph order, so a diagram lists
 * repeated ids (mindmap) in source order.
 */
export function withPlacementKeys(
  graph: LayoutGraph,
  config: object,
  keyOf: (id: string) => string | undefined
): LayoutGraph {
  if ((config as { layout?: unknown }).layout !== 'grid') return graph;
  const keyed = <T extends { id: string; placement?: LayoutPlacement }>(item: T): T => {
    const key = keyOf(item.id);
    return key === undefined || key === item.id
      ? item
      : { ...item, placement: { ...item.placement, key } };
  };
  return { ...graph, nodes: graph.nodes.map(keyed), groups: graph.groups.map(keyed) };
}
