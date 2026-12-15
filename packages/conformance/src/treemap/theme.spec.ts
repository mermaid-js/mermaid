/**
 * #514: the colours and sizes a treemap draws with, against v12 12.2.0 in all eleven themes
 * (D151: v12 is the oracle), and base with `darkMode` (T4's note):
 *
 * - the shared `cScale` and `cScaleLabel` palettes (core's, D258) and treemap's own
 *   `cScalePeer0`–`cScalePeer11` (its table, D406) against v12's `getThemeVariables()`, which
 *   v12's renderer read slot by slot (`renderer.ts:79-123`);
 * - `treemapTitleColor` and `treemapTitleFontSize` (D407) against the `.treemapTitle` rule
 *   v12's own treemap `styles()` writes for the theme (the only rule of v12's `<style>` that
 *   took effect), read back from its CSS.
 *
 * Colours compare per channel within 1.5 (v12 kept HSL fractions, v13 rounds to bytes). Every
 * value that differs is in `DIFFERENCES` with its decision, and the list has to match the
 * differences found exactly, so none is unlisted and none is stale:
 * - D406, D541: `default` and `forest` derive v12's peers as `darken(cScale<i>, 25)`, slots 1
 *   and 2 from other colours; v13 takes the light family rule `darkenHsl(cScale<i>, 10%)`;
 * - D406, the `dark` trait: `redux-dark`, `redux-dark-color` and `neo-dark` are dark themes,
 *   but v12 derived their peers with the light branch (they set no `darkMode`); v13 takes the
 *   dark rule `lightenHsl(cScale<i>, 10%)`;
 * - core's own values, which treemap reads and does not own: `titleColor` in `base` and the
 *   redux light themes (core's `contrast(clusterBkg, textColor, background)` rule, R-THEME-9),
 *   which `treemapTitleColor` follows (D407); `cScaleLabel8` in `redux-dark` (D544); and the
 *   labels of base under `darkMode` (D258, D334: the theme keeps its `scaleLabelColor`).
 *
 * Under an author `cScale4` and `cScalePeer3`, the same list holds but for `cScalePeer3` (drawn
 * as given in both), plus `OVERRIDE_DIFFERENCES`, matched as exactly: the peer v12 drew for the
 * author's slot by another rule than the theme's own (`redux`, `base`, `neo`).
 */
import { treemap } from '@mermaid-js/diagram-treemap';
import {
  createTheme,
  parseColor,
  loadTheme,
  type DiagramThemeTable,
  type Rgba,
  type Theme,
  type ThemeName,
} from '@mermaid-js/core/theme';
import { describe, expect, it } from 'vitest';
import { v12Table, varies, type V12Table, V12_THEME_NAMES } from '../v12-calls.ts';

/**
 * v12 12.2.0's resolved theme variables (`getConfig().themeVariables`) that this spec reads, per
 * theme, each value with no override and the overrides that change it (D654’s form); printed once
 * from v12 (#1613, D863).
 */
