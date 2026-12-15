/**
 * #325: the 21 pie theme variables against v12 12.2.0's resolved `getThemeVariables()` in all
 * eleven themes (D151: v12 is the oracle). Colours compare as hex, sizes as px numbers,
 * `pieOpacity` (kind `opacity`, D221) as a number. The listed exceptions are `DIFFERENCES`: D228
 * (v12 `dark` leaves `pie12` unset, so a twelfth slice drew black; v13 gives it `cScale0`, as
 * `neutral` has) and D333(a)'s rounding artefacts, which v13 derives instead.
 */
import { createTheme, loadTheme, type Theme, type ThemeName } from '@mermaid-js/core/theme';
import { DIAGRAM_TABLES } from '../diagram-themes.ts';
import { describe, expect, it } from 'vitest';
import { hex } from '../hex.ts';
import { v12Table, varies, type V12Table, V12_THEME_NAMES } from '../v12-calls.ts';

/**
 * v12 12.2.0's resolved theme variables (`getConfig().themeVariables`) that this spec reads, per
 * theme, each value with no override and the overrides that change it (D654’s form); printed once
 * from v12 (#1613, D863).
 */
const V12_VARS: V12Table = {
  overrides: [
    '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}',
    '{"pieOpacity":"50%"}',
    '{"cScale1":"#ff0000"}',
    '{"primaryColor":"#1d3557","secondaryColor":"#a8dadc","tertiaryColor":"#f1faee"}',
  ],
  themes: {
    'redux-color': {
      pie1: varies({
        none: '#f4a8ff',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#123456',
      }),
      pie2: varies({
        none: '#46ecd5',
        '{"cScale1":"#ff0000"}': '#ff0000',
      }),
      pie3: '#ffb86a',
      pie4: '#dab2ff',
      pie5: '#7bf1a8',
      pie6: '#c4b4ff',
      pie7: '#ffa2a2',
      pie8: '#ffdf20',
      pie9: '#a3b3ff',
      pie10: '#bbf451',
      pie11: '#74d4ff',
      pie12: varies({
        none: '#ffa1ad',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#abcdef',
      }),
      pieTitleTextColor: '#28253D',
      pieSectionTextColor: '#28253D',
      pieLegendTextColor: '#28253D',
      pieStrokeColor: varies({
        none: 'black',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#ff0000',
      }),
      pieOuterStrokeColor: 'black',
      pieTitleTextSize: varies({
        none: '25px',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '30px',
      }),
      pieSectionTextSize: '17px',
      pieLegendTextSize: '17px',
      pieStrokeWidth: '2px',
      pieOuterStrokeWidth: '2px',
      pieOpacity: varies({
        none: '0.7',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}': 0.4,
        '{"pieOpacity":"50%"}': '50%',
      }),
    },
    redux: {
      pie1: varies({
        none: '#ECECFE',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#123456',
      }),
      pie2: '#E9E9F1',
      pie3: 'hsl(60, 90%, 100%)',
      pie4: 'hsl(240, 90%, 86.0784313725%)',
      pie5: 'hsl(240, 22.2222222222%, 82.9411764706%)',
      pie6: 'hsl(60, 90%, 90%)',
      pie7: 'hsl(300, 90%, 86.0784313725%)',
      pie8: 'hsl(180, 90%, 86.0784313725%)',
      pie9: 'hsl(0, 90%, 96.0784313725%)',
      pie10: 'hsl(300, 90%, 76.0784313725%)',
      pie11: 'hsl(180, 90%, 76.0784313725%)',
      pie12: varies({
        none: 'hsl(0, 90%, 86.0784313725%)',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#abcdef',
      }),
      pieTitleTextColor: '#28253D',
      pieSectionTextColor: '#28253D',
      pieLegendTextColor: '#28253D',
      pieStrokeColor: varies({
        none: 'black',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#ff0000',
      }),
      pieOuterStrokeColor: 'black',
      pieTitleTextSize: varies({
        none: '25px',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '30px',
      }),
      pieSectionTextSize: '17px',
      pieLegendTextSize: '17px',
      pieStrokeWidth: '2px',
      pieOuterStrokeWidth: '2px',
      pieOpacity: varies({
        none: '0.7',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}': 0.4,
        '{"pieOpacity":"50%"}': '50%',
      }),
    },
    'redux-dark': {
      pie1: varies({
        none: '#1f2020',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#123456',
      }),
      pie2: 'hsl(180, 1.5873015873%, 28.3529411765%)',
      pie3: 'hsl(20, 1.5873015873%, 12.3529411765%)',
      pie4: 'hsl(180, 1.5873015873%, 2.3529411765%)',
      pie6: 'hsl(20, 1.5873015873%, 2.3529411765%)',
      pie7: 'hsl(240, 1.5873015873%, 2.3529411765%)',
      pie8: 'hsl(120, 1.5873015873%, 2.3529411765%)',
      pie9: 'hsl(300, 1.5873015873%, 12.3529411765%)',
      pie10: 'hsl(240, 1.5873015873%, 0%)',
      pie11: 'hsl(120, 1.5873015873%, 0%)',
      pie12: varies({
        none: 'hsl(300, 1.5873015873%, 2.3529411765%)',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#abcdef',
      }),
      pieTitleTextColor: '#ccc',
      pieSectionTextColor: '#ccc',
      pieLegendTextColor: '#ccc',
      pieStrokeColor: varies({
        none: 'black',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#ff0000',
      }),
      pieOuterStrokeColor: 'black',
      pieTitleTextSize: varies({
        none: '25px',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '30px',
      }),
      pieSectionTextSize: '17px',
      pieLegendTextSize: '17px',
      pieStrokeWidth: '2px',
      pieOuterStrokeWidth: '2px',
      pieOpacity: varies({
        none: '0.7',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}': 0.4,
        '{"pieOpacity":"50%"}': '50%',
      }),
      pie5: 'hsl(180, 1.5873015873%, 18.3529411765%)',
    },
    'redux-dark-color': {
      pie1: varies({
        none: '#f4a8ff',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#123456',
      }),
      pie2: varies({
        none: '#46ecd5',
        '{"cScale1":"#ff0000"}': '#ff0000',
      }),
      pie3: '#ffb86a',
      pie4: '#dab2ff',
      pie5: '#7bf1a8',
      pie6: '#c4b4ff',
      pie7: '#ffa2a2',
      pie8: '#ffdf20',
      pie9: '#a3b3ff',
      pie10: '#bbf451',
      pie11: '#74d4ff',
      pie12: varies({
        none: '#ffa1ad',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#abcdef',
      }),
      pieTitleTextColor: '#ccc',
      pieSectionTextColor: '#28253D',
      pieLegendTextColor: '#ccc',
      pieStrokeColor: varies({
        none: 'black',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#ff0000',
      }),
      pieOuterStrokeColor: 'black',
      pieTitleTextSize: varies({
        none: '25px',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '30px',
      }),
      pieSectionTextSize: '17px',
      pieLegendTextSize: '17px',
      pieStrokeWidth: '2px',
      pieOuterStrokeWidth: '2px',
      pieOpacity: varies({
        none: '0.7',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}': 0.4,
        '{"pieOpacity":"50%"}': '50%',
      }),
    },
    default: {
      pie1: varies({
        none: '#ECECFF',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#123456',
      }),
      pie2: '#ffffde',
      pie4: 'hsl(240, 100%, 86.2745098039%)',
      pie5: 'hsl(60, 100%, 63.5294117647%)',
      pie7: 'hsl(300, 100%, 76.2745098039%)',
      pie8: 'hsl(180, 100%, 56.2745098039%)',
      pie9: 'hsl(0, 100%, 56.2745098039%)',
      pie10: 'hsl(300, 100%, 56.2745098039%)',
      pie11: 'hsl(150, 100%, 56.2745098039%)',
      pie12: varies({
        none: 'hsl(0, 100%, 66.2745098039%)',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#abcdef',
      }),
      pieTitleTextColor: 'black',
      pieSectionTextColor: '#333',
      pieLegendTextColor: 'black',
      pieStrokeColor: varies({
        none: 'black',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#ff0000',
      }),
      pieOuterStrokeColor: 'black',
      pieTitleTextSize: varies({
        none: '25px',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '30px',
      }),
      pieSectionTextSize: '17px',
      pieLegendTextSize: '17px',
      pieStrokeWidth: '2px',
      pieOuterStrokeWidth: '2px',
      pieOpacity: varies({
        none: '0.7',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}': 0.4,
        '{"pieOpacity":"50%"}': '50%',
      }),
      pie3: 'hsl(80, 100%, 56.2745098039%)',
      pie6: 'hsl(80, 100%, 76.2745098039%)',
    },
    dark: {
      pie1: varies({
        none: '#0b0000',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#123456',
        '{"cScale1":"#ff0000"}': '#ff0000',
      }),
      pie2: '#4d1037',
      pie3: '#3f5258',
      pie4: '#4f2f1b',
      pie5: '#6e0a0a',
      pie6: '#3b0048',
      pie7: '#995a01',
      pie8: '#154706',
      pie9: '#161722',
      pie10: '#00296f',
      pie11: '#01629c',
      pieTitleTextColor: 'lightgrey',
      pieSectionTextColor: '#ccc',
      pieLegendTextColor: 'lightgrey',
      pieStrokeColor: varies({
        none: 'black',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#ff0000',
      }),
      pieOuterStrokeColor: 'black',
      pieTitleTextSize: varies({
        none: '25px',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '30px',
      }),
      pieSectionTextSize: '17px',
      pieLegendTextSize: '17px',
      pieStrokeWidth: '2px',
      pieOuterStrokeWidth: '2px',
      pieOpacity: varies({
        none: '0.7',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}': 0.4,
        '{"pieOpacity":"50%"}': '50%',
      }),
      pie12: varies({
        none: undefined,
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#abcdef',
      }),
      cScale0: '#1f2020',
    },
    forest: {
      pie1: varies({
        none: '#cde498',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#123456',
      }),
      pie2: '#cdffb2',
      pie3: 'hsl(78.1578947368, 58.4615384615%, 84.5098039216%)',
      pie4: 'hsl(78.1578947368, 58.4615384615%, 44.5098039216%)',
      pie5: 'hsl(98.961038961, 100%, 54.9019607843%)',
      pie7: 'hsl(138.1578947368, 58.4615384615%, 64.5098039216%)',
      pie8: 'hsl(18.1578947368, 58.4615384615%, 64.5098039216%)',
      pie9: 'hsl(198.1578947368, 58.4615384615%, 74.5098039216%)',
      pie10: 'hsl(138.1578947368, 58.4615384615%, 24.5098039216%)',
      pie11: 'hsl(18.1578947368, 58.4615384615%, 24.5098039216%)',
      pie12: varies({
        none: 'hsl(198.1578947368, 58.4615384615%, 24.5098039216%)',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#abcdef',
      }),
      pieTitleTextColor: 'black',
      pieSectionTextColor: '#000000',
      pieLegendTextColor: 'black',
      pieStrokeColor: varies({
        none: 'black',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#ff0000',
      }),
      pieOuterStrokeColor: 'black',
      pieTitleTextSize: varies({
        none: '25px',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '30px',
      }),
      pieSectionTextSize: '17px',
      pieLegendTextSize: '17px',
      pieStrokeWidth: '2px',
      pieOuterStrokeWidth: '2px',
      pieOpacity: varies({
        none: '0.7',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}': 0.4,
        '{"pieOpacity":"50%"}': '50%',
      }),
      pie6: 'hsl(118.1578947368, 58.4615384615%, 44.5098039216%)',
    },
    neutral: {
      pie1: varies({
        none: '#F4F4F4',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#123456',
        '{"cScale1":"#ff0000"}': '#ff0000',
      }),
      pie2: '#555',
      pie3: '#BBB',
      pie4: '#777',
      pie5: '#999',
      pie6: '#DDD',
      pie7: '#FFF',
      pie8: '#DDD',
      pie9: '#BBB',
      pie10: '#999',
      pie11: '#777',
      pie12: varies({
        none: '#555',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#abcdef',
      }),
      pieTitleTextColor: '#333',
      pieSectionTextColor: '#000000',
      pieLegendTextColor: '#333',
      pieStrokeColor: varies({
        none: 'black',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#ff0000',
      }),
      pieOuterStrokeColor: 'black',
      pieTitleTextSize: varies({
        none: '25px',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '30px',
      }),
      pieSectionTextSize: '17px',
      pieLegendTextSize: '17px',
      pieStrokeWidth: '2px',
      pieOuterStrokeWidth: '2px',
      pieOpacity: varies({
        none: '0.7',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}': 0.4,
        '{"pieOpacity":"50%"}': '50%',
      }),
      cScale0: '#555',
    },
    base: {
      pie1: varies({
        none: '#fff4dd',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#123456',
        '{"primaryColor":"#1d3557","secondaryColor":"#a8dadc","tertiaryColor":"#f1faee"}':
          '#1d3557',
      }),
      pie2: varies({
        none: 'hsl(-79.4117647059, 100%, 93.3333333333%)',
        '{"primaryColor":"#1d3557","secondaryColor":"#a8dadc","tertiaryColor":"#f1faee"}':
          '#a8dadc',
      }),
      pie3: varies({
        none: 'hsl(220.5882352941, 100%, 98.3333333333%)',
        '{"primaryColor":"#1d3557","secondaryColor":"#a8dadc","tertiaryColor":"#f1faee"}':
          '#f1faee',
      }),
      pie4: varies({
        none: 'hsl(40.5882352941, 100%, 83.3333333333%)',
        '{"primaryColor":"#1d3557","secondaryColor":"#a8dadc","tertiaryColor":"#f1faee"}':
          'hsl(215.1724137931, 50%, 12.7450980392%)',
      }),
      pie5: varies({
        none: 'hsl(-79.4117647059, 100%, 83.3333333333%)',
        '{"primaryColor":"#1d3557","secondaryColor":"#a8dadc","tertiaryColor":"#f1faee"}':
          'hsl(182.3076923077, 42.6229508197%, 66.0784313725%)',
      }),
      pie6: varies({
        none: 'hsl(220.5882352941, 100%, 88.3333333333%)',
        '{"primaryColor":"#1d3557","secondaryColor":"#a8dadc","tertiaryColor":"#f1faee"}':
          'hsl(105, 54.5454545455%, 85.6862745098%)',
      }),
      pie7: 'hsl(100.5882352941, 100%, 83.3333333333%)',
      pie8: 'hsl(-19.4117647059, 100%, 83.3333333333%)',
      pie9: 'hsl(160.5882352941, 100%, 93.3333333333%)',
      pie10: 'hsl(100.5882352941, 100%, 73.3333333333%)',
      pie11: 'hsl(-19.4117647059, 100%, 73.3333333333%)',
      pie12: varies({
        none: 'hsl(160.5882352941, 100%, 83.3333333333%)',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#abcdef',
      }),
      pieTitleTextColor: '#333',
      pieSectionTextColor: '#333',
      pieLegendTextColor: '#333',
      pieStrokeColor: varies({
        none: 'black',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#ff0000',
      }),
      pieOuterStrokeColor: 'black',
      pieTitleTextSize: varies({
        none: '25px',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '30px',
      }),
      pieSectionTextSize: '17px',
      pieLegendTextSize: '17px',
      pieStrokeWidth: '2px',
      pieOuterStrokeWidth: '2px',
      pieOpacity: varies({
        none: '0.7',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}': 0.4,
        '{"pieOpacity":"50%"}': '50%',
      }),
    },
    neo: {
      pie1: varies({
        none: '#ECECFE',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#123456',
      }),
      pie2: '#E9E9F1',
      pie3: 'hsl(60, 90%, 100%)',
      pie4: 'hsl(240, 90%, 86.0784313725%)',
      pie5: 'hsl(240, 22.2222222222%, 82.9411764706%)',
      pie6: 'hsl(60, 90%, 90%)',
      pie7: 'hsl(300, 90%, 86.0784313725%)',
      pie8: 'hsl(180, 90%, 86.0784313725%)',
      pie9: 'hsl(0, 90%, 96.0784313725%)',
      pie10: 'hsl(300, 90%, 76.0784313725%)',
      pie11: 'hsl(180, 90%, 76.0784313725%)',
      pie12: varies({
        none: 'hsl(0, 90%, 86.0784313725%)',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#abcdef',
      }),
      pieTitleTextColor: '#333',
      pieSectionTextColor: '#333',
      pieLegendTextColor: '#333',
      pieStrokeColor: varies({
        none: 'black',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#ff0000',
      }),
      pieOuterStrokeColor: 'black',
      pieTitleTextSize: varies({
        none: '25px',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '30px',
      }),
      pieSectionTextSize: '17px',
      pieLegendTextSize: '17px',
      pieStrokeWidth: '2px',
      pieOuterStrokeWidth: '2px',
      pieOpacity: varies({
        none: '0.7',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}': 0.4,
        '{"pieOpacity":"50%"}': '50%',
      }),
    },
    'neo-dark': {
      pie1: varies({
        none: '#1f2020',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#123456',
      }),
      pie2: 'hsl(180, 1.5873015873%, 28.3529411765%)',
      pie3: 'hsl(20, 1.5873015873%, 12.3529411765%)',
      pie4: 'hsl(180, 1.5873015873%, 2.3529411765%)',
      pie6: 'hsl(20, 1.5873015873%, 2.3529411765%)',
      pie7: 'hsl(240, 1.5873015873%, 2.3529411765%)',
      pie8: 'hsl(120, 1.5873015873%, 2.3529411765%)',
      pie9: 'hsl(300, 1.5873015873%, 12.3529411765%)',
      pie10: 'hsl(240, 1.5873015873%, 0%)',
      pie11: 'hsl(120, 1.5873015873%, 0%)',
      pie12: varies({
        none: 'hsl(300, 1.5873015873%, 2.3529411765%)',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#abcdef',
      }),
      pieTitleTextColor: '#ccc',
      pieSectionTextColor: '#ccc',
      pieLegendTextColor: '#ccc',
      pieStrokeColor: varies({
        none: 'black',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '#ff0000',
      }),
      pieOuterStrokeColor: 'black',
      pieTitleTextSize: varies({
        none: '25px',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}':
          '30px',
      }),
      pieSectionTextSize: '17px',
      pieLegendTextSize: '17px',
      pieStrokeWidth: '2px',
      pieOuterStrokeWidth: '2px',
      pieOpacity: varies({
        none: '0.7',
        '{"pie1":"#123456","pie12":"#abcdef","pieStrokeColor":"#ff0000","pieTitleTextSize":"30px","pieOpacity":0.4}': 0.4,
        '{"pieOpacity":"50%"}': '50%',
      }),
      pie5: 'hsl(180, 1.5873015873%, 18.3529411765%)',
    },
  },
};

