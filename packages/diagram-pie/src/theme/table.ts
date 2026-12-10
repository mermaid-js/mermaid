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
} as const;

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
    // v13 default light and dark themes (D907): canvas-coloured slice separators, no outer ring,
    // fully opaque slices.
    default: {
      rules: { pieStrokeColor: 'background', pieOuterStrokeColor: 'background' },
      tokens: { ...SIZES, pieOuterStrokeWidth: 0, pieOpacity: 1 },
    },
  },
};