const V12_VARS: V12Table = {
  overrides: ['{"darkMode":true}', '{"cScalePeer3":"#123456","cScale4":"#336699"}'],
  themes: {
    'redux-color': {
      cScale0: '#f4a8ff',
      cScale1: '#46ecd5',
      cScale2: '#ffb86a',
      cScale3: '#dab2ff',
      cScale4: varies({
        none: '#7bf1a8',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#336699',
      }),
      cScale5: '#c4b4ff',
      cScale6: '#ffa2a2',
      cScale7: '#ffdf20',
      cScale8: '#a3b3ff',
      cScale9: '#bbf451',
      cScale10: '#74d4ff',
      cScale11: '#ffa1ad',
      cScaleLabel0: '#28253D',
      cScaleLabel1: '#28253D',
      cScaleLabel2: '#28253D',
      cScaleLabel3: '#28253D',
      cScaleLabel4: '#28253D',
      cScaleLabel5: '#28253D',
      cScaleLabel6: '#28253D',
      cScaleLabel7: '#28253D',
      cScaleLabel8: '#28253D',
      cScaleLabel9: '#28253D',
      cScaleLabel10: '#28253D',
      cScaleLabel11: '#28253D',
      cScalePeer0: 'hsl(292.4137931034, 100%, 72.9411764706%)',
      cScalePeer1: 'hsl(171.686746988, 81.3725490196%, 50%)',
      cScalePeer2: 'hsl(31.4093959732, 100%, 60.7843137255%)',
      cScalePeer3: varies({
        none: 'hsl(271.1688311688, 100%, 74.9019607843%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#123456',
      }),
      cScalePeer4: varies({
        none: 'hsl(142.8813559322, 80.8219178082%, 61.3725490196%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': 'hsl(210, 50%, 30%)',
      }),
      cScalePeer5: 'hsl(252.8, 100%, 75.2941176471%)',
      cScalePeer6: 'hsl(0, 100%, 71.7647058824%)',
      cScalePeer7: 'hsl(51.3901345291, 100%, 46.2745098039%)',
      cScalePeer8: 'hsl(229.5652173913, 100%, 71.9607843137%)',
      cScalePeer9: 'hsl(80.981595092, 88.1081081081%, 53.7254901961%)',
      cScalePeer10: 'hsl(198.5611510791, 100%, 62.7450980392%)',
      cScalePeer11: 'hsl(352.3404255319, 100%, 71.568627451%)',
    },
    redux: {
      cScale0: 'hsl(0, 0%, 75%)',
      cScale1: 'hsl(0, 0%, 75%)',
      cScale2: 'hsl(0, 0%, 75%)',
      cScale3: 'hsl(0, 0%, 75%)',
      cScale4: varies({
        none: 'hsl(0, 0%, 75%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#336699',
      }),
      cScale5: 'hsl(0, 0%, 75%)',
      cScale6: 'hsl(0, 0%, 75%)',
      cScale7: 'hsl(0, 0%, 75%)',
      cScale8: 'hsl(0, 0%, 75%)',
      cScale9: 'hsl(0, 0%, 75%)',
      cScale10: 'hsl(0, 0%, 75%)',
      cScale11: 'hsl(0, 0%, 75%)',
      cScaleLabel0: '#28253D',
      cScaleLabel1: '#28253D',
      cScaleLabel2: '#28253D',
      cScaleLabel3: '#28253D',
      cScaleLabel4: '#28253D',
      cScaleLabel5: '#28253D',
      cScaleLabel6: '#28253D',
      cScaleLabel7: '#28253D',
      cScaleLabel8: '#28253D',
      cScaleLabel9: '#28253D',
      cScaleLabel10: '#28253D',
      cScaleLabel11: '#28253D',
      cScalePeer0: 'hsl(0, 0%, 65%)',
      cScalePeer1: 'hsl(0, 0%, 65%)',
      cScalePeer2: 'hsl(0, 0%, 65%)',
      cScalePeer3: varies({
        none: 'hsl(0, 0%, 65%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#123456',
      }),
      cScalePeer4: 'hsl(0, 0%, 65%)',
      cScalePeer5: 'hsl(0, 0%, 65%)',
      cScalePeer6: 'hsl(0, 0%, 65%)',
      cScalePeer7: 'hsl(0, 0%, 65%)',
      cScalePeer8: 'hsl(0, 0%, 65%)',
      cScalePeer9: 'hsl(0, 0%, 65%)',
      cScalePeer10: 'hsl(0, 0%, 65%)',
      cScalePeer11: 'hsl(0, 0%, 65%)',
    },
    'redux-dark': {
      cScale0: 'hsl(180, 1.5873015873%, 0%)',
      cScale1: 'hsl(180, 1.5873015873%, 3.3529411765%)',
      cScale2: 'hsl(20, 1.5873015873%, 0%)',
      cScale3: 'hsl(210, 1.5873015873%, 0%)',
      cScale4: varies({
        none: 'hsl(240, 1.5873015873%, 0%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#336699',
      }),
      cScale5: 'hsl(270, 1.5873015873%, 0%)',
      cScale6: 'hsl(300, 1.5873015873%, 0%)',
      cScale7: 'hsl(330, 1.5873015873%, 0%)',
      cScale8: 'hsl(30, 1.5873015873%, 75%)',
      cScale9: 'hsl(90, 1.5873015873%, 0%)',
      cScale10: 'hsl(120, 1.5873015873%, 0%)',
      cScale11: 'hsl(150, 1.5873015873%, 0%)',
      cScaleLabel0: '#e0dfdf',
      cScaleLabel1: '#e0dfdf',
      cScaleLabel2: '#e0dfdf',
      cScaleLabel3: '#e0dfdf',
      cScaleLabel4: '#e0dfdf',
      cScaleLabel5: '#e0dfdf',
      cScaleLabel6: '#e0dfdf',
      cScaleLabel7: '#e0dfdf',
      cScaleLabel8: '#e0dfdf',
      cScaleLabel9: '#e0dfdf',
      cScaleLabel10: '#e0dfdf',
      cScaleLabel11: '#e0dfdf',
      cScalePeer0: 'hsl(180, 1.5873015873%, 0%)',
      cScalePeer1: 'hsl(180, 1.5873015873%, 0%)',
      cScalePeer2: 'hsl(20, 1.5873015873%, 0%)',
      cScalePeer3: varies({
        none: 'hsl(210, 1.5873015873%, 0%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#123456',
      }),
      cScalePeer4: varies({
        none: 'hsl(240, 1.5873015873%, 0%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': 'hsl(210, 50%, 5%)',
      }),
      cScalePeer5: 'hsl(270, 1.5873015873%, 0%)',
      cScalePeer6: 'hsl(300, 1.5873015873%, 0%)',
      cScalePeer7: 'hsl(330, 1.5873015873%, 0%)',
      cScalePeer8: 'hsl(30, 1.5873015873%, 65%)',
      cScalePeer9: 'hsl(90, 1.5873015873%, 0%)',
      cScalePeer10: 'hsl(120, 1.5873015873%, 0%)',
      cScalePeer11: 'hsl(150, 1.5873015873%, 0%)',
    },
    'redux-dark-color': {
      cScale0: '#f4a8ff',
      cScale1: '#46ecd5',
      cScale2: '#ffb86a',
      cScale3: '#dab2ff',
      cScale4: varies({
        none: '#7bf1a8',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#336699',
      }),
      cScale5: '#c4b4ff',
      cScale6: '#ffa2a2',
      cScale7: '#ffdf20',
      cScale8: '#a3b3ff',
      cScale9: '#bbf451',
      cScale10: '#74d4ff',
      cScale11: '#ffa1ad',
      cScaleLabel0: 'hsl(292.4137931034, 100%, 7.9411764706%)',
      cScaleLabel1: 'hsl(171.686746988, 81.3725490196%, 0%)',
      cScaleLabel2: 'hsl(31.4093959732, 100%, 0%)',
      cScaleLabel3: 'hsl(271.1688311688, 100%, 9.9019607843%)',
      cScaleLabel4: varies({
        none: 'hsl(142.8813559322, 80.8219178082%, 0%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': 'hsl(210, 50%, 0%)',
      }),
      cScaleLabel5: 'hsl(252.8, 100%, 10.2941176471%)',
      cScaleLabel6: 'hsl(0, 100%, 6.7647058824%)',
      cScaleLabel7: 'hsl(51.3901345291, 100%, 0%)',
      cScaleLabel8: 'hsl(229.5652173913, 100%, 6.9607843137%)',
      cScaleLabel9: 'hsl(80.981595092, 88.1081081081%, 0%)',
      cScaleLabel10: 'hsl(198.5611510791, 100%, 0%)',
      cScaleLabel11: 'hsl(352.3404255319, 100%, 6.568627451%)',
      cScalePeer0: 'hsl(292.4137931034, 100%, 72.9411764706%)',
      cScalePeer1: 'hsl(171.686746988, 81.3725490196%, 50%)',
      cScalePeer2: 'hsl(31.4093959732, 100%, 60.7843137255%)',
      cScalePeer3: varies({
        none: 'hsl(271.1688311688, 100%, 74.9019607843%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#123456',
      }),
      cScalePeer4: varies({
        none: 'hsl(142.8813559322, 80.8219178082%, 61.3725490196%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': 'hsl(210, 50%, 30%)',
      }),
      cScalePeer5: 'hsl(252.8, 100%, 75.2941176471%)',
      cScalePeer6: 'hsl(0, 100%, 71.7647058824%)',
      cScalePeer7: 'hsl(51.3901345291, 100%, 46.2745098039%)',
      cScalePeer8: 'hsl(229.5652173913, 100%, 71.9607843137%)',
      cScalePeer9: 'hsl(80.981595092, 88.1081081081%, 53.7254901961%)',
      cScalePeer10: 'hsl(198.5611510791, 100%, 62.7450980392%)',
      cScalePeer11: 'hsl(352.3404255319, 100%, 71.568627451%)',
    },
    default: {
      cScale0: 'hsl(240, 100%, 76.2745098039%)',
      cScale1: 'hsl(60, 100%, 73.5294117647%)',
      cScale2: 'hsl(80, 100%, 76.2745098039%)',
      cScale3: 'hsl(270, 100%, 76.2745098039%)',
      cScale4: varies({
        none: 'hsl(300, 100%, 76.2745098039%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#336699',
      }),
      cScale5: 'hsl(330, 100%, 76.2745098039%)',
      cScale6: 'hsl(0, 100%, 76.2745098039%)',
      cScale7: 'hsl(30, 100%, 76.2745098039%)',
      cScale8: 'hsl(90, 100%, 76.2745098039%)',
      cScale9: 'hsl(150, 100%, 76.2745098039%)',
      cScale10: 'hsl(180, 100%, 76.2745098039%)',
      cScale11: 'hsl(210, 100%, 76.2745098039%)',
      cScaleLabel0: '#ffffff',
      cScaleLabel1: 'black',
      cScaleLabel2: 'black',
      cScaleLabel3: '#ffffff',
      cScaleLabel4: 'black',
      cScaleLabel5: 'black',
      cScaleLabel6: 'black',
      cScaleLabel7: 'black',
      cScaleLabel8: 'black',
      cScaleLabel9: 'black',
      cScaleLabel10: 'black',
      cScaleLabel11: 'black',
      cScalePeer0: 'hsl(240, 100%, 61.2745098039%)',
      cScalePeer1: 'hsl(60, 100%, 48.5294117647%)',
      cScalePeer2: 'hsl(80, 100%, 56.2745098039%)',
      cScalePeer3: varies({
        none: 'hsl(270, 100%, 61.2745098039%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#123456',
      }),
      cScalePeer4: 'hsl(300, 100%, 61.2745098039%)',
      cScalePeer5: 'hsl(330, 100%, 61.2745098039%)',
      cScalePeer6: 'hsl(0, 100%, 61.2745098039%)',
      cScalePeer7: 'hsl(30, 100%, 61.2745098039%)',
      cScalePeer8: 'hsl(90, 100%, 61.2745098039%)',
      cScalePeer9: 'hsl(150, 100%, 61.2745098039%)',
      cScalePeer10: 'hsl(180, 100%, 61.2745098039%)',
      cScalePeer11: 'hsl(210, 100%, 61.2745098039%)',
    },
    dark: {
      cScale0: '#1f2020',
      cScale1: '#0b0000',
      cScale2: '#4d1037',
      cScale3: '#3f5258',
      cScale4: varies({
        none: '#4f2f1b',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#336699',
      }),
      cScale5: '#6e0a0a',
      cScale6: '#3b0048',
      cScale7: '#995a01',
      cScale8: '#154706',
      cScale9: '#161722',
      cScale10: '#00296f',
      cScale11: '#01629c',
      cScaleLabel0: 'lightgrey',
      cScaleLabel1: 'lightgrey',
      cScaleLabel2: 'lightgrey',
      cScaleLabel3: 'lightgrey',
      cScaleLabel4: 'lightgrey',
      cScaleLabel5: 'lightgrey',
      cScaleLabel6: 'lightgrey',
      cScaleLabel7: 'lightgrey',
      cScaleLabel8: 'lightgrey',
      cScaleLabel9: 'lightgrey',
      cScaleLabel10: 'lightgrey',
      cScaleLabel11: 'lightgrey',
      cScalePeer0: 'hsl(180, 1.5873015873%, 22.3529411765%)',
      cScalePeer1: 'hsl(0, 100%, 12.1568627451%)',
      cScalePeer2: 'hsl(321.6393442623, 65.5913978495%, 28.2352941176%)',
      cScalePeer3: varies({
        none: 'hsl(194.4, 16.5562913907%, 39.6078431373%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#123456',
      }),
      cScalePeer4: varies({
        none: 'hsl(23.0769230769, 49.0566037736%, 30.7843137255%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': 'hsl(210, 50%, 50%)',
      }),
      cScalePeer5: 'hsl(0, 83.3333333333%, 33.5294117647%)',
      cScalePeer6: 'hsl(289.1666666667, 100%, 24.1176470588%)',
      cScalePeer7: 'hsl(35.1315789474, 98.7012987013%, 40.1960784314%)',
      cScalePeer8: 'hsl(106.1538461538, 84.4155844156%, 25.0980392157%)',
      cScalePeer9: 'hsl(235, 21.4285714286%, 20.9803921569%)',
      cScalePeer10: 'hsl(217.8378378378, 100%, 31.7647058824%)',
      cScalePeer11: 'hsl(202.4516129032, 98.7261146497%, 40.7843137255%)',
    },
    forest: {
      cScale0: 'hsl(78.1578947368, 58.4615384615%, 64.5098039216%)',
      cScale1: 'hsl(98.961038961, 100%, 74.9019607843%)',
      cScale2: 'hsl(78.1578947368, 58.4615384615%, 74.5098039216%)',
      cScale3: 'hsl(108.1578947368, 58.4615384615%, 64.5098039216%)',
      cScale4: varies({
        none: 'hsl(138.1578947368, 58.4615384615%, 64.5098039216%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#336699',
      }),
      cScale5: 'hsl(168.1578947368, 58.4615384615%, 64.5098039216%)',
      cScale6: 'hsl(198.1578947368, 58.4615384615%, 64.5098039216%)',
      cScale7: 'hsl(228.1578947368, 58.4615384615%, 64.5098039216%)',
      cScale8: 'hsl(288.1578947368, 58.4615384615%, 64.5098039216%)',
      cScale9: 'hsl(348.1578947368, 58.4615384615%, 64.5098039216%)',
      cScale10: 'hsl(18.1578947368, 58.4615384615%, 64.5098039216%)',
      cScale11: 'hsl(48.1578947368, 58.4615384615%, 64.5098039216%)',
      cScaleLabel0: 'black',
      cScaleLabel1: 'black',
      cScaleLabel2: 'black',
      cScaleLabel3: 'black',
      cScaleLabel4: 'black',
      cScaleLabel5: 'black',
      cScaleLabel6: 'black',
      cScaleLabel7: 'black',
      cScaleLabel8: 'black',
      cScaleLabel9: 'black',
      cScaleLabel10: 'black',
      cScaleLabel11: 'black',
      cScalePeer0: 'hsl(78.1578947368, 58.4615384615%, 39.5098039216%)',
      cScalePeer1: 'hsl(98.961038961, 100%, 39.9019607843%)',
      cScalePeer2: 'hsl(78.1578947368, 58.4615384615%, 44.5098039216%)',
      cScalePeer3: varies({
        none: 'hsl(108.1578947368, 58.4615384615%, 39.5098039216%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#123456',
      }),
      cScalePeer4: varies({
        none: 'hsl(138.1578947368, 58.4615384615%, 39.5098039216%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': 'hsl(210, 50%, 5%)',
      }),
      cScalePeer5: 'hsl(168.1578947368, 58.4615384615%, 39.5098039216%)',
      cScalePeer6: 'hsl(198.1578947368, 58.4615384615%, 39.5098039216%)',
      cScalePeer7: 'hsl(228.1578947368, 58.4615384615%, 39.5098039216%)',
      cScalePeer8: 'hsl(288.1578947368, 58.4615384615%, 39.5098039216%)',
      cScalePeer9: 'hsl(348.1578947368, 58.4615384615%, 39.5098039216%)',
      cScalePeer10: 'hsl(18.1578947368, 58.4615384615%, 39.5098039216%)',
      cScalePeer11: 'hsl(48.1578947368, 58.4615384615%, 39.5098039216%)',
    },
    neutral: {
      cScale0: '#555',
      cScale1: '#F4F4F4',
      cScale2: '#555',
      cScale3: '#BBB',
      cScale4: varies({
        none: '#777',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#336699',
      }),
      cScale5: '#999',
      cScale6: '#DDD',
      cScale7: '#FFF',
      cScale8: '#DDD',
      cScale9: '#BBB',
      cScale10: '#999',
      cScale11: '#777',
      cScaleLabel0: '#F4F4F4',
      cScaleLabel1: '#333',
      cScaleLabel2: '#F4F4F4',
      cScaleLabel3: '#333',
      cScaleLabel4: '#333',
      cScaleLabel5: '#333',
      cScaleLabel6: '#333',
      cScaleLabel7: '#333',
      cScaleLabel8: '#333',
      cScaleLabel9: '#333',
      cScaleLabel10: '#333',
      cScaleLabel11: '#333',
      cScalePeer0: 'hsl(0, 0%, 23.3333333333%)',
      cScalePeer1: 'hsl(0, 0%, 85.6862745098%)',
      cScalePeer2: 'hsl(0, 0%, 23.3333333333%)',
      cScalePeer3: varies({
        none: 'hsl(0, 0%, 63.3333333333%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#123456',
      }),
      cScalePeer4: varies({
        none: 'hsl(0, 0%, 36.6666666667%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': 'hsl(210, 50%, 30%)',
      }),
      cScalePeer5: 'hsl(0, 0%, 50%)',
      cScalePeer6: 'hsl(0, 0%, 76.6666666667%)',
      cScalePeer7: 'hsl(0, 0%, 90%)',
      cScalePeer8: 'hsl(0, 0%, 76.6666666667%)',
      cScalePeer9: 'hsl(0, 0%, 63.3333333333%)',
      cScalePeer10: 'hsl(0, 0%, 50%)',
      cScalePeer11: 'hsl(0, 0%, 36.6666666667%)',
    },
    base: {
      cScale0: varies({
        none: 'hsl(40.5882352941, 100%, 68.3333333333%)',
        '{"darkMode":true}': 'hsl(40.5882352941, 100%, 18.3333333333%)',
      }),
      cScale1: varies({
        none: 'hsl(-79.4117647059, 100%, 68.3333333333%)',
        '{"darkMode":true}': 'hsl(-79.4117647059, 100%, 18.3333333333%)',
      }),
      cScale2: varies({
        none: 'hsl(220.5882352941, 100%, 73.3333333333%)',
        '{"darkMode":true}': 'hsl(220.5882352941, 100%, 23.3333333333%)',
      }),
      cScale3: varies({
        none: 'hsl(70.5882352941, 100%, 68.3333333333%)',
        '{"darkMode":true}': 'hsl(70.5882352941, 100%, 18.3333333333%)',
      }),
      cScale4: varies({
        none: 'hsl(100.5882352941, 100%, 68.3333333333%)',
        '{"darkMode":true}': 'hsl(100.5882352941, 100%, 18.3333333333%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#336699',
      }),
      cScale5: varies({
        none: 'hsl(130.5882352941, 100%, 68.3333333333%)',
        '{"darkMode":true}': 'hsl(130.5882352941, 100%, 18.3333333333%)',
      }),
      cScale6: varies({
        none: 'hsl(160.5882352941, 100%, 68.3333333333%)',
        '{"darkMode":true}': 'hsl(160.5882352941, 100%, 18.3333333333%)',
      }),
      cScale7: varies({
        none: 'hsl(190.5882352941, 100%, 68.3333333333%)',
        '{"darkMode":true}': 'hsl(190.5882352941, 100%, 18.3333333333%)',
      }),
      cScale8: varies({
        none: 'hsl(250.5882352941, 100%, 75%)',
        '{"darkMode":true}': 'hsl(250.5882352941, 100%, 25%)',
      }),
      cScale9: varies({
        none: 'hsl(310.5882352941, 100%, 68.3333333333%)',
        '{"darkMode":true}': 'hsl(310.5882352941, 100%, 18.3333333333%)',
      }),
      cScale10: varies({
        none: 'hsl(340.5882352941, 100%, 68.3333333333%)',
        '{"darkMode":true}': 'hsl(340.5882352941, 100%, 18.3333333333%)',
      }),
      cScale11: varies({
        none: 'hsl(10.5882352941, 100%, 68.3333333333%)',
        '{"darkMode":true}': 'hsl(10.5882352941, 100%, 18.3333333333%)',
      }),
      cScaleLabel0: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
      }),
      cScaleLabel1: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
      }),
      cScaleLabel2: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
      }),
      cScaleLabel3: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
      }),
      cScaleLabel4: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
      }),
      cScaleLabel5: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
      }),
      cScaleLabel6: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
      }),
      cScaleLabel7: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
      }),
      cScaleLabel8: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
      }),
      cScaleLabel9: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
      }),
      cScaleLabel10: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
      }),
      cScaleLabel11: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
      }),
      cScalePeer0: varies({
        none: 'hsl(40.5882352941, 100%, 58.3333333333%)',
        '{"darkMode":true}': 'hsl(40.5882352941, 100%, 28.3333333333%)',
      }),
      cScalePeer1: varies({
        none: 'hsl(-79.4117647059, 100%, 58.3333333333%)',
        '{"darkMode":true}': 'hsl(-79.4117647059, 100%, 28.3333333333%)',
      }),
      cScalePeer2: varies({
        none: 'hsl(220.5882352941, 100%, 63.3333333333%)',
        '{"darkMode":true}': 'hsl(220.5882352941, 100%, 33.3333333333%)',
      }),
      cScalePeer3: varies({
        none: 'hsl(70.5882352941, 100%, 58.3333333333%)',
        '{"darkMode":true}': 'hsl(70.5882352941, 100%, 28.3333333333%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#123456',
      }),
      cScalePeer4: varies({
        none: 'hsl(100.5882352941, 100%, 58.3333333333%)',
        '{"darkMode":true}': 'hsl(100.5882352941, 100%, 28.3333333333%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': 'hsl(210, 50%, 5%)',
      }),
      cScalePeer5: varies({
        none: 'hsl(130.5882352941, 100%, 58.3333333333%)',
        '{"darkMode":true}': 'hsl(130.5882352941, 100%, 28.3333333333%)',
      }),
      cScalePeer6: varies({
        none: 'hsl(160.5882352941, 100%, 58.3333333333%)',
        '{"darkMode":true}': 'hsl(160.5882352941, 100%, 28.3333333333%)',
      }),
      cScalePeer7: varies({
        none: 'hsl(190.5882352941, 100%, 58.3333333333%)',
        '{"darkMode":true}': 'hsl(190.5882352941, 100%, 28.3333333333%)',
      }),
      cScalePeer8: varies({
        none: 'hsl(250.5882352941, 100%, 65%)',
        '{"darkMode":true}': 'hsl(250.5882352941, 100%, 35%)',
      }),
      cScalePeer9: varies({
        none: 'hsl(310.5882352941, 100%, 58.3333333333%)',
        '{"darkMode":true}': 'hsl(310.5882352941, 100%, 28.3333333333%)',
      }),
      cScalePeer10: varies({
        none: 'hsl(340.5882352941, 100%, 58.3333333333%)',
        '{"darkMode":true}': 'hsl(340.5882352941, 100%, 28.3333333333%)',
      }),
      cScalePeer11: varies({
        none: 'hsl(10.5882352941, 100%, 58.3333333333%)',
        '{"darkMode":true}': 'hsl(10.5882352941, 100%, 28.3333333333%)',
      }),
    },
    neo: {
      cScale0: 'hsl(240, 90%, 71.0784313725%)',
      cScale1: 'hsl(240, 22.2222222222%, 67.9411764706%)',
      cScale2: 'hsl(60, 90%, 75%)',
      cScale3: 'hsl(270, 90%, 71.0784313725%)',
      cScale4: varies({
        none: 'hsl(300, 90%, 71.0784313725%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#336699',
      }),
      cScale5: 'hsl(330, 90%, 71.0784313725%)',
      cScale6: 'hsl(0, 90%, 71.0784313725%)',
      cScale7: 'hsl(30, 90%, 71.0784313725%)',
      cScale8: 'hsl(90, 90%, 75%)',
      cScale9: 'hsl(150, 90%, 71.0784313725%)',
      cScale10: 'hsl(180, 90%, 71.0784313725%)',
      cScale11: 'hsl(210, 90%, 71.0784313725%)',
      cScaleLabel0: '#333',
      cScaleLabel1: '#333',
      cScaleLabel2: '#333',
      cScaleLabel3: '#333',
      cScaleLabel4: '#333',
      cScaleLabel5: '#333',
      cScaleLabel6: '#333',
      cScaleLabel7: '#333',
      cScaleLabel8: '#333',
      cScaleLabel9: '#333',
      cScaleLabel10: '#333',
      cScaleLabel11: '#333',
      cScalePeer0: 'hsl(240, 90%, 61.0784313725%)',
      cScalePeer1: 'hsl(240, 22.2222222222%, 57.9411764706%)',
      cScalePeer2: 'hsl(60, 90%, 65%)',
      cScalePeer3: varies({
        none: 'hsl(270, 90%, 61.0784313725%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#123456',
      }),
      cScalePeer4: varies({
        none: 'hsl(300, 90%, 61.0784313725%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': 'hsl(210, 50%, 5%)',
      }),
      cScalePeer5: 'hsl(330, 90%, 61.0784313725%)',
      cScalePeer6: 'hsl(0, 90%, 61.0784313725%)',
      cScalePeer7: 'hsl(30, 90%, 61.0784313725%)',
      cScalePeer8: 'hsl(90, 90%, 65%)',
      cScalePeer9: 'hsl(150, 90%, 61.0784313725%)',
      cScalePeer10: 'hsl(180, 90%, 61.0784313725%)',
      cScalePeer11: 'hsl(210, 90%, 61.0784313725%)',
    },
    'neo-dark': {
      cScale0: 'hsl(180, 1.5873015873%, 0%)',
      cScale1: 'hsl(180, 1.5873015873%, 3.3529411765%)',
      cScale2: 'hsl(20, 1.5873015873%, 0%)',
      cScale3: 'hsl(210, 1.5873015873%, 0%)',
      cScale4: varies({
        none: 'hsl(240, 1.5873015873%, 0%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#336699',
      }),
      cScale5: 'hsl(270, 1.5873015873%, 0%)',
      cScale6: 'hsl(300, 1.5873015873%, 0%)',
      cScale7: 'hsl(330, 1.5873015873%, 0%)',
      cScale8: 'hsl(30, 1.5873015873%, 75%)',
      cScale9: 'hsl(90, 1.5873015873%, 0%)',
      cScale10: 'hsl(120, 1.5873015873%, 0%)',
      cScale11: 'hsl(150, 1.5873015873%, 0%)',
      cScaleLabel0: '#e0dfdf',
      cScaleLabel1: '#e0dfdf',
      cScaleLabel2: '#e0dfdf',
      cScaleLabel3: '#e0dfdf',
      cScaleLabel4: '#e0dfdf',
      cScaleLabel5: '#e0dfdf',
      cScaleLabel6: '#e0dfdf',
      cScaleLabel7: '#e0dfdf',
      cScaleLabel8: '#e0dfdf',
      cScaleLabel9: '#e0dfdf',
      cScaleLabel10: '#e0dfdf',
      cScaleLabel11: '#e0dfdf',
      cScalePeer0: 'hsl(180, 1.5873015873%, 0%)',
      cScalePeer1: 'hsl(180, 1.5873015873%, 0%)',
      cScalePeer2: 'hsl(20, 1.5873015873%, 0%)',
      cScalePeer3: varies({
        none: 'hsl(210, 1.5873015873%, 0%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#123456',
      }),
      cScalePeer4: varies({
        none: 'hsl(240, 1.5873015873%, 0%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': 'hsl(210, 50%, 5%)',
      }),
      cScalePeer5: 'hsl(270, 1.5873015873%, 0%)',
      cScalePeer6: 'hsl(300, 1.5873015873%, 0%)',
      cScalePeer7: 'hsl(330, 1.5873015873%, 0%)',
      cScalePeer8: 'hsl(30, 1.5873015873%, 65%)',
      cScalePeer9: 'hsl(90, 1.5873015873%, 0%)',
      cScalePeer10: 'hsl(120, 1.5873015873%, 0%)',
      cScalePeer11: 'hsl(150, 1.5873015873%, 0%)',
    },
  },
};

