/**
 * #514: the colours and sizes a treemap draws with, against the expected values (D658) in all
 * eleven themes, and base with `darkMode` (T4's note):
 *
 * - the shared `cScale` and `cScaleLabel` palettes (core's, D258) and treemap's own
 *   `cScalePeer0`–`cScalePeer11` (its table, D406) against v12 12.2.0's `getThemeVariables()`,
 *   which v12's renderer reads slot by slot (`renderer.ts:79-123`);
 * - `treemapTitleColor` and `treemapTitleFontSize` (D407) against the `.treemapTitle` rule
 *   v12's own treemap `styles()` writes for the theme (the only rule of v12's `<style>` that
 *   takes effect), read back from its CSS.
 *
 * The expected values are v12's, as printed from v12, with v13's value where a decision made v13
 * differ. Colours compare exactly, each channel rounded to a byte (v12 keeps HSL fractions),
 * in every theme, and under an author `cScale4` and `cScalePeer3`. v13's values are:
 * - D406, D541: the peers of `classic` (v12's `default`) and `forest`, by the light rule
 *   `darkenHsl(cScale<i>, 10%)`, where v12 has `darken(cScale<i>, 25)` and slots 1 and 2 from
 *   other colours;
 * - D406, the `dark` trait: the peers of `redux-dark`, `redux-dark-color` and `neo-dark`, by the
 *   dark rule `lightenHsl(cScale<i>, 10%)`, where v12 takes the light branch (they set no
 *   `darkMode`);
 * - D406, under the author's `cScale4`: `cScalePeer4` by the theme's rule over the author's
 *   slot, in those five themes and in `redux` (v12 keeps the theme's own peer), `base` and `neo`
 *   (v12 darkens the author's slot by 35 HSL points);
 * - core's own values, which treemap reads and does not own: `titleColor` in `base` and the
 *   redux light themes (core's `contrast(clusterBkg, textColor, background)` rule, R-THEME-9),
 *   which `treemapTitleColor` follows (D407); `cScaleLabel8` in `redux-dark` (D544); and the
 *   labels of base under `darkMode` (D258, D334: the theme keeps its `scaleLabelColor`).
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
 * The expected theme variables this spec reads (D658), per theme, each value with no override
 * and the overrides that change it (D654’s form): v12 12.2.0's resolved theme variables
 * (`getConfig().themeVariables`), printed once from v12 (#1613, D863), with v13's value where a
 * decision of the header made v13 differ (the peers, `cScaleLabel8` of `redux-dark` and base's
 * labels under `darkMode`).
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
      cScalePeer4: varies({
        none: 'hsl(0, 0%, 65%)',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#264d73',
      }),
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
      cScaleLabel8: '#000000',
      cScaleLabel9: '#e0dfdf',
      cScaleLabel10: '#e0dfdf',
      cScaleLabel11: '#e0dfdf',
      cScalePeer0: '#191a1a',
      cScalePeer1: '#222323',
      cScalePeer2: '#1a1919',
      cScalePeer3: varies({
        none: '#191a1a',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#123456',
      }),
      cScalePeer4: varies({
        none: '#19191a',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#4080bf',
      }),
      cScalePeer5: '#1a191a',
      cScalePeer6: '#1a191a',
      cScalePeer7: '#1a191a',
      cScalePeer8: '#d9d9d8',
      cScalePeer9: '#1a1a19',
      cScalePeer10: '#191a19',
      cScalePeer11: '#191a1a',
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
      cScalePeer0: '#fadbff',
      cScalePeer1: '#74f1e0',
      cScalePeer2: '#ffd09d',
      cScalePeer3: varies({
        none: '#f3e5ff',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#123456',
      }),
      cScalePeer4: varies({
        none: '#a9f6c6',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#4080bf',
      }),
      cScalePeer5: '#ece7ff',
      cScalePeer6: '#ffd5d5',
      cScalePeer7: '#ffe653',
      cScalePeer8: '#d6ddff',
      cScalePeer9: '#cef781',
      cScalePeer10: '#a7e4ff',
      cScalePeer11: '#ffd4d9',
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
      cScalePeer0: '#5353ff',
      cScalePeer1: '#ffff45',
      cScalePeer2: '#c6ff53',
      cScalePeer3: varies({
        none: '#a853ff',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#123456',
      }),
      cScalePeer4: varies({
        none: '#ff53ff',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#264d73',
      }),
      cScalePeer5: '#ff53a8',
      cScalePeer6: '#ff5353',
      cScalePeer7: '#ffa853',
      cScalePeer8: '#a8ff53',
      cScalePeer9: '#53ffa8',
      cScalePeer10: '#53ffff',
      cScalePeer11: '#53a8ff',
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
      cScalePeer0: '#a6cf47',
      cScalePeer1: '#8bff4c',
      cScalePeer2: '#b9d970',
      cScalePeer3: varies({
        none: '#62cf47',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#123456',
      }),
      cScalePeer4: varies({
        none: '#47cf70',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#264d73',
      }),
      cScalePeer5: '#47cfb4',
      cScalePeer6: '#47a6cf',
      cScalePeer7: '#4762cf',
      cScalePeer8: '#b447cf',
      cScalePeer9: '#cf4762',
      cScalePeer10: '#cf7047',
      cScalePeer11: '#cfb447',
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
        '{"darkMode":true}': '#333333',
      }),
      cScaleLabel1: varies({
        none: '#333',
        '{"darkMode":true}': '#333333',
      }),
      cScaleLabel2: varies({
        none: '#333',
        '{"darkMode":true}': '#333333',
      }),
      cScaleLabel3: varies({
        none: '#333',
        '{"darkMode":true}': '#333333',
      }),
      cScaleLabel4: varies({
        none: '#333',
        '{"darkMode":true}': '#333333',
      }),
      cScaleLabel5: varies({
        none: '#333',
        '{"darkMode":true}': '#333333',
      }),
      cScaleLabel6: varies({
        none: '#333',
        '{"darkMode":true}': '#333333',
      }),
      cScaleLabel7: varies({
        none: '#333',
        '{"darkMode":true}': '#333333',
      }),
      cScaleLabel8: varies({
        none: '#333',
        '{"darkMode":true}': '#333333',
      }),
      cScaleLabel9: varies({
        none: '#333',
        '{"darkMode":true}': '#333333',
      }),
      cScaleLabel10: varies({
        none: '#333',
        '{"darkMode":true}': '#333333',
      }),
      cScaleLabel11: varies({
        none: '#333',
        '{"darkMode":true}': '#333333',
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
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#264d73',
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
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#264d73',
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
      cScalePeer0: '#191a1a',
      cScalePeer1: '#222323',
      cScalePeer2: '#1a1919',
      cScalePeer3: varies({
        none: '#191a1a',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#123456',
      }),
      cScalePeer4: varies({
        none: '#19191a',
        '{"cScalePeer3":"#123456","cScale4":"#336699"}': '#4080bf',
      }),
      cScalePeer5: '#1a191a',
      cScalePeer6: '#1a191a',
      cScalePeer7: '#1a191a',
      cScalePeer8: '#d9d9d8',
      cScalePeer9: '#1a1a19',
      cScalePeer10: '#191a19',
      cScalePeer11: '#191a1a',
    },
  },
};

const v12Vars = v12Table('v12Vars', V12_VARS);

/**
 * The expected `.treemapTitle` fill and font size (D658), per theme, each value with no override
 * and the overrides that change it (D654’s form): those of v12 12.2.0's treemap `styles()`,
 * printed once from v12 (#1613, D863), with v13's fill in `base`, `redux` and `redux-color`
 * (core's `titleColor`, R-THEME-9, D407).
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
        none: '#28253d',
        '{"treemap":{"titleColor":"#123456","titleFontSize":"20px"}}': '#123456',
      }),
      size: varies({
        none: '14px',
        '{"treemap":{"titleColor":"#123456","titleFontSize":"20px"}}': '20px',
      }),
    },
    redux: {
      fill: varies({
        none: '#28253d',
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
        none: '#333333',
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

/** The expected colour of `name` in `vars`, the title's from `V12_TITLE`. */
function v12Colour(c: Case, vars: Record<string, unknown>, name: string): Rgba | undefined {
  const v = name === 'treemapTitleColor' ? v12Title(c.theme, c.vars).fill : vars[name];
  return typeof v === 'string' ? parseColor(v) : undefined;
}

