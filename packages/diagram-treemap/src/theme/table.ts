import type { DiagramThemeTable, ThemeRuleTable } from '@mermaid-js/core/theme';
import { slotOutline, slotTint } from '@mermaid-js/shared/theme/tint';
import { PEER_SLOTS, TREEMAP_METRICS } from '../layout/metrics.ts';
import { THEME_VARIABLE_TABLE } from './generated/variables.ts';

/** `<name><i>` = `rule(i)` for every slot. */
const perSlot = (name: string, rule: (i: number) => string): ThemeRuleTable =>
  Object.fromEntries(Array.from({ length: PEER_SLOTS }, (_, i) => [`${name}${i}`, rule(i)]));

/** `cScalePeer<i>` = `step(cScale<i>, 10%)` for every slot. */
const peers = (step: 'darkenHsl' | 'lightenHsl'): ThemeRuleTable =>
  perSlot('cScalePeer', (i) => `${step}(cScale${i}, 10%)`);

/**
 * The share of a section's colour in what a leaf inside it is drawn on: the section's rect at
 * `sectionFillOpacity` over the page, then the leaf's rect in the same colour at
 * `leafFillOpacity`: `1 - (1 - 0.6) × (1 - 0.3)`.
 */
const LEAF_FILL_SHARE = Math.round(
  (1 - (1 - TREEMAP_METRICS.sectionFillOpacity) * (1 - TREEMAP_METRICS.leafFillOpacity)) * 100
);

/**
 * `cScaleLeafLabel<i>` (D898): the author's `treemapLeafLabelColor` when set, else
 * `scaleLabelColor` unless it misses AA on the drawn fill and black or white reads better.
 */
const leafLabels = (): ThemeRuleTable =>
  perSlot('cScaleLeafLabel', (i) => {
    const on = `mix(background, cScale${i}, ${LEAF_FILL_SHARE}%)`;
    return `ifSet(treemapLeafLabelColor, contrast(${on}, scaleLabelColor, contrast(${on}, #000000, #ffffff)))`;
  });

/**
 * v12 `styles.ts`'s `titleFontSize` default, and v12's rects (`renderer.ts`): translucent fills
 * in the `cScale` colour, a section stroked in its peer and a leaf in its fill.
 */
const SIZES = {
  tokens: {
    treemapTitleFontSize: 14,
    treemapTinted: false,
    treemapSectionStrokeWidth: TREEMAP_METRICS.sectionStroke,
    treemapLeafStrokeWidth: TREEMAP_METRICS.leafStroke,
    treemapSectionFillOpacity: TREEMAP_METRICS.sectionFillOpacity,
    treemapSectionStrokeOpacity: TREEMAP_METRICS.sectionStrokeOpacity,
    treemapLeafFillOpacity: TREEMAP_METRICS.leafFillOpacity,
  },
} as const;

/** A leaf's fill (D909): its slot's outline colour mixed into the page at `weight` percent. */
const leafFills = (weight: number): ThemeRuleTable =>
  perSlot(
    'treemapLeafFill',
    (i) => `mix(background, ifSet(cScale${i}, ${slotOutline(i)}), ${weight}%)`
  );

/** The theme's ink (D909), or an author's `scaleLabelColor`, which sets the labels elsewhere. */
const INK = 'ifSet(scaleLabelColor, textColor)';

/**
 * D909 "tint and outline": opaque rects outlined at 1.5 px in the slot's outline colour, a
 * section on the slot's pale fill and a leaf on a stronger tint of it, all text in `textColor`
 * (section labels through `treemapSectionLabelColor`, which only this entry writes).
 * An author's `cScale<i>`, which paints slot `i` elsewhere, still does.
 */
const TINTED = {
  fallback: 'redux',
  tokens: {
    treemapTinted: true,
    treemapSectionStrokeWidth: 1.5,
    treemapLeafStrokeWidth: 1.5,
    treemapSectionFillOpacity: 1,
    treemapSectionStrokeOpacity: 1,
    treemapLeafFillOpacity: 1,
  },
  rules: {
    ...perSlot('cScalePeer', (i) => `ifSet(cScale${i}, ${slotOutline(i)})`),
    ...perSlot('treemapSectionFill', (i) => `ifSet(cScale${i}, ${slotTint(i, 12)})`),
    ...leafFills(26),
    treemapLeafLabelColor: INK,
    treemapSectionLabelColor: INK,
    ...perSlot('cScaleLeafLabel', () => 'treemapLeafLabelColor'),
  },
  dark: { rules: leafFills(34) },
} as const;

/**
 * The treemap's theme table (`DiagramPlugin.theme`, D322, D331, D335, spec #428): the variables
 * of `vocabulary.ts` under the `treemap` section.
 *
 * - D406: `cScalePeer<i>` is khroma's `darken(cScale<i>, 10)` (`darkenHsl`) in light themes and
 *   `lighten(cScale<i>, 10)` under a dark theme or `darkMode`, keyed by the `dark` trait, as
 *   v12's base, neutral, dark and the redux and neo themes derived it. v12 default and forest
 *   (`darken(…, 25)`, two slots from other colours) take the same rule (D541): T5 lists them.
 * - D407: `treemapTitleColor` follows `titleColor`; `treemapTitleFontSize` is 14 px.
 *
 * - D898: `treemapLeafLabelColor`, the ink of leaf labels and values on the page, follows
 *   `scaleLabelColor`. A leaf inside a section is drawn on that section's colour, so its ink is
 *   `cScaleLeafLabel<i>`: the same ink where it reaches 4.5:1 on that fill, else black or white.
 *
 * - D909: the `indigo` family draws "tint and outline" (`treemapTinted`): see `TINTED`. Every
 *   other family keeps v12's rects, whose widths and opacities are the tokens' base values.
 *
 * It names no theme (D331), and reads only `cScale`, `bkgColorArray` and `borderColorArray`
 * slots, `background`, `titleColor`, `textColor` and `scaleLabelColor`.
 */
export const theme: DiagramThemeTable = {
  section: 'treemap',
  vars: THEME_VARIABLE_TABLE,
  rules: {
    light: {
      ...peers('darkenHsl'),
      treemapTitleColor: 'titleColor',
      treemapLeafLabelColor: 'scaleLabelColor',
      ...leafLabels(),
      // v12's fills are the `cScale` slot and its labels the `cScaleLabel` palette, which the
      // renderer reads as palettes; these are read only where a family tints (D909).
      ...perSlot('treemapSectionFill', (i) => `cScale${i}`),
      ...perSlot('treemapLeafFill', (i) => `cScale${i}`),
      treemapSectionLabelColor: 'scaleLabelColor',
    },
    dark: peers('lightenHsl'),
  },
  families: {
    classic: SIZES,
    redux: SIZES,
    indigo: TINTED,
    neo: { fallback: 'redux' },
  },
};