const v12Vars = v12Table('v12Vars', V12_VARS);

/**
 * v12 12.2.0's `.treemapTitle` fill and font size, from its treemap `styles()`, per theme, each
 * value with no override and the overrides that change it (D654’s form); printed once from v12
 * (#1613, D863).
 */
const V12_TITLE: V12Table<{ fill: string; size: string }> = {
  overrides: [
    '{"darkMode":true}',
    '{"treemap":{"titleColor":"#123456","titleFontSize":"20px"}}',
    '{"cScalePeer3":"#123456","cScale4":"#336699"}',
  ],
  themes: {
    'redux-color': {
      fill: varies({
        none: '#000000',
        '{"treemap":{"titleColor":"#123456","titleFontSize":"20px"}}': '#123456',
      }),
      size: varies({
        none: '14px',
        '{"treemap":{"titleColor":"#123456","titleFontSize":"20px"}}': '20px',
      }),
    },
    redux: {
      fill: varies({
        none: '#000000',
        '{"treemap":{"titleColor":"#123456","titleFontSize":"20px"}}': '#123456',
      }),
      size: varies({
        none: '14px',
        '{"treemap":{"titleColor":"#123456","titleFontSize":"20px"}}': '20px',
      }),
    },
    'redux-dark': {
      fill: varies({
        none: 'rgb(222.9999999999, 223.6666666666, 223.9999999999)',
        '{"treemap":{"titleColor":"#123456","titleFontSize":"20px"}}': '#123456',
      }),
      size: varies({
        none: '14px',
        '{"treemap":{"titleColor":"#123456","titleFontSize":"20px"}}': '20px',
      }),
    },
    'redux-dark-color': {
      fill: varies({
        none: 'rgb(222.9999999999, 223.6666666666, 223.9999999999)',
        '{"treemap":{"titleColor":"#123456","titleFontSize":"20px"}}': '#123456',
      }),
      size: varies({
        none: '14px',
        '{"treemap":{"titleColor":"#123456","titleFontSize":"20px"}}': '20px',
      }),
    },
    default: {
      fill: varies({
        none: '#333',
        '{"treemap":{"titleColor":"#123456","titleFontSize":"20px"}}': '#123456',
      }),
      size: varies({
        none: '14px',
        '{"treemap":{"titleColor":"#123456","titleFontSize":"20px"}}': '20px',
      }),
    },
    dark: {
      fill: varies({
        none: '#F9FFFE',
        '{"treemap":{"titleColor":"#123456","titleFontSize":"20px"}}': '#123456',
      }),
      size: varies({
        none: '14px',
        '{"treemap":{"titleColor":"#123456","titleFontSize":"20px"}}': '20px',
      }),
    },
    forest: {
      fill: varies({
        none: '#333',
        '{"treemap":{"titleColor":"#123456","titleFontSize":"20px"}}': '#123456',
      }),
      size: varies({
        none: '14px',
        '{"treemap":{"titleColor":"#123456","titleFontSize":"20px"}}': '20px',
      }),
    },
    neutral: {
      fill: varies({
        none: '#333',
        '{"treemap":{"titleColor":"#123456","titleFontSize":"20px"}}': '#123456',
      }),
      size: varies({
        none: '14px',
        '{"treemap":{"titleColor":"#123456","titleFontSize":"20px"}}': '20px',
      }),
    },
    base: {
      fill: varies({
        none: 'rgb(8.5000000002, 5.7500000001, 0)',
        '{"treemap":{"titleColor":"#123456","titleFontSize":"20px"}}': '#123456',
      }),
      size: varies({
        none: '14px',
        '{"treemap":{"titleColor":"#123456","titleFontSize":"20px"}}': '20px',
      }),
    },
    neo: {
      fill: varies({
        none: '#000000',
        '{"treemap":{"titleColor":"#123456","titleFontSize":"20px"}}': '#123456',
      }),
      size: varies({
        none: '14px',
        '{"treemap":{"titleColor":"#123456","titleFontSize":"20px"}}': '20px',
      }),
    },
    'neo-dark': {
      fill: varies({
        none: 'rgb(222.9999999999, 223.6666666666, 223.9999999999)',
        '{"treemap":{"titleColor":"#123456","titleFontSize":"20px"}}': '#123456',
      }),
      size: varies({
        none: '14px',
        '{"treemap":{"titleColor":"#123456","titleFontSize":"20px"}}': '20px',
      }),
    },
  },
};

