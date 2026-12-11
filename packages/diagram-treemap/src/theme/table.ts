import type { DiagramThemeTable, ThemeRuleTable } from '@mermaid-js/core/theme';
import { PEER_SLOTS, TREEMAP_METRICS } from '../layout/metrics.ts';
import { THEME_VARIABLE_TABLE } from './generated/variables.ts';

/** `cScalePeer<i>` = `step(cScale<i>, 10%)` for every slot. */
const peers = (step: 'darkenHsl' | 'lightenHsl'): ThemeRuleTable =>
  Object.fromEntries(
    Array.from({ length: PEER_SLOTS }, (_, i) => [`cScalePeer${i}`, `${step}(cScale${i}, 10%)`])
  );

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
  Object.fromEntries(
    Array.from({ length: PEER_SLOTS }, (_, i) => {
      const on = `mix(background, cScale${i}, ${LEAF_FILL_SHARE}%)`;
      return [
        `cScaleLeafLabel${i}`,
        `ifSet(treemapLeafLabelColor, contrast(${on}, scaleLabelColor, contrast(${on}, #000000, #ffffff)))`,
      ];
    })
  );

/** v12 `styles.ts`'s `titleFontSize` default, the same in every theme. */
const SIZES = { tokens: { treemapTitleFontSize: 14 } } as const;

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
 * It names no theme (D331), and reads only `cScale` slots, `background`, `titleColor` and
 * `scaleLabelColor`.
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
    },
    dark: peers('lightenHsl'),
  },
  families: {
    classic: SIZES,
    redux: SIZES,
    neo: { fallback: 'redux' },
  },
};
