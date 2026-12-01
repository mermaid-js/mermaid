/**
 * The rules the lazily loaded themes derive their `cScale`, `cScaleInv` and `cScaleLabel` with
 * (D258), and their git palettes (D267), kept out of `palettes.ts` and `base-scales.ts` so the
 * default theme's static chunk does not carry them.
 */
import type { ThemeRuleTable } from '../spec.ts';
import { darkenedScale, gitPalettes, gitSources, hueSources } from './base-scales.ts';
import { paletteSlots } from './palettes.ts';

export { darkenedScale, gitPalettes, gitSources, hueSources };

/**
 * `theme-neo-dark.js` and `theme-redux-dark.js`: `secondaryColor` and `tertiaryColor` are
 * khroma steps from their own `#1f2020`, fixed when the theme is built.
 */
export const DARK_HUE_SOURCES = /* @__PURE__ */ hueSources(
  true,
  'primaryColor',
  'ifSet(secondaryColor, lightenHsl(#1f2020, 16%))',
  'ifSet(tertiaryColor, adjustHue(#1f2020, -160))'
);

/**
 * `cScaleLabel` of `redux-dark` (D544): v12's label ink `scaleLabelColor` where it reads on the
 * slot's fill (AA), else black where black reads better. Its fills are v12's (D258): all black
 * but slot 8, a light grey on which v12's `#e0dfdf` is 1.38:1. Not `neo-dark`, whose mindmap and
 * timeline draw the label on `mainBkg` under the gradient, where black would be about 1.3:1.
 */
export const CONTRAST_LABELS = /* @__PURE__ */ paletteSlots(
  (i) => `contrast(cScale${i}, scaleLabelColor, #000000)`
);

/**
 * `cScaleLabel` where v12 writes `scaleLabelColor || 'black'` under `darkMode` (`theme-dark.js`,
 * `theme-neutral.js`).
 */
export const darkModeLabels = (keep: Readonly<Record<number, string>> = {}): readonly string[] =>
  paletteSlots((i) => keep[i] ?? 'ifSet(scaleLabelColor, #000000)');

/**
 * `gitBranchLabel` of `theme-forest.js` and `theme-dark.js`: v12's `labelTextColor`, inverted in
 * slots 0 and 3. Both set `labelTextColor` themselves before the labels (forest to its label ink
 * `scaleLabelColor`, dark to its `mainContrastColor`), so `label` is that rule.
 */
export const classicGitLabels = (label: string): readonly string[] =>
  paletteSlots((i) => (i === 0 || i === 3 ? `invert(${label})` : label), 8);

/**
 * `git` and `gitInv` where v12 derives a slot without reading the author's `git<n>` first
 * (`theme-dark.js`, `theme-neutral.js`): each rule, and its inverse.
 */
export const fixedGit = (
  git: readonly string[]
): { readonly git: readonly string[]; readonly gitInv: readonly string[] } => ({
  git,
  gitInv: git.map((c) => `invert(${c})`),
});

/**
 * The badge and the callout border (D332) as one v12 theme derives gitGraph's commit label
 * colours and tag border from them (D267): the author's `secondaryTextColor`, else v12's
 * `invert(secondaryColor)` (`text`); `background`; the author's `primaryBorderColor`, else v12's
 * resolved border (`border`, a khroma saturation step the DSL has no function for). An author's
 * `tagBorder` comes first (gitGraph's table).
 */
export const gitLabelRules = (
  text: string,
  border: string,
  background = 'secondaryColor'
): ThemeRuleTable => ({
  badgeTextColor: `ifSet(secondaryTextColor, ${text})`,
  badgeBkg: background,
  calloutBorder: `ifSet(primaryBorderColor, ${border})`,
});