const v12Title = v12Table('v12Title', V12_TITLE);

/** A theme to compare: one of the eleven, or base with the author's `darkMode`. */
interface Case {
  readonly label: string;
  readonly theme: ThemeName;
  readonly vars?: Readonly<Record<string, unknown>>;
}
const CASES: readonly Case[] = [
  ...V12_THEME_NAMES.map((theme) => ({ label: theme, theme })),
  { label: 'base+darkMode', theme: 'base', vars: { darkMode: true } },
];

async function v13Theme(
  name: ThemeName,
  themeVariables?: Readonly<Record<string, unknown>>,
  table: DiagramThemeTable = treemap.theme
): Promise<Theme> {
  return createTheme(await loadTheme(name), {
    diagram: table,
    cssVariables: false,
    ...(themeVariables ? { themeVariables } : {}),
  });
}

const SLOTS = 12;
const slots = (prefix: string): string[] =>
  Array.from({ length: SLOTS }, (_, i) => `${prefix}${i}`);
const PEERS = slots('cScalePeer');
const COLOURS = [...slots('cScale'), ...slots('cScaleLabel'), ...PEERS, 'treemapTitleColor'];

/** v13's colour of `name`: a palette slot for the shared palettes, else the variable. */
function v13Colour(t: Theme, name: string): Rgba | undefined {
  const slot = /^(cScale|cScaleLabel)(\d+)$/.exec(name);
  return slot ? parseColor(t.palette(slot[1]!)[Number(slot[2])] ?? '') : t.rgba(name);
}