const v12Vars = v12Table('v12Vars', V12_VARS);

const SLOTS = Array.from({ length: 12 }, (_, i) => `pie${i + 1}`);
const COLOURS = [
  ...SLOTS,
  'pieTitleTextColor',
  'pieSectionTextColor',
  'pieLegendTextColor',
  'pieStrokeColor',
  'pieOuterStrokeColor',
];
const SIZES = [
  'pieTitleTextSize',
  'pieSectionTextSize',
  'pieLegendTextSize',
  'pieStrokeWidth',
  'pieOuterStrokeWidth',
];
const PIE_VARIABLES = [...COLOURS, ...SIZES, 'pieOpacity'];

/** v13's value in v12's terms: hex for a colour, a number for a size or the opacity. */
function now(t: Theme, name: string): string | number | undefined {
  return COLOURS.includes(name) ? hex(t.value(name)) : t.number(name);
}

function then(old: Record<string, unknown>, name: string): string | number | undefined {
  const v = old[name];
  return COLOURS.includes(name) ? hex(v) : Number.parseFloat(String(v));
}

/** D228: the one variable v13 sets where v12 does not, with what it is set to. */
const D228 = { theme: 'classic-dark', name: 'pie12', from: 'cScale0' } as const;

/**
 * D333(a): slots v12 stepped from its unrounded HSL base colour, which lands a few steps off the
 * hex one. v13 derives them from the theme's hex base colour, by v12's own formula (the rule).
 */
