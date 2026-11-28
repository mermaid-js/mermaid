// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/node.go (d2 411e9ce52):
// `Nodes.bounds` (exported as `Nodes.BoundingBox`) with `boundingBoxValues` and
// `modifierElementAdjustments`.
//
// What is missing, as in `bounds.ts`: Go's node extent also covers a label or icon placed
// outside the node (`LabelTopLeft`, `OutsideIconReserve`). #1478 adds those parts with its
// label geometry, in `nodeBoundingBoxValues`. Until then the extent of a node with an outside
// label is smaller than Go's. Placement scoring uses this only for the distance between two
// tables that face no side (`distanceBetweenTableColumns`), which no Mermaid graph has.

import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { round } from '../go-math/index.ts';
import { MULTIPLE_OFFSET, THREE_D_OFFSET } from './geometry-policy.ts';
import type { Node } from './node.ts';

/** Go's `(*Node).modifierElementAdjustments`: the room a 3D or multiple node's extra faces take. */
export function modifierElementAdjustments(node: Node): { dx: number; dy: number } {
  if (node.is3D) {
    return {
      dx: THREE_D_OFFSET,
      dy: node.shape.type === 'Hexagon' ? THREE_D_OFFSET / 2 : THREE_D_OFFSET,
    };
  }
  if (node.isMultiple) return { dx: MULTIPLE_OFFSET, dy: MULTIPLE_OFFSET };
  return { dx: 0, dy: 0 };
}

/**
 * Go's `(*Node).boundingBoxValues`: the corners of the node with its loop offsets and
 * modifier faces. The node has a position.
 */
export function nodeBoundingBoxValues(
  node: Node,
  roundDimensions: boolean
): { tl: Point; br: Point } {
  const topLeft = node.topLeft as Point;
  const tl = newPoint(topLeft.x, topLeft.y);
  const br = newPoint(tl.x + node.width, tl.y + node.height);
  if (roundDimensions) {
    br.x = round(br.x);
    br.y = round(br.y);
  }
  const { dx, dy } = modifierElementAdjustments(node);
  if (dx !== 0 || dy !== 0) {
    tl.y -= dy;
    br.x += dx;
  }
  const offsets = node.loopOffsets;
  tl.x -= offsets?.get(Orientation.Left) ?? 0;
  tl.y -= offsets?.get(Orientation.Top) ?? 0;
  br.x += offsets?.get(Orientation.Right) ?? 0;
  br.y += offsets?.get(Orientation.Bottom) ?? 0;
  return { tl, br };
}

/**
 * Go's `Nodes.BoundingBox`: the corners of the nodes' extent, or Go's inverted infinite box
 * for no nodes. `undefined` when a node has no position.
 */
export function nodesBoundingBox(nodes: readonly Node[]): { tl: Point; br: Point } | undefined {
  if (nodes.length === 0) {
    return { tl: newPoint(-Infinity, -Infinity), br: newPoint(Infinity, Infinity) };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of nodes) {
    if (node.topLeft === undefined) return undefined;
    const { tl, br } = nodeBoundingBoxValues(node, true);
    minX = Math.min(minX, tl.x);
    minY = Math.min(minY, tl.y);
    maxX = Math.max(maxX, br.x);
    maxY = Math.max(maxY, br.y);
  }
  return { tl: newPoint(minX, minY), br: newPoint(maxX, maxY) };
}