/** v12's colour of `name` in `vars`, the title's from its CSS. */
function v12Colour(c: Case, vars: Record<string, unknown>, name: string): Rgba | undefined {
  const v = name === 'treemapTitleColor' ? v12Title(c.theme, c.vars).fill : vars[name];
  return typeof v === 'string' ? parseColor(v) : undefined;
}

const near = (a: Rgba | undefined, b: Rgba | undefined): boolean =>
  a !== undefined && b !== undefined && [0, 1, 2].every((i) => Math.abs(a[i]! - b[i]!) <= 1.5);

/** The colours of one theme whose v13 value is not v12's. */
async function differing(c: Case): Promise<string[]> {
  const vars = v12Vars(c.theme, c.vars);
  const theme = await v13Theme(c.theme, c.vars);
  return COLOURS.filter((n) => !near(v13Colour(theme, n), v12Colour(c, vars, n)));
}

const D406_CLASSIC =
  'D406, D541: v12 derived it as darken(cScale<i>, 25), slots 1 and 2 from other colours; v13 the light rule darkenHsl(cScale<i>, 10%)';
const D406_DARK =
  'D406: a dark theme, where v12 took the light branch (no darkMode); v13 the dark rule lightenHsl(cScale<i>, 10%)';
const CORE_TITLE =
  'core titleColor (contrast(clusterBkg, textColor, background), R-THEME-9), which treemapTitleColor follows (D407)';