const D333A: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  classic: { pie3: 'darkenHsl(tertiaryColor, 40%)', pie6: 'darkenHsl(tertiaryColor, 20%)' },
  forest: { pie6: 'darkenHsl(adjustHue(tertiaryColor, 40), 40%)' },
  'redux-dark': { pie5: 'darkenHsl(secondaryColor, 10%)' },
  'neo-dark': { pie5: 'darkenHsl(secondaryColor, 10%)' },
};

/** Each pie variable that differs from v12, by theme, with the decision that makes it. */
const DIFFERENCES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  [D228.theme]: { [D228.name]: 'D228: v12 leaves pie12 unset; v13 gives it cScale0' },
  ...Object.fromEntries(
    Object.entries(D333A).map(([theme, slots]) => [
      theme,
      Object.fromEntries(Object.keys(slots).map((n) => [n, 'D333(a): the derived value'])),
    ])
  ),
};

describe('pie theme variables against v12 12.2.0 (#325, D221, D228)', () => {
  it('covers every pie variable v12 themes set: 12 slots, 3 texts × 2, 2 strokes × 2, opacity', () => {
    expect(PIE_VARIABLES).toHaveLength(23);
  });

  it.each(V12_THEME_NAMES.map((n) => [n]))('%s: every pie variable is v12’s', async (name) => {
    const old = v12Vars(name);
    const theme = createTheme(await loadTheme(name), {
      diagram: DIAGRAM_TABLES.pie,
      cssVariables: false,
    });
    const exception = Object.keys(DIFFERENCES[name] ?? {});
    const names = PIE_VARIABLES.filter((n) => !exception.includes(n));
    expect(Object.fromEntries(names.map((n) => [n, now(theme, n)]))).toEqual(
      Object.fromEntries(names.map((n) => [n, then(old, n)]))
    );
    // Each listed difference is one: none is stale.
    for (const n of exception) expect(now(theme, n), n).not.toBe(then(old, n));
  });

  it.each(Object.entries(D333A))(
    '%s: a v12 rounding artefact is the derived value (D333(a))',
    async (name, slots) => {
      const spec = await loadTheme(name as ThemeName);
      const theme = createTheme(spec, { diagram: DIAGRAM_TABLES.pie, cssVariables: false });
      const names = Object.keys(slots);
      const derived = createTheme(spec, {
        cssVariables: false,
        diagram: {
          vars: Object.fromEntries(
            names.map((n, i) => [`d${n}`, { alias: `d${i}`, kind: 'color' as const }])
          ),
          rules: { light: Object.fromEntries(names.map((n) => [`d${n}`, slots[n]!])) },
        },
      });
      expect(names.map((n) => now(theme, n))).toEqual(
        names.map((n) => hex(derived.value(`d${n}`)))
      );
    }
  );

  it('classic-dark: pie12 is cScale0, where v12 leaves it unset (D228)', async () => {
    const old = v12Vars(D228.theme);
    expect(old.pie12).toBeUndefined();
    const theme = createTheme(await loadTheme(D228.theme), {
      diagram: DIAGRAM_TABLES.pie,
      cssVariables: false,
    });
    expect(hex(theme.value('pie12'))).toBe(hex(old[D228.from]));
  });

  it('neutral: pie12 is cScale0 in v12 already (the shape D228 copies)', () => {
    const old = v12Vars('neutral');
    expect(hex(old.pie12)).toBe(hex(old.cScale0));
  });

  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: an author pie variable wins, as v12 re-applies overrides',
    async (name) => {
      const themeVariables = {
        pie1: '#123456',
        pie12: '#abcdef',
        pieStrokeColor: '#ff0000',
        pieTitleTextSize: '30px',
        pieOpacity: 0.4,
      };
      const old = v12Vars(name, themeVariables);
      const theme = createTheme(await loadTheme(name), {
        diagram: DIAGRAM_TABLES.pie,
        themeVariables,
        cssVariables: false,
      });
      const names = Object.keys(themeVariables);
      expect(Object.fromEntries(names.map((n) => [n, now(theme, n)]))).toEqual(
        Object.fromEntries(names.map((n) => [n, then(old, n)]))
      );
    }
  );

  // D707: v12 writes `pieOpacity` into CSS as given, where `50%` means 0.5 (#1203).
  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: pieOpacity "50%" is 0.5, as in v12’s CSS',
    async (name) => {
      const themeVariables = { pieOpacity: '50%' };
      expect(v12Vars(name, themeVariables).pieOpacity).toBe('50%');
      const warnings: string[] = [];
      const theme = createTheme(await loadTheme(name), {
        diagram: DIAGRAM_TABLES.pie,
        themeVariables,
        cssVariables: false,
        warn: (w) => warnings.push(w.code),
      });
      expect(theme.number('pieOpacity')).toBe(0.5);
      expect(warnings).toEqual([]);
    }
  );

  // D334: the slots v12 reads from `cScale` follow an author's `cScale` override (#1202).
  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: the slices follow a cScale1 override as in v12',
    async (name) => {
      const themeVariables = { cScale1: '#ff0000' };
      const old = v12Vars(name, themeVariables);
      const theme = createTheme(await loadTheme(name), {
        diagram: DIAGRAM_TABLES.pie,
        themeVariables,
        cssVariables: false,
      });
      const exception = Object.keys(DIFFERENCES[name] ?? {});
      const names = SLOTS.filter((n) => !exception.includes(n));
      expect(Object.fromEntries(names.map((n) => [n, now(theme, n)]))).toEqual(
        Object.fromEntries(names.map((n) => [n, then(old, n)]))
      );
    }
  );

  // D909: v13's own default theme and its dark counterpart, which v12 has no values for.
  describe('default and dark (D909)', () => {
    const NAMES = ['pie1', 'pie4', 'pieStroke1', 'pieStroke4', 'pieOuterStrokeColor'] as const;
    const read = async (name: ThemeName, themeVariables?: Record<string, unknown>) => {
      const theme = createTheme(await loadTheme(name), {
        diagram: DIAGRAM_TABLES.pie,
        themeVariables,
        cssVariables: false,
      });
      return {
        colours: NAMES.map((n) => hex(theme.value(n))),
        text: hex(theme.value('pieSectionTextColor')),
        opacity: theme.number('pieOpacity'),
        legendStroke: theme.number('pieLegendStrokeWidth'),
        stroke: theme.number('pieStrokeWidth'),
      };
    };

    it('default: each slot is its strong colour, half mixed into the page, and outlined in it', async () => {
      expect(await read('default')).toEqual({
        // Slot 4 keeps the purple of `cScale3` (Tailwind purple-400), not the border cyan.
        colours: ['#f4bcfc', '#e0c2fe', '#e879f9', '#c084fc', '#00000000'],
        text: '#1f2240',
        opacity: 1,
        legendStroke: 1.5,
        stroke: 2,
      });
    });

    it('dark: the strong colour is mixed 42% into the page', async () => {
      expect(await read('dark')).toEqual({
        colours: ['#6c3e7b', '#5c437c', '#e879f9', '#c084fc', '#00000000'],
        text: '#e8e9f7',
        opacity: 1,
        legendStroke: 1.5,
        stroke: 2,
      });
    });

    it('an author’s pie<n>, pieStrokeColor, pieOpacity and pieOuterStrokeColor win', async () => {
      const own = await read('default', { pie1: '#123456', pieOpacity: 0.4 });
      // The author's slot colour outlines its own slice; the other slots keep the theme's.
      expect(own.colours).toEqual(['#123456', '#e0c2fe', '#123456', '#c084fc', '#00000000']);
      expect(own.opacity).toBe(0.4);
      const strokes = await read('dark', {
        pieStrokeColor: '#ff0000',
        pieOuterStrokeColor: '#00ff00',
        textColor: '#abcdef',
        background: '#000000',
      });
      // 42% of #e879f9 in the author's black page.
      expect(strokes.colours).toEqual(['#613369', '#51376a', '#ff0000', '#ff0000', '#00ff00']);
      expect(strokes.text).toBe('#abcdef');
    });

    it.each(['redux-color', 'redux-dark-color', 'classic', 'neo'] as const)(
      '%s: no slot has an outline of its own, and the slices stay translucent',
      async (name) => {
        const theme = createTheme(await loadTheme(name), {
          diagram: DIAGRAM_TABLES.pie,
          cssVariables: false,
        });
        for (let n = 1; n <= 12; n++) expect(theme.value(`pieStroke${n}`)).toBe('currentColor');
        expect(theme.number('pieOpacity')).toBe(0.7);
        expect(theme.value('pieOuterStrokeColor')).toBe('black');
      }
    );
  });

  it('base: the slots v12 derives by lightness follow custom base colours', async () => {
    const themeVariables = {
      primaryColor: '#1d3557',
      secondaryColor: '#a8dadc',
      tertiaryColor: '#f1faee',
    };
    const old = v12Vars('base', themeVariables);
    const theme = createTheme(await loadTheme('base'), {
      diagram: DIAGRAM_TABLES.pie,
      themeVariables,
      cssVariables: false,
    });
    const derived = SLOTS.slice(0, 6);
    expect(derived.map((n) => now(theme, n))).toEqual(derived.map((n) => then(old, n)));
  });
});
