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

const circle = (v: StateNodeView): number[][] => [ellipsePolygon(0, 0, v.w / 2, v.w / 2)];
const diamond = (v: StateNodeView): number[][] => [
  [0, -v.w / 2, v.w / 2, 0, 0, v.w / 2, -v.w / 2, 0],
];
const bar = (v: StateNodeView): number[][] => rectPolygon(v.w, v.h);

/** The outline `drawShape` draws for each pseudo-state, about its centre. */
const OUTLINES: Readonly<
  Partial<Record<StateNodeView['shape'], (v: StateNodeView) => number[][]>>
> = {
  start: circle,
  end: circle,
  choice: diamond,
  fork: bar,
  join: bar,
};

/** The model with every edge end on a grown pseudo-state taken to the symbol's outline. */
export function endsOnPseudoStates(
  model: LayoutModel,
  views: ReadonlyMap<string, StateNodeView>,
  ends: ReadonlyMap<string, { readonly source: string; readonly target: string }>
): LayoutModel {
  return endsOnSymbols(model, ends, (id, box) => {
    const view = views.get(id);
    const frame = view && grownBox({ width: view.w, height: view.h }, box);
    return frame && (frame.dx !== 0 || frame.dy !== 0) ? OUTLINES[view.shape]?.(view) : undefined;
  });
}
