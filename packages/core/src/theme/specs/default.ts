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
import { gitPalettes, gitSources } from './base-scales.ts';
import { hexSeries, INVERTED_SCALE, LABEL_SCALE, paletteSlots } from './palettes.ts';
import { REDUX_PADDING } from './geometry.ts';

/** Shape and arrowhead tokens shared by `default` and `dark` (D907). */
export const DEFAULT_TOKENS: ThemeSpec['tokens'] = {
  strokeWidth: 2,
  clusterStrokeWidth: 1,
  radius: 8,
  diamondRadius: 4,
  fontWeight: 600,
  spacing1: 4,
  spacing2: 8,
  spacing3: 16,
  arrowheadGap: 3,
  arrowheadLength: 9,
  arrowheadWidth: 8.5,
  circleArrowheadSize: 14,
  circleArrowheadGap: 3.15,
  crossArrowheadSize: 10.4,
  crossArrowheadGap: 2.96,
  crossArrowheadStrokeWidth: 2,
  ...REDUX_PADDING,
  useGradient: false,
};

/** 12-hue OKLCH data palette shared by `default` and `dark` (`cScale`, `pie`, D907). */
export const DEFAULT_DATA: readonly string[] = /* @__PURE__ */ hexSeries(
  'a9adf0fdc0dc97d176dbcafffe9db390eda592c1fd6be9fefda57ca4ddfffda199f3bfff'
);

const LIGHT_BORDER = /* @__PURE__ */ hexSeries(
  '6a6fdcb8217c4e950a8044cbda387006823b047df1117988cf55000275a3de3b3d9c36b1'
);

const LIGHT_BKG = /* @__PURE__ */ hexSeries(
  'f0f1fefeeaf2e7f5e0f2edfefdebeee2f7e5e7f1fed9f7fcffece3e1f3fefeebe9faeafe'
);

const LIGHT_CLUSTER_BORDER = /* @__PURE__ */ hexSeries(
  'd3d6e8eabbd0bad4add0c2edeebbc5b0d6b6b1cdf29dd6e0edbfaba5d2edefbcb7dcbee3'
);

const LIGHT_CLUSTER_BKG = /* @__PURE__ */ hexSeries(
  'f8f9fdfdfafbf8fcf7fbfafdfdfafaf7fcf8f9fbfdf5fcfefdfaf9f8fbfdfdfaf9fdf9fe'
);

// gitGraph keeps redux-color's git palettes until gitGraph gets its own pass (mermaid-js/mermaid#9157).
const GIT_SOURCES = gitSources('#ececfe', '#e9e9f1', 'lightenHsl(adjustHue(#ececfe, 180), 5%)');

const INK = '#1f2240';
const WHITE = '#ffffff';
const INDIGO = '#6a6fdc';

const theme: ThemeSpec = {
  name: 'default',
  dark: false,
  family: 'default',
  base: {
    primaryColor: '#f0f1fe',
    secondaryColor: '#e9f8f5',
    tertiaryColor: '#f8f9fd',
    background: WHITE,
    primaryTextColor: INK,
    lineColor: INK,
    fontFamily: DEFAULT_FONT_FAMILY,
    fontSize: '14px',
  },
  tokens: DEFAULT_TOKENS,
  values: {
    dropShadow: 'drop-shadow(0 1px 2px rgb(31 34 64 / 0.12))',
    titleColor: '#565b7a',
    mutedTextColor: '#454a68',
    primaryBorderColor: INDIGO,
    frameBorder: '#b9bdf0',
    clusterBorder: '#d3d6e8',
    noteBkgColor: '#fff7dc',
    noteBorderColor: '#e3bd5c',
    noteTextColor: '#4a3a08',
    mutedBkg: '#dfe1fb',
    mutedBorder: INDIGO,
    rowBkg: WHITE,
    rowAltBkg: '#f7f8ff',
    errorBkgColor: WHITE,
    errorTextColor: INK,
  },
  palettes: {
    borderColorArray: LIGHT_BORDER,
    bkgColorArray: LIGHT_BKG,
    clusterBorderArray: LIGHT_CLUSTER_BORDER,
    clusterBkgArray: LIGHT_CLUSTER_BKG,
    cScale: DEFAULT_DATA,
    cScaleInv: INVERTED_SCALE,
    cScaleLabel: LABEL_SCALE,
    seriesColorArray: [...paletteSlots((i) => `cScale${i}`), ...LIGHT_BKG.slice(0, 8)],
    ...gitPalettes(GIT_SOURCES),
  },
  darkModePalettes: gitPalettes(GIT_SOURCES, 'lightenHsl', 'black'),
};

export default theme;