const D544 = 'core cScaleLabel (D544): black where v12’s #e0dfdf did not read on the slot';
const D334 = 'core cScaleLabel (D258, D334): base keeps its scaleLabelColor under darkMode';

const listed = (theme: string, names: readonly string[], why: string): [string, string][] =>
  names.map((n) => [`${theme}/${n}`, why]);

/**
 * The themes v12 gives `darken(…, 25)` peers (`theme-default.js`, `theme-forest.js`), as HSL
 * points under the drawn `cScale`: default's `updateColors()` runs twice and darkens each slot
 * by 10 once more after its peer is set, so its peers sit 15 under.
 */
const CLASSIC_STEP: Readonly<Record<string, number>> = { classic: 15, forest: 25 };
const CLASSIC = Object.keys(CLASSIC_STEP);
/** The dark themes v12 derived peers for with the light branch. */
const DARK_ON_LIGHT_BRANCH = ['redux-dark', 'redux-dark-color', 'neo-dark'];

/** `theme/variable` → the decision that makes v13 draw it differently from v12. */
const DIFFERENCES: Readonly<Record<string, string>> = Object.fromEntries([
  ...CLASSIC.flatMap((t) => listed(t, PEERS, D406_CLASSIC)),
  // Slot 0 of redux-dark and neo-dark is black in v12: darkening it stays black.
  ...DARK_ON_LIGHT_BRANCH.flatMap((t) => listed(t, PEERS, D406_DARK)),
  ...['base', 'base+darkMode', 'redux', 'redux-color'].flatMap((t) =>
    listed(t, ['treemapTitleColor'], CORE_TITLE)
  ),
  ...listed('redux-dark', ['cScaleLabel8'], D544),
  ...listed('base+darkMode', slots('cScaleLabel'), D334),
]);

