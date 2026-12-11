import type { DiagramThemeTable } from '@mermaid-js/core/theme';
import { THEME_VARIABLE_TABLE } from './generated/variables.ts';

/**
 * The pie chart's text sizes, stroke widths and slice opacity: the same in every v12 theme
 * (`theme-*.js`, #325).
 */
const SIZES = {
  pieTitleTextSize: 25,
  pieSectionTextSize: 17,
  pieLegendTextSize: 17,
  pieStrokeWidth: 2,
  pieOuterStrokeWidth: 2,
  pieOpacity: 0.7,
  // Read only where a slot has an outline of its own (`pieStroke<n>`): the SVG default.
  pieLegendStrokeWidth: 1,
} as const;

/**
 * The strong colour of each slot in the `indigo` family (D909): the border palette's slot, which
 * is the `cScale` slot's hue two Tailwind steps stronger. Slot 3 is the exception: `cScale3` is
 * purple where `borderColorArray3` is cyan, so it takes Tailwind's purple-400 and the slice keeps
 * its hue. A theme of the family with no border palette keeps its series colour.
 */
const STRONG = Array.from({ length: 12 }, (_, i) =>
  i === 3 ? '#c084fc' : `slot(borderColorArray, ${i}, seriesColorArray${i})`
);

/**
 * The `indigo` slices (D909): the slot's strong colour mixed `weight` percent into the page.
 * An author's `pie<n>` still replaces the rule.
 */
const blends = (weight: number): Record<string, string> =>
  Object.fromEntries(STRONG.map((c, i) => [`pie${i + 1}`, `mix(background, ${c}, ${weight}%)`]));

/**
 * The pie chart's theme table (`DiagramPlugin.theme`, D331, spec #414 T1). Every colour v12 sets
 * per theme comes from the theme's series palette (D332): `pie<n>` is slot `n - 1`. Titles and
 * legends take the theme's heading ink (v12 `taskTextDarkColor`), slice labels its ink for labels
 * on the series colours, both shared inputs read with `inline()`. v12 12.2.0's resolved
 * `getThemeVariables()` is the oracle (`packages/conformance/src/pie/theme.spec.ts`). Strokes
 * are black in every theme.
 */
export const theme: DiagramThemeTable = {
  vars: THEME_VARIABLE_TABLE,
  rules: {
    light: {
      ...Object.fromEntries(
        Array.from({ length: 12 }, (_, i) => [`pie${i + 1}`, `seriesColorArray${i}`])
      ),
      pieTitleTextColor: 'inline(headingTextColor)',
      pieLegendTextColor: 'inline(headingTextColor)',
      pieSectionTextColor: 'inline(seriesTextColor)',
      pieStrokeColor: 'black',
      pieOuterStrokeColor: 'black',
    },
  },
  families: {
    classic: { tokens: SIZES },
    redux: { tokens: SIZES },
    neo: { fallback: 'redux' },
    // D909: a slice is its slot's strong colour, mixed into the page, behind an outline of that
    // colour, opaque, with no outer circle; the legend swatches match, and the slice labels take
    // the text ink. An author's `pieStrokeColor` still outlines the slices, and an author's
    // `pie<n>` outlines its own slot.
    indigo: {
      fallback: 'redux',
      rules: {
        ...blends(50),
        ...Object.fromEntries(
          STRONG.map((c, i) => [
            `pieStroke${i + 1}`,
            `ifSet(pieStrokeColor, ifSet(pie${i + 1}, ${c}))`,
          ])
        ),
        pieSectionTextColor: 'textColor',
        // No outer circle shows, but for a pie with no slice to draw: an empty circle, in the
        // author's outer circle colour where they set one.
        pieOuterStrokeColor: 'transparent',
        pieEmptyStrokeColor: 'ifSet(pieOuterStrokeColor, nodeBorder)',
      },
      tokens: { pieOpacity: 1, pieLegendStrokeWidth: 1.5 },
      dark: { rules: blends(42) },
    },
  },
};
