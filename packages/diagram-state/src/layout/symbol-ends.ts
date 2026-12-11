// Edge ends on a grown pseudo-state (#1483, D785, D789): a start, end, choice, fork or join is a
// symbol of a fixed size. A layout that grows the box (TALA grows a node whose sides are too
// short for its edges: a start with three transitions is 160 × 160) ends its routes on the grown
// side, far from the symbol; each such end is taken straight toward the centre to the symbol's
// outline, as drawn (`render/shapes.ts`).
import type { LayoutModel } from '@mermaid-js/core/layout';
import { grownBox } from '@mermaid-js/shared/layout/grown';
import { endsOnSymbols, rectPolygon } from '@mermaid-js/shared/layout/symbol-end';
import { ellipsePolygon, roundedPolygon } from '@mermaid-js/shared/shapes/kit';
import type { StateNodeView } from './prepare.ts';

const circle = (v: StateNodeView): number[][] => [ellipsePolygon(0, 0, v.w / 2, v.w / 2)];
const diamond = (v: StateNodeView, choiceRadius: number): number[][] => {
  const sharp = [0, -v.w / 2, v.w / 2, 0, 0, v.w / 2, -v.w / 2, 0];
  return [choiceRadius > 0 ? roundedPolygon(sharp, choiceRadius) : sharp];
};
const bar = (v: StateNodeView): number[][] => rectPolygon(v.w, v.h);

/** The outline `drawShape` draws for each pseudo-state, about its centre. */
const OUTLINES: Readonly<
  Partial<Record<StateNodeView['shape'], (v: StateNodeView, choiceRadius: number) => number[][]>>
> = {
  start: circle,
  end: circle,
  choice: diamond,
  fork: bar,
  join: bar,
};

/**
 * The model with every edge end on a grown pseudo-state, or on a choice with rounded tips,
 * taken to the symbol's outline.
 * `choiceRadius` is the theme's `stateChoiceRadius`: the choice diamond's rounded tips.
 */
export function endsOnPseudoStates(
  model: LayoutModel,
  views: ReadonlyMap<string, StateNodeView>,
  ends: ReadonlyMap<string, { readonly source: string; readonly target: string }>,
  choiceRadius = 0
): LayoutModel {
  return endsOnSymbols(model, ends, (id, box) => {
    const view = views.get(id);
    const frame = view && grownBox({ width: view.w, height: view.h }, box);
    if (!frame) return undefined;
    // A choice with rounded tips stands back from its box even when the box is not grown: an
    // end at a tip is taken to the curve (D909).
    const rounded = view.shape === 'choice' && choiceRadius > 0;
    return frame.dx !== 0 || frame.dy !== 0 || rounded
      ? OUTLINES[view.shape]?.(view, choiceRadius)
      : undefined;
  });
}