/** The author overrides the override tests set: a peer as given, and a slot whose peer moves. */
const OVERRIDE = { cScalePeer3: '#123456', cScale4: '#336699' };

/** Why v12 drew `cScalePeer4` of the author's `cScale4` otherwise than its theme's rule. */
const V12_KEPT_PEER =
  'D406: v12 kept the theme’s own peer under an author cScale<n> (it derived the peers first); v13 derives it from the author’s slot';
const V12_35 =
  'D406: v12 darkened the author’s slot by 35 HSL points (updateColors() runs again over it); v13 by the theme’s rule';

/**
 * `theme/variable` → why v13 differs from v12 under {@link OVERRIDE} beyond `DIFFERENCES`: the
 * author's `cScale4` moved v12's `cScalePeer4` by another rule than the theme's own in `redux`
 * (not at all), `base` and `neo` (35 points). Under the override, a theme's `DIFFERENCES` hold
 * but for `cScalePeer3`, which both draw as given.
 */
const OVERRIDE_DIFFERENCES: Readonly<Record<string, string>> = {
  'redux/cScalePeer4': V12_KEPT_PEER,
  'base/cScalePeer4': V12_35,
  'neo/cScalePeer4': V12_35,
};

/** Treemap's table with the peers `step(cScale<i>, <pct>%)` under both traits. */
const peerRule = (step: 'darkenHsl' | 'lightenHsl', pct: number): DiagramThemeTable => {
  const rules = Object.fromEntries(PEERS.map((n, i) => [n, `${step}(cScale${i}, ${pct}%)`]));
  return {
    ...treemap.theme,
    rules: { light: { ...treemap.theme.rules.light, ...rules }, dark: rules },
  };
};

