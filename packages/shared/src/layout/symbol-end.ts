/**
 * `@mermaid-js/shared/layout/symbol-end`: an edge end on a node drawn at a fixed size in a box a
 * layout grew (D785). A use case actor is a glyph and its name; TALA ends a route on the grown
 * box's side, and the end is taken straight toward the node's centre to the outline of the node
 * as drawn. Flowchart does the same for its symbols with `towardCentre` itself.
 */
import { towardCentre } from '../shapes/kit.ts';

/**
 * `p`, an end on the side of a box a layout grew, taken straight toward the node's centre to the
 * outline of the node as it is drawn (a symbol or a glyph of a fixed size): where TALA put the
 * end on the grown side, the drawing is not there (D785). `at` is the box's centre.
 */
export function endOnOutline<P extends { x: number; y: number }>(
  p: P,
  at: { x: number; y: number },
  polygons: readonly number[][]
): P {
  const local = { x: p.x - at.x, y: p.y - at.y };
  const s = towardCentre(local, polygons);
  return { ...p, x: p.x - s * local.x, y: p.y - s * local.y };
}

/** A `width` × `height` rectangle about the centre, as a polygon for {@link towardCentre}. */
export const rectPolygon = (width: number, height: number): number[][] => [
  [-width / 2, -height / 2, width / 2, -height / 2, width / 2, height / 2, -width / 2, height / 2],
];
