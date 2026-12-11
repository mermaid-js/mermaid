// The colours the treemap renderer draws with (spec #428 "Renderer (T4)", D215, D227, D404,
// D406): v12's three ordinal scales over the shared `cScale` and `cScaleLabel` palettes (D258)
// and treemap's own `cScalePeer<n>` (its theme table), and the title from `treemapTitleColor`
// (D407). The layout already chose each item's slot in v12's first-lookup order; this file maps
// slots to paints. Treemap has no theme-name or `look` branch (D227).
//
// D909: where the theme sets `treemapTinted`, a section's fill is `treemapSectionFill<n>`, a
// leaf's `treemapLeafFill<n>`, both are outlined in `cScalePeer<n>`, and a section's label is
// `treemapSectionLabelColor`. The rects' opacities are the theme's too; an opaque one writes no attribute.
import type { RenderContext } from '@mermaid-js/core';
import { checkColor, type Paint } from '@mermaid-js/core/svg';
import type { TreemapLayout } from '../layout/index.ts';

type Theme = RenderContext['theme'];

/** A rect's opacity attribute: none when opaque. */
export type Opacity = number | undefined;

export interface Paints {
  /** Fill slot → a section's fill: 0 is `transparent`, n is `cScale<n - 1>` (v12's fill range). */
  readonly fill: (slot: number) => Paint;
  /** Fill slot → a leaf's fill: v12's is the section's, {@link fill}. */
  readonly leafFill: (slot: number) => Paint;
  /** Fill slot → a section's stroke: 0 is `transparent`, n is `cScalePeer<n - 1>`. */
  readonly peer: (slot: number) => Paint;
  /** Fill slot → a leaf's stroke: v12's is its fill. */
  readonly leafStroke: (slot: number) => Paint;
  readonly sectionFillOpacity: Opacity;
  readonly sectionStrokeOpacity: Opacity;
  readonly leafFillOpacity: Opacity;
  /** The rects' outline widths, the layout's. */
  readonly strokes: TreemapLayout['strokes'];
  /** A section's label slot → `cScaleLabel<slot>`. */
  readonly label: (slot: number) => Paint;
  /**
   * A leaf's label and value, by its fill slot (D898): 0, on the page, is
   * `treemapLeafLabelColor`; n, inside a section, is `cScaleLeafLabel<n - 1>`.
   */
  readonly leafLabel: (slot: number) => Paint;
  readonly title: Paint;
}

/** v12's first fill and stroke colour, which the hidden root's `''` takes (D404). */
const TRANSPARENT: Paint = checkColor('transparent')!;

/** `currentColor`, as core's DSL: past the end of a palette (an author's shorter list). */
const CURRENT_COLOR: Paint = 'currentColor';

/**
 * Every paint the treemap uses, read before the root is written so that it declares their
 * aliases: only the ones something drawn uses. v12's leaf strokes take the fill scale, not the
 * peer scale (`renderer.ts:351-354`); only section strokes read `cScalePeer`.
 */
export function paints(theme: Theme, layout: TreemapLayout): Paints {
  const tinted = theme.value('treemapTinted') === 'true';
  const scale = theme.palette('cScale');
  const labels = theme.palette('cScaleLabel');
  /** `<name><slot - 1>` for each coloured fill slot of `items`, read once. */
  const perSlot = (
    items: readonly { readonly fill: number }[],
    name: string,
    into = new Map<number, Paint>()
  ): Map<number, Paint> => {
    for (const { fill } of items)
      if (fill > 0 && !into.has(fill)) into.set(fill, theme.color(`${name}${fill - 1}`));
    return into;
  };
  const peers = perSlot(layout.sections, 'cScalePeer');
  const of =
    (slots: ReadonlyMap<number, Paint>) =>
    (slot: number): Paint =>
      slot === 0 ? TRANSPARENT : (slots.get(slot) ?? CURRENT_COLOR);
  const plain = (slot: number): Paint =>
    slot === 0 ? TRANSPARENT : (scale[slot - 1] ?? CURRENT_COLOR);
  const opacity = (name: string): Opacity => {
    const o = theme.number(name);
    return o === 1 ? undefined : o;
  };
  const rects = tinted
    ? {
        fill: of(perSlot(layout.sections, 'treemapSectionFill')),
        leafFill: of(perSlot(layout.leaves, 'treemapLeafFill')),
        leafStroke: of(perSlot(layout.leaves, 'cScalePeer', peers)),
      }
    : { fill: plain, leafFill: plain, leafStroke: plain };
  const ink =
    tinted && layout.sections.some((s) => s.label !== undefined || s.valueText !== undefined)
      ? theme.color('treemapSectionLabelColor')
      : undefined;
  // A leaf too small for text declares no ink: each one is a contrast rule in the CSS.
  const inks = new Map<number, Paint>();
  for (const l of layout.leaves)
    if ((l.label || l.valueText) && !inks.has(l.fill))
      inks.set(
        l.fill,
        l.fill === 0
          ? theme.color('treemapLeafLabelColor')
          : theme.color(`cScaleLeafLabel${l.fill - 1}`)
      );
  return {
    ...rects,
    peer: of(peers),
    strokes: layout.strokes,
    sectionFillOpacity: opacity('treemapSectionFillOpacity'),
    sectionStrokeOpacity: opacity('treemapSectionStrokeOpacity'),
    leafFillOpacity: opacity('treemapLeafFillOpacity'),
    label: (slot) => ink ?? labels[slot] ?? CURRENT_COLOR,
    leafLabel: (slot) => inks.get(slot) ?? CURRENT_COLOR,
    title: layout.title ? theme.color('treemapTitleColor') : CURRENT_COLOR,
  };
}
