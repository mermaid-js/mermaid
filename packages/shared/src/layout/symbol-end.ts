/**
 * `@mermaid-js/shared/layout/symbol-end`: an edge end on a node drawn at a fixed size in a box a
 * layout grew (D785). A use case actor is a glyph and its name; TALA ends a route on the grown
 * box's side, and the end is taken straight toward the node's centre to the outline of the node
 * as drawn. Flowchart does the same for its symbols with `towardCentre` itself (in `shapes/kit`).
 */
import type { LayoutModel, LayoutModelEdge, LayoutModelNode } from '@mermaid-js/core/layout';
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

/**
 * The model with each edge end on a node that `symbolOf` gives an outline for (the node drawn at
 * a fixed size in a box the layout grew) taken to that outline. `ends` names each edge's nodes;
 * `symbolOf` answers undefined for a node whose box was not grown, which keeps its ends.
 */
export function endsOnSymbols(
  model: LayoutModel,
  ends: ReadonlyMap<string, { readonly source: string; readonly target: string }>,
  symbolOf: (id: string, box: LayoutModelNode) => number[][] | undefined
): LayoutModel {
  let changed = false;
  const edges = new Map<string, LayoutModelEdge>();
  const outline = (
    id: string
  ): { at: { x: number; y: number }; polygons: number[][] } | undefined => {
    const at = model.nodes.get(id);
    const polygons = at && symbolOf(id, at);
    return at && polygons ? { at, polygons } : undefined;
  };
  for (const [id, placed] of model.edges) {
    const e = ends.get(id);
    const [from, to] = [e && outline(e.source), e && outline(e.target)];
    if (!from && !to) {
      edges.set(id, placed);
      continue;
    }
    changed = true;
    const points = [...placed.points];
    if (from) points[0] = endOnOutline(points[0]!, from.at, from.polygons);
    if (to) points[points.length - 1] = endOnOutline(points.at(-1)!, to.at, to.polygons);
    edges.set(id, { ...placed, points });
  }
  return changed ? { ...model, edges } : model;
}
