/**
 * `dark`: the v13 default dark theme (D907). Replaces v12's classic dark theme and pairs with
 * `default` under `theme: 'auto'`.
 */
import type { ThemeSpec } from '../spec.ts';
import { DEFAULT_FONT_FAMILY } from '../../text/fonts.ts';
import { DEFAULT_DATA, DEFAULT_TOKENS } from './default.ts';
import { BASE_PLOT, INVERTED_SCALE, paletteSlots, series } from './palettes.ts';
import { DARK_HUE_SOURCES, gitLabelRules, gitPalettes, gitSources } from './scales.ts';

const DARK_BORDER = /* @__PURE__ */ series(
  '#8a8ff5 #ff98ca #76ba4b #c9adfe #f57597 #66da85 #60a7ff #16d5ee #f47f46 #6bcafe #f97770 #eb9afd'
);

const DARK_BKG = /* @__PURE__ */ series(
  '#23254a #481c33 #1c360a #34244d #4b1b29 #083818 #102e52 #01353c #4b1f08 #013249 #4d1c1a #3e2045'
);

const DARK_CLUSTER_BORDER = /* @__PURE__ */ series(
  '#34374f #603a4c #394f2d #4d4063 #633a43 #2f5136 #314968 #16505a #633d2c #234d63 #643a37 #563d5c'
);

const DARK_CLUSTER_BKG = /* @__PURE__ */ series(
  '#191a29 #22151b #141c10 #1b1723 #231518 #111d13 #121a25 #0a1d20 #231610 #0d1b23 #241514 #1f1621'
);

// gitGraph keeps redux-dark-color's git palettes until gitGraph gets its own pass (mermaid-js/mermaid#9157).
const GIT_SOURCES = gitSources(...(DARK_HUE_SOURCES.slice(0, 3) as [string, string, string]));

const theme: ThemeSpec = {
  name: 'dark',
  dark: true,
  family: 'default',
  base: {
    primaryColor: '#23254a',
    secondaryColor: '#1b3033',
    tertiaryColor: '#191a29',
    background: '#13141f',
    primaryTextColor: '#e8e9f7',
    lineColor: '#8e93b5',
    fontFamily: DEFAULT_FONT_FAMILY,
    fontSize: '14px',
  },
  tokens: DEFAULT_TOKENS,
  rules: {
    arrowheadColor: 'ifSet(lineColor, #d5d7ee)',
    ...gitLabelRules('invert(lightenHsl(#1f2020, 16%))', '#8a8ff5'),
  },
  values: {
    dropShadow: 'none',
    titleColor: '#a3a7c6',
    mutedTextColor: '#c5c8e2',
    primaryBorderColor: '#8a8ff5',
    frameBorder: '#4a4d86',
    clusterBorder: '#34374f',
    noteBkgColor: '#3a3214',
    noteBorderColor: '#a8893a',
    noteTextColor: '#f5e6b8',
    mutedBkg: '#34377a',
    mutedBorder: '#8a8ff5',
    rowBkg: '#1b1c2c',
    rowAltBkg: '#20223a',
    // Data colours (`cScale`, `pie`) are the same pastel shades as light mode, so labels on them
    // take navy ink (`#1f2240`, contrast >= 7.29) rather than light text.
    seriesTextColor: '#1f2240',
    errorBkgColor: '#201f1f',
    errorTextColor: '#e8e9f7',
    gradientStart: '#0042eb',
    gradientStop: '#eb0042',
  },
  palettes: {
    plotColorArray: BASE_PLOT,
    borderColorArray: DARK_BORDER,
    bkgColorArray: DARK_BKG,
    clusterBorderArray: DARK_CLUSTER_BORDER,
    clusterBkgArray: DARK_CLUSTER_BKG,
    cScale: DEFAULT_DATA,
    cScaleInv: INVERTED_SCALE,
    // Navy ink on the pastel data colours by default; still follows an author's `scaleLabelColor` (D334).
    cScaleLabel: paletteSlots(() => 'ifSet(scaleLabelColor, #1f2240)'),
    seriesColorArray: [...paletteSlots((i) => `cScale${i}`), ...DARK_BKG.slice(0, 8)],
    ...gitPalettes(GIT_SOURCES),
  },
  darkModePalettes: gitPalettes(GIT_SOURCES, 'lightenHsl', 'black'),
};

export default theme;
