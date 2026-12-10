/**
 * `default`: the v13 default light theme (D907). Replaces v12's classic lavender theme.
 *
 * Uses a 12-hue OKLCH colour succession tuned for colour-vision deficiency (index 0 matches the
 * base indigo look), with separate softer container palettes (`clusterBorderArray`,
 * `clusterBkgArray`) so subgraphs stay quiet behind nodes, and keeps redux layout geometry so no
 * node or edge moves.
 */
import type { ThemeSpec } from '../spec.ts';
import { DEFAULT_FONT_FAMILY } from '../../text/fonts.ts';
import { gitSources } from './base-scales.ts';
import {
  BASE_PLOT,
  BASE_SECONDARY,
  INVERTED_SCALE,
  LABEL_SCALE,
  paletteSlots,
  series,
} from './palettes.ts';
import { NEO_ARROWHEADS, REDUX_PADDING } from './geometry.ts';

/** Shape and arrowhead tokens shared by `default` and `dark` (D907). */
export const DEFAULT_TOKENS: ThemeSpec['tokens'] = {
  strokeWidth: 1.5,
  clusterStrokeWidth: 1,
  radius: 8,
  rectRadius: 8,
  clusterRadius: 8,
  fontWeight: 600,
  spacing1: 4,
  spacing2: 8,
  spacing3: 16,
  ...NEO_ARROWHEADS,
  arrowheadLength: 9,
  arrowheadWidth: 8.5,
  arrowheadGap: 3,
  ...REDUX_PADDING,
  useGradient: false,
};

/** 12-hue OKLCH data palette shared by `default` and `dark` (`cScale`, `pie`, D907). */
export const DEFAULT_DATA: readonly string[] = /* @__PURE__ */ series(
  '#a9adf0 #fdc0dc #97d176 #dbcaff #fe9db3 #90eda5 #92c1fd #6be9fe #fda57c #a4ddff #fda199 #f3bfff'
);

const LIGHT_BORDER = /* @__PURE__ */ series(
  '#6a6fdc #b8217c #4e950a #8044cb #da3870 #06823b #047df1 #117988 #cf5500 #0275a3 #de3b3d #9c36b1'
);

const LIGHT_BKG = /* @__PURE__ */ series(
  '#f0f1fe #feeaf2 #e7f5e0 #f2edfe #fdebee #e2f7e5 #e7f1fe #d9f7fc #ffece3 #e1f3fe #feebe9 #faeafe'
);

const LIGHT_CLUSTER_BORDER = /* @__PURE__ */ series(
  '#d3d6e8 #eabbd0 #bad4ad #d0c2ed #eebbc5 #b0d6b6 #b1cdf2 #9dd6e0 #edbfab #a5d2ed #efbcb7 #dcbee3'
);

const LIGHT_CLUSTER_BKG = /* @__PURE__ */ series(
  '#f8f9fd #fdfafb #f8fcf7 #fbfafd #fdfafa #f7fcf8 #f9fbfd #f5fcfe #fdfaf9 #f8fbfd #fdfaf9 #fdf9fe'
);

// gitGraph keeps redux-color's git palettes until gitGraph gets its own pass (mermaid-js/mermaid#9157).
const GIT_SOURCES = gitSources('#ececfe', '#e9e9f1', 'lightenHsl(adjustHue(#ececfe, 180), 5%)');
const gitInv = (step: string): readonly string[] =>
  GIT_SOURCES.map((c, i) => `invert(${step}(ifSet(git${i}, ${c}), 25%))`);

const theme: ThemeSpec = {
  name: 'default',
  dark: false,
  family: 'default',
  base: {
    primaryColor: '#f0f1fe',
    secondaryColor: '#e9f8f5',
    tertiaryColor: '#f8f9fd',
    background: '#ffffff',
    primaryTextColor: '#1f2240',
    lineColor: '#6b7090',
    fontFamily: DEFAULT_FONT_FAMILY,
    fontSize: '14px',
  },
  tokens: DEFAULT_TOKENS,
  rules: {
    arrowheadColor: 'ifSet(lineColor, #33375a)',
    badgeTextColor: `ifSet(secondaryTextColor, invert(${BASE_SECONDARY}))`,
    badgeBkg: BASE_SECONDARY,
    calloutBorder: 'ifSet(primaryBorderColor, #6a6fdc)',
  },
  values: {
    dropShadow: 'drop-shadow(0 1px 2px rgb(31 34 64 / 0.12))',
    titleColor: '#565b7a',
    mutedTextColor: '#454a68',
    primaryBorderColor: '#6a6fdc',
    frameBorder: '#b9bdf0',
    clusterBorder: '#d3d6e8',
    noteBkgColor: '#fff7dc',
    noteBorderColor: '#e3bd5c',
    noteTextColor: '#4a3a08',
    mutedBkg: '#dfe1fb',
    mutedBorder: '#6a6fdc',
    rowBkg: '#ffffff',
    rowAltBkg: '#f7f8ff',
    errorBkgColor: '#ffffff',
    errorTextColor: '#1f2240',
    gradientStart: '#0042eb',
    gradientStop: '#eb0042',
  },
  palettes: {
    plotColorArray: BASE_PLOT,
    borderColorArray: LIGHT_BORDER,
    bkgColorArray: LIGHT_BKG,
    clusterBorderArray: LIGHT_CLUSTER_BORDER,
    clusterBkgArray: LIGHT_CLUSTER_BKG,
    cScale: DEFAULT_DATA,
    cScaleInv: INVERTED_SCALE,
    cScaleLabel: LABEL_SCALE,
    seriesColorArray: [...paletteSlots((i) => `cScale${i}`), ...LIGHT_BKG.slice(0, 8)],
    git: series('#7373f8 #9b9bbf #f9f986 #73b5f8 #73f8f8 #73f8b5 #f873f8 #f87373'),
    gitInv: gitInv('darkenHsl'),
    gitBranchLabel: GIT_SOURCES.map(() => 'scaleLabelColor'),
  },
  darkModePalettes: {
    git: GIT_SOURCES.map(() => '#ffffff'),
    gitInv: gitInv('lightenHsl'),
    gitBranchLabel: GIT_SOURCES.map(() => 'black'),
  },
};

export default theme;
