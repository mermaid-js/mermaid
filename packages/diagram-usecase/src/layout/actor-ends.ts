// Edge ends on a grown actor (#1483, D785): an actor is a glyph and its name at a fixed size,
// drawn in the middle of its layout box. A layout that grows the box (TALA grows a node whose
// sides are too short for its edges) ends its routes on the grown side, which can be far from
// the glyph; each such end is taken straight toward the actor's centre to the box it was
// measured at, where `layered` ends it.
import type { LayoutModel } from '@mermaid-js/core/layout';
import { grownBox } from '@mermaid-js/shared/layout/grown';
import { endsOnSymbols, rectPolygon } from '@mermaid-js/shared/layout/symbol-end';
import type { UsecasePrepared } from './prepare.ts';

/** The model with every edge end on a grown actor moved to the actor's measured box. */
export function endsOnActors(
  model: LayoutModel,
  prepared: UsecasePrepared,
  ends: ReadonlyMap<string, { readonly source: string; readonly target: string }>
): LayoutModel {
  const measured = new Map(prepared.graph.nodes.map((n) => [n.id, n]));
  return endsOnSymbols(model, ends, (id, box) => {
    const size = measured.get(id);
    if (prepared.nodes.get(id)?.kind !== 'actor' || !size) return undefined;
    const frame = grownBox(size, box);
    return frame.dx === 0 && frame.dy === 0 ? undefined : rectPolygon(size.width, size.height);
  });
}