/** Two colours are the same when each channel rounds to the same byte. */
const sameBytes = (a: Rgba | undefined, b: Rgba | undefined): boolean =>
  a !== undefined &&
  b !== undefined &&
  [0, 1, 2].every((i) => Math.round(a[i]!) === Math.round(b[i]!));

/** The colours of one theme whose v13 value is not the expected one. */
async function differing(c: Case): Promise<string[]> {
  const vars = v12Vars(c.theme, c.vars);
  const theme = await v13Theme(c.theme, c.vars);
  return COLOURS.filter((n) => !sameBytes(v13Colour(theme, n), v12Colour(c, vars, n)));
}

/** The author overrides the override tests set: a peer as given, and a slot whose peer moves. */
const OVERRIDE = { cScalePeer3: '#123456', cScale4: '#336699' };

/** Treemap's table with the peers `step(cScale<i>, <pct>%)` under both traits. */
const peerRule = (step: 'darkenHsl' | 'lightenHsl', pct: number): DiagramThemeTable => {
  const rules = Object.fromEntries(PEERS.map((n, i) => [n, `${step}(cScale${i}, ${pct}%)`]));
  return {
    ...treemap.theme,
    rules: { light: { ...treemap.theme.rules.light, ...rules }, dark: rules },
  };
};

describe('treemap colours against the expected values (#514, D258, D406, D407, D658)', () => {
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

  it('has the expected colours in all eleven themes and base+darkMode', async () => {
    const found: string[] = [];
    for (const c of CASES) for (const n of await differing(c)) found.push(`${c.label}/${n}`);
    expect(found).toEqual([]);
  });

  // The peers are lightened under a dark theme (the `dark` trait) or `darkMode`, and darkened
  // otherwise, by 10 HSL points.
  it.each(CASES.map((c) => [c.label, c]))(
    '%s: the peers follow the theme’s branch (D406, D541)',
    async (_label, c) => {
      const spec = await loadTheme(c.theme);
      const dark = spec.dark || c.vars?.darkMode === true;
      const peers = async (table?: DiagramThemeTable): Promise<(Rgba | undefined)[]> => {
        const t = await v13Theme(c.theme, c.vars, table);
        return PEERS.map((n) => t.rgba(n));
      };
      const drawn = await peers();
      expect(drawn).toEqual(await peers(peerRule(dark ? 'lightenHsl' : 'darkenHsl', 10)));
      expect(drawn).not.toEqual(await peers(peerRule(dark ? 'darkenHsl' : 'lightenHsl', 10)));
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
      expect(sameBytes(theme.rgba('cScalePeer4'), plain.rgba('cScalePeer4'))).toBe(false);
    }
  );

  it('has the expected colours under author overrides', async () => {
    const found: string[] = [];
    for (const theme of V12_THEME_NAMES)
      for (const n of await differing({ label: theme, theme, vars: OVERRIDE }))
        found.push(`${theme}/${n}`);
    expect(found).toEqual([]);
  });
});
