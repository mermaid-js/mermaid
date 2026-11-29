// Edge ends on a grown actor (#1483, D785): an actor is a glyph and its name at a fixed size,
// drawn in the middle of its layout box. A layout that grows the box (TALA grows a node whose
// sides are too short for its edges) ends its routes on the grown side, which can be far from
// the glyph; each such end is taken straight toward the actor's centre to the box it was
// measured at, where `layered` ends it.
import type { LayoutModel, LayoutModelEdge } from '@mermaid-js/core/layout';
import { grownBox } from '@mermaid-js/shared/layout/grown';
import { endOnOutline, rectPolygon } from '@mermaid-js/shared/layout/symbol-end';
import type { UsecasePrepared } from './prepare.ts';

/** The model with every edge end on a grown actor moved to the actor's measured box. */
export function endsOnActors(model: LayoutModel, prepared: UsecasePrepared): LayoutModel {
  const measured = new Map(prepared.graph.nodes.map((n) => [n.id, n]));
  /** The polygon of the actor's measured box, when the layout grew its box. */
  const grownActor = (
    id: string
  ): { polygon: number[][]; at: { x: number; y: number } } | undefined => {
    const [view, box, size] = [prepared.nodes.get(id), model.nodes.get(id), measured.get(id)];
    if (view?.kind !== 'actor' || !box || !size) return undefined;
    const frame = grownBox(size, box);
    if (frame.dx === 0 && frame.dy === 0) return undefined;
    return { polygon: rectPolygon(size.width, size.height), at: box };
  };
  let changed = false;
  const edges = new Map<string, LayoutModelEdge>();
  for (const [id, placed] of model.edges) {
    const e = prepared.edges.find((x) => x.id === id);
    const source = e && grownActor(e.source);
    const target = e && grownActor(e.target);
    if (!source && !target) {
      edges.set(id, placed);
      continue;
    }
    changed = true;
    const points = [...placed.points];
    if (source) points[0] = endOnOutline(points[0]!, source.at, source.polygon);
    if (target) points[points.length - 1] = endOnOutline(points.at(-1)!, target.at, target.polygon);
    edges.set(id, { ...placed, points });
  }
  return changed ? { ...model, edges } : model;
}
