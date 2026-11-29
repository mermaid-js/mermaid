// Edge ends on a grown pseudo-state (#1483, D785, D789): a start, end, choice, fork or join is a
// symbol of a fixed size. A layout that grows the box (TALA grows a node whose sides are too
// short for its edges: a start with three transitions is 160 × 160) ends its routes on the grown
// side, far from the symbol; each such end is taken straight toward the centre to the symbol's
// outline, as drawn (`render/shapes.ts`).
import type { LayoutModel } from '@mermaid-js/core/layout';
import { grownBox } from '@mermaid-js/shared/layout/grown';
import { endsOnSymbols, rectPolygon } from '@mermaid-js/shared/layout/symbol-end';
import { ellipsePolygon } from '@mermaid-js/shared/shapes/kit';
import type { StateNodeView } from './prepare.ts';

/** The outline `drawShape` draws for a pseudo-state of `w` × `h`, about its centre. */
function outlineOf(view: StateNodeView): number[][] | undefined {
  switch (view.shape) {
    case 'start':
    case 'end':
      return [ellipsePolygon(0, 0, view.w / 2, view.w / 2)];
    case 'choice': {
      const s = view.w / 2;
      return [[0, -s, s, 0, 0, s, -s, 0]];
    }
    case 'fork':
    case 'join':
      return rectPolygon(view.w, view.h);
    case 'state':
    case 'described':
    case 'note':
    case 'embed':
      return undefined;
  }
}

/** The model with every edge end on a grown pseudo-state taken to the symbol's outline. */
export function endsOnPseudoStates(
  model: LayoutModel,
  views: ReadonlyMap<string, StateNodeView>,
  ends: ReadonlyMap<string, { readonly source: string; readonly target: string }>
): LayoutModel {
  return endsOnSymbols(model, ends, (id, box) => {
    const view = views.get(id);
    const frame = view && grownBox({ width: view.w, height: view.h }, box);
    return frame && (frame.dx !== 0 || frame.dy !== 0) ? outlineOf(view) : undefined;
  });
}