describe('treemap colours against v12 12.2.0 (#514, D258, D406, D407)', () => {
  it('compares every slot v12’s renderer read, and both title keys', () => {
    expect(COLOURS).toHaveLength(37);
    expect(Object.keys(treemap.theme.vars).sort()).toEqual(
      // `treemapLeafLabelColor` and `cScaleLeafLabel<n>` are v13's own (D898), and so are the
      // "tint and outline" variables and the rect tokens (D909): v12 has no value to compare
      // them with.
      [
        ...PEERS,
        ...PEERS.map((p) => p.replace('cScalePeer', 'cScaleLeafLabel')),
        ...PEERS.map((p) => p.replace('cScalePeer', 'treemapSectionFill')),
        ...PEERS.map((p) => p.replace('cScalePeer', 'treemapLeafFill')),
        'treemapTitleColor',
        'treemapTitleFontSize',
        'treemapLeafLabelColor',
        'treemapSectionLabelColor',
        'treemapTinted',
        'treemapSectionStrokeWidth',
        'treemapLeafStrokeWidth',
        'treemapSectionFillOpacity',
        'treemapSectionStrokeOpacity',
        'treemapLeafFillOpacity',
      ].sort()
    );
    expect(treemap.theme.section).toBe('treemap');
  });

  it('differs from v12 only where a decision says so, in all eleven themes and base+darkMode', async () => {
    const found: string[] = [];
    for (const c of CASES) for (const n of await differing(c)) found.push(`${c.label}/${n}`);
    expect(found.sort()).toEqual(Object.keys(DIFFERENCES).sort());
  });

  // Which of v13's two rules v12's peers equal, theme by theme: v12 lightened under a dark theme
  // (`dark`) or `darkMode` (the others) and darkened otherwise, but in default and forest.
  it.each(CASES.map((c) => [c.label, c]))(
    '%s: v12’s peers follow its branch (D406)',
    async (_label, c) => {
      const spec = await loadTheme(c.theme);
      const v13Dark = spec.dark || c.vars?.darkMode === true;
      const vars = v12Vars(c.theme, c.vars);
      const matches = async (table: DiagramThemeTable): Promise<boolean> => {
        const t = await v13Theme(c.theme, c.vars, table);
        return PEERS.every((n) => near(t.rgba(n), parseColor(String(vars[n]))));
      };
      const branch = (await matches(peerRule('lightenHsl', 10)))
        ? 'dark'
        : (await matches(peerRule('darkenHsl', 10)))
          ? 'light'
          : 'other';
      const expected = CLASSIC.includes(c.label)
        ? 'other'
        : DARK_ON_LIGHT_BRANCH.includes(c.label) || !v13Dark
          ? 'light'
          : 'dark';
      expect(branch).toBe(expected);
    }
  );

  it.each(CLASSIC.map((n) => [n]))(
    '%s: v12’s peers are darken(cScale<i>, 25), but for slots 1 and 2 (D406, D541)',
    async (name) => {
      const vars = v12Vars(name);
      const step = CLASSIC_STEP[name]!;
      const at = await v13Theme(name as ThemeName, undefined, peerRule('darkenHsl', step));
      const off = PEERS.filter((n) => !near(at.rgba(n), parseColor(String(vars[n]))));
      expect(off).toEqual(['cScalePeer1', 'cScalePeer2']);
    }
  );

  it.each(CASES.map((c) => [c.label, c]))(
    '%s: the title is 14 px, as v12’s .treemapTitle',
    async (_label, c) => {
      expect(v12Title(c.theme, c.vars).size).toBe('14px');
      expect((await v13Theme(c.theme, c.vars)).number('treemapTitleFontSize')).toBe(14);
    }
  );

  // v12 merges an author's `themeVariables` over the theme's, so a nested `treemap` value wins
  // in every theme; `styles.ts` reads `treemap.titleColor` before `titleColor` (D407).
  const NESTED = { treemap: { titleColor: '#123456', titleFontSize: '20px' } };

  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: a nested themeVariables.treemap title wins, as in v12 (D335, D407)',
    async (name) => {
      const old = v12Title(name, NESTED);
      const theme = await v13Theme(name, NESTED);
      expect(old).toEqual({ fill: '#123456', size: '20px' });
      expect(theme.value('treemapTitleColor')).toBe('#123456');
      expect(theme.number('treemapTitleFontSize')).toBe(20);
    }
  );

  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: the flat name wins over the nested key when both are set (D540)',
    async (name) => {
      const theme = await v13Theme(name, {
        treemapTitleColor: '#654321',
        treemapTitleFontSize: 30,
        treemap: { titleColor: '#123456', titleFontSize: '20px' },
      });
      expect(theme.value('treemapTitleColor')).toBe('#654321');
      expect(theme.number('treemapTitleFontSize')).toBe(30);
    }
  );

  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: an author cScalePeer<n> is drawn as given, and a cScale<n> moves its peer',
    async (name) => {
      const theme = await v13Theme(name, OVERRIDE);
      expect(theme.value('cScalePeer3')).toBe('#123456');
      expect(String(v12Vars(name, OVERRIDE).cScalePeer3).toLowerCase()).toBe('#123456');
      const plain = await v13Theme(name);
      expect(near(theme.rgba('cScalePeer4'), plain.rgba('cScalePeer4'))).toBe(false);
    }
  );

  it('under author overrides, differs from v12 only where a decision says so', async () => {
    const found: string[] = [];
    for (const theme of V12_THEME_NAMES)
      for (const n of await differing({ label: theme, theme, vars: OVERRIDE }))
        found.push(`${theme}/${n}`);
    const expected = [
      ...Object.keys(DIFFERENCES).filter(
        (k) => !k.endsWith('/cScalePeer3') && !k.startsWith('base+darkMode/')
      ),
      ...Object.keys(OVERRIDE_DIFFERENCES),
    ];
    expect(found.sort()).toEqual(expected.sort());
  });

  it('redux: v12 kept the theme’s own cScalePeer4 under an author cScale4 (D406)', () => {
    const kept = parseColor(String(v12Vars('redux', OVERRIDE).cScalePeer4));
    expect(near(kept, parseColor(String(v12Vars('redux').cScalePeer4)))).toBe(true);
  });

  it.each([['base'], ['neo']] as const)(
    '%s: v12’s cScalePeer4 is the author’s cScale4 darkened by 35 HSL points (D406)',
    async (name) => {
      const at35 = await v13Theme(name, OVERRIDE, peerRule('darkenHsl', 35));
      const drawn = parseColor(String(v12Vars(name, OVERRIDE).cScalePeer4));
      expect(near(at35.rgba('cScalePeer4'), drawn)).toBe(true);
    }
  );
});
