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
import { PEER_SLOTS } from '../layout/metrics.ts';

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

/** `currentColor`, as core's DSL: fallback when a colour cannot be resolved or nothing draws it. */
const CURRENT_COLOR: Paint = 'currentColor';

const literal = (theme: Theme, name: string): Paint =>
  checkColor(theme.value(name)) ?? CURRENT_COLOR;

const opacity = (theme: Theme, name: string): Opacity => {
  const o = theme.number(name);
  return o === 1 ? undefined : o;
};

/** `<name><slot - 1>` for each coloured fill slot of `items`, read once. */
function perSlot(
  theme: Theme,
  items: readonly { readonly fill: number }[],
  name: string,
  into = new Map<number, Paint>()
): Map<number, Paint> {
  for (const { fill } of items)
    if (fill > 0 && !into.has(fill)) into.set(fill, theme.color(`${name}${fill - 1}`));
  return into;
}

const slotOf =
  (slots: ReadonlyMap<number, Paint>) =>
  (slot: number): Paint =>
    slot === 0 ? TRANSPARENT : (slots.get(slot) ?? CURRENT_COLOR);

/**
 * `cScale` fills for non-tinted themes: past the end of a short author list, falls back to the
 * theme's own slot (`treemapSectionFill<i>` = `cScale<i>`) so fill, section stroke and leaf ink
 * agree (#9156).
 */
function plainFill(theme: Theme): (slot: number) => Paint {
  const scale = theme.palette('cScale');
  const fills =
    scale.length < PEER_SLOTS
      ? Array.from(
          { length: PEER_SLOTS },
          (_, i) => scale[i] ?? literal(theme, `treemapSectionFill${i}`)
        )
      : scale;
  return (slot) => (slot === 0 ? TRANSPARENT : (fills[slot - 1] ?? CURRENT_COLOR));
}

/** A leaf too small for text declares no ink: each one is a contrast rule in the CSS (D898). */
function leafInks(theme: Theme, leaves: TreemapLayout['leaves']): Map<number, Paint> {
  const inks = new Map<number, Paint>();
  for (const l of leaves)
    if ((l.label || l.valueText) && !inks.has(l.fill))
      inks.set(
        l.fill,
        l.fill === 0
          ? theme.color('treemapLeafLabelColor')
          : theme.color(`cScaleLeafLabel${l.fill - 1}`)
      );
  return inks;
}

/**
 * Every paint the treemap uses, read before the root is written so that it declares their
 * aliases: only the ones something drawn uses. v12's leaf strokes take the fill scale, not the
 * peer scale (`renderer.ts:351-354`); only section strokes read `cScalePeer`.
 */
export function paints(theme: Theme, layout: TreemapLayout): Paints {
  const tinted = theme.value('treemapTinted') === 'true';
  const peers = perSlot(theme, layout.sections, 'cScalePeer');
  const plain = tinted ? undefined : plainFill(theme);
  const rects = plain
    ? { fill: plain, leafFill: plain, leafStroke: plain }
    : {
        fill: slotOf(perSlot(theme, layout.sections, 'treemapSectionFill')),
        leafFill: slotOf(perSlot(theme, layout.leaves, 'treemapLeafFill')),
        leafStroke: slotOf(perSlot(theme, layout.leaves, 'cScalePeer', peers)),
      };
  const labels = tinted ? undefined : theme.palette('cScaleLabel');
  const fallbackLabel =
    labels && labels.length < PEER_SLOTS
      ? literal(theme, 'treemapSectionLabelColor')
      : CURRENT_COLOR;
  const ink =
    tinted && layout.sections.some((s) => s.label !== undefined || s.valueText !== undefined)
      ? theme.color('treemapSectionLabelColor')
      : undefined;
  const inks = leafInks(theme, layout.leaves);
  return {
    ...rects,
    peer: slotOf(peers),
    strokes: layout.strokes,
    sectionFillOpacity: opacity(theme, 'treemapSectionFillOpacity'),
    sectionStrokeOpacity: opacity(theme, 'treemapSectionStrokeOpacity'),
    leafFillOpacity: opacity(theme, 'treemapLeafFillOpacity'),
    label: (slot) => ink ?? labels?.[slot] ?? fallbackLabel,
    leafLabel: (slot) => inks.get(slot) ?? CURRENT_COLOR,
    title: layout.title ? theme.color('treemapTitleColor') : CURRENT_COLOR,
  };
}
