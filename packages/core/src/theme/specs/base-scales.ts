/**
 * Base scale and git palette builders shared between the fallback derivation (`baseScalesFor`,
 * read by `palette-source.ts` in core) and the lazily loaded theme specs (`scales.ts`). Kept
 * separate from `scales.ts` so the lazy-theme-only rules stay out of the always-loaded core chunk.
 */
import { LABEL_SCALE } from './palettes.ts';

/** v12's hue steps from the primary colour for slots 3–11 (khroma `adjust(…, { h })`). */
const HUE_STEPS = [30, 60, 90, 120, 150, 210, 270, 300, 330] as const;

/**
 * The colours v12 starts its `cScale` from: the primary, secondary and tertiary colours, then
 * the primary turned by each hue step. With `lightSlot8` slot 8 is also lightened by 150
 * (`adjust(…, { h: 210, l: 150 })`, base and the neo and redux themes), which keeps its hue.
 * Each argument is a rule.
 */
export function hueSources(
  lightSlot8: boolean,
  primary = 'primaryColor',
  secondary = 'secondaryColor',
  tertiary = 'tertiaryColor'
): readonly string[] {
  return [
    primary,
    secondary,
    tertiary,
    ...HUE_STEPS.map((h) =>
      h === 210 && lightSlot8
        ? `lightenHsl(adjustHue(${primary}, ${h}), 100%)`
        : `adjustHue(${primary}, ${h})`
    ),
  ];
}

/**
 * v12's derived `cScale` and `cScaleInv` (`theme-base.js` and the themes that copy it): each
 * source darkened by `step` points of HSL lightness, and its inverse (`invert`, or `inverse`).
 * v12 darkens an author's `cScale<n>` too before it derives the inverse, then draws the
 * author's colour as given; `ifSet` keeps both.
 */
export function darkenedScale(
  sources: readonly string[],
  step: number,
  inverse: (c: string) => string = (c) => `invert(${c})`
): { readonly cScale: readonly string[]; readonly cScaleInv: readonly string[] } {
  return {
    cScale: sources.map((c) => `darkenHsl(${c}, ${step}%)`),
    cScaleInv: sources.map((c, i) => inverse(`darkenHsl(ifSet(cScale${i}, ${c}), ${step}%)`)),
  };
}

/**
 * The colours v12 starts its `git0`–`git7` from (D267): the primary, secondary and tertiary
 * colours, then the primary turned by −30, −60, −90, 60 and 120 degrees. Each argument is a rule.
 */
export const gitSources = (p: string, s: string, t: string): readonly string[] => [
  p,
  s,
  t,
  ...[-30, -60, -90, 60, 120].map((h) => `adjustHue(${p}, ${h})`),
];

/**
 * v12's `git`, `gitInv` and `gitBranchLabel` (`theme-base.js` and the themes that copy it): each
 * source darkened by 25 points of HSL lightness (`lightenHsl` under `darkMode`), the inverse of
 * that step, and one label rule in every slot (v12's `labelTextColor`, the label ink
 * `scaleLabelColor`, D334). v12 steps an author's `git<n>` too before it inverts
 * it, then draws the author's colour as given; `ifSet` keeps both.
 */
export const gitPalettes = (
  sources: readonly string[],
  step = 'darkenHsl',
  label = 'scaleLabelColor'
): Readonly<Record<'git' | 'gitInv' | 'gitBranchLabel', readonly string[]>> => ({
  git: sources.map((c) => `${step}(${c}, 25%)`),
  gitInv: sources.map((c, i) => `invert(${step}(ifSet(git${i}, ${c}), 25%))`),
  gitBranchLabel: sources.map(() => label),
});

type ScaleLists = Readonly<Record<string, readonly string[]>>;
let baseScales: readonly [ScaleLists, ScaleLists] | undefined;

/**
 * The `cScale`, `cScaleInv`, `cScaleLabel`, `git`, `gitInv` and `gitBranchLabel` a theme spec
 * leaves out, as v12 `theme-base.js` derives them, over the theme's own base colours: hue steps
 * darkened by 25 (75 under `darkMode`), git darkened by 25 (lightened under `darkMode`, with
 * black branch labels). So a theme with only base colours and a family draws every palette
 * reader, as `BASE_SERIES` does for the series (D332). Keyed by `darkMode` (the author's, as
 * `darkModePalettes` are), never by a theme's name (D331). Every built-in theme writes all six
 * itself. Built on the first read, so a page whose themes write them never builds the rules.
 */
export function baseScalesFor(darkMode: boolean): Readonly<Record<string, readonly string[]>> {
  if (!baseScales) {
    const hues = hueSources(true);
    const git = gitSources('primaryColor', 'secondaryColor', 'tertiaryColor');
    baseScales = [
      { ...darkenedScale(hues, 25), cScaleLabel: LABEL_SCALE, ...gitPalettes(git) },
      {
        ...darkenedScale(hues, 75),
        cScaleLabel: LABEL_SCALE,
        ...gitPalettes(git, 'lightenHsl', 'black'),
      },
    ];
  }
  return baseScales[darkMode ? 1 : 0];
}
