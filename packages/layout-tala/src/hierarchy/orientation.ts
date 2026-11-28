// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/orientation.go (d2 411e9ce52):
// `IsHorizontal`. Ranking and placing a hierarchy come with #1468.

import { isHorizontalOrientation } from '../geo/orientation.ts';
import { containerDirection, isTable } from '../layoutgraph/node-routing.ts';
import type { Node } from '../layoutgraph/node.ts';

/**
 * Go's `hierarchy.IsHorizontal`: a hierarchy of `nodes` runs left to right (or right to left)
 * when its first node's container runs so, or when any node is a table.
 */
export function isHorizontalHierarchy(nodes: readonly (Node | undefined)[]): boolean {
  if (nodes.length === 0) return false;
  if (isHorizontalOrientation(containerDirection(nodes[0] as Node))) return true;
  return nodes.some((node) => node !== undefined && isTable(node));
}
