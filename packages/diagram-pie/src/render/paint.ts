// The colours and the opacity the pie renderer draws with (spec #288 §Renderer, D215, D227):
// v12's pie theme variables (`pie1`…`pie12` by slot), each theme deriving them as its v12 theme did (#325). Each name is
// written as a literal, so the vocabulary `usedBy` scan (`theme-used-by.spec.ts`) sees it. Pie
// has no theme-name or `look` branch, no gradient and no shadow (D227).
import type { RenderContext } from '@mermaid-js/core';
import type { Length, Paint } from '@mermaid-js/core/svg';
import { PIE_COLOURS } from '../layout/metrics.ts';

type Theme = RenderContext['theme'];

/** What a theme gives a colour variable it has no value or rule for. */
const UNSET = 'currentColor';

/** The paint of one slot. */
export interface SlotPaint {
  /** `pie${slot + 1}`: a slice and its legend swatch. */
  readonly fill: Paint;
  /** The slot's own outline, where the theme sets one. */
  readonly stroke?: Paint;
}

export interface Paints {
  readonly slot: (colour: number) => SlotPaint;
  /** A slice's outline in a slot with none of its own (`pieStrokeColor`). */
  readonly stroke: Paint;
  /** A legend swatch's outline width where a slot has an outline of its own, else unset. */
  readonly legendStrokeWidth?: Length;
  readonly outerStroke: Paint;
  /** `pieOpacity`, a number in [0, 1] (kind `opacity`, D221). */
  readonly opacity: number;
  readonly title: Paint;
  readonly section: Paint;
  readonly legend: Paint;
}

/**
 * Every paint the chart uses, read before the root is written so that it declares their
 * aliases: the slots `slots` lists (each drawn slice and legend row), and the title's colour
 * only when there is a title. A pie with no slice to draw (`empty`) takes the theme's
 * `pieEmptyStrokeColor` for its outer circle where the theme sets one (D909), so that a theme
 * that hides the outer circle still shows an empty pie.
 */
export function paints(
  theme: Theme,
  slots: Iterable<number>,
  title: boolean,
  empty = false
): Paints {
  const fills = new Map<number, SlotPaint>();
  // `pie1`…`pie12` (a dynamic read, listed in `theme-used-by.spec.ts`).
  for (const s of slots)
    if (!fills.has(s)) {
      const at = s % PIE_COLOURS;
      const fill = theme.color(`pie${at + 1}`);
      // `pieStroke1`…`pieStroke12` (D909, a dynamic read as the fills): the slot's own outline.
      const name = `pieStroke${at + 1}`;
      // Read only where the theme sets it, so the root declares no alias it does not use.
      fills.set(s, theme.value(name) === UNSET ? { fill } : { fill, stroke: theme.color(name) });
    }
  const outlined = [...fills.values()].some((f) => f.stroke !== undefined);
  return {
    slot: (c) => fills.get(c)!,
    legendStrokeWidth: outlined ? theme.length('pieLegendStrokeWidth') : undefined,
    stroke: theme.color('pieStrokeColor'),
    outerStroke:
      empty && theme.value('pieEmptyStrokeColor') !== UNSET
        ? theme.color('pieEmptyStrokeColor')
        : theme.color('pieOuterStrokeColor'),
    opacity: theme.number('pieOpacity'),
    title: title ? theme.color('pieTitleTextColor') : 'currentColor',
    section: theme.color('pieSectionTextColor'),
    legend: theme.color('pieLegendTextColor'),
  };
}
