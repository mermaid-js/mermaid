/**
 * #338 (timeline T4a, D258): the `cScale`, `cScaleInv` and `cScaleLabel` palettes of every
 * built-in theme against v12 12.2.0's resolved `getThemeVariables()` (D151: v12 is the
 * oracle). The theme values match in every theme, and under base-colour, `darkMode` and
 * numbered overrides they follow v12's rule.
 */
import {
  THEME_NAMES,
  contrastRatio,
  createTheme,
  loadTheme,
  parseColor,
  type ThemeName,
} from '@mermaid-js/core/theme';
import { DIAGRAM_TABLES } from './diagram-themes.ts';
import { describe, expect, it } from 'vitest';
import { hex } from './hex.ts';
import { v12Table, varies, type V12Table } from './v12-calls.ts';

/**
 * v12 12.2.0's resolved theme variables (`getConfig().themeVariables`) that this spec reads, per
 * theme, each value with no override and the overrides that change it (D654’s form); printed once
 * from v12 (#1613, D863).
 */
const V12_VARS: V12Table = {
  overrides: [
    '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}',
    '{"primaryColor":"#3366cc"}',
    '{"darkMode":true}',
    '{"mainBkg":"#3366cc"}',
    '{"scaleLabelColor":"#3366cc"}',
    '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}',
    '{"cScale1":"#123456"}',
    '{"cScale1":"#ff0000"}',
  ],
  themes: {
    'redux-dark': {
      cScale0: varies({
        none: 'hsl(180, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(220, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(220, 60%, 25%)',
      }),
      cScale1: varies({
        none: 'hsl(180, 1.5873015873%, 3.3529411765%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(20, 60%, 25%)',
        '{"darkMode":true}': 'hsl(180, 1.5873015873%, 0%)',
        '{"cScale1":"#123456"}': '#123456',
      }),
      cScale2: varies({
        none: 'hsl(20, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(100, 60%, 25%)',
      }),
      cScale3: varies({
        none: 'hsl(210, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(250, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(250, 60%, 25%)',
      }),
      cScale4: varies({
        none: 'hsl(240, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(280, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(280, 60%, 25%)',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#123456',
      }),
      cScale5: varies({
        none: 'hsl(270, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(310, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(310, 60%, 25%)',
      }),
      cScale6: varies({
        none: 'hsl(300, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(340, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(340, 60%, 25%)',
      }),
      cScale7: varies({
        none: 'hsl(330, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(10, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(10, 60%, 25%)',
      }),
      cScale8: varies({
        none: 'hsl(30, 1.5873015873%, 75%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(70, 60%, 75%)',
        '{"primaryColor":"#3366cc"}': 'hsl(70, 60%, 75%)',
        '{"darkMode":true}': 'hsl(30, 1.5873015873%, 25%)',
      }),
      cScale9: varies({
        none: 'hsl(90, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(130, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(130, 60%, 25%)',
      }),
      cScale10: varies({
        none: 'hsl(120, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(160, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(160, 60%, 25%)',
      }),
      cScale11: varies({
        none: 'hsl(150, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(190, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(190, 60%, 25%)',
      }),
      cScaleInv0: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 204, 153)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 204, 153)',
      }),
      cScaleInv1: varies({
        none: 'rgb(246.5857142856, 246.3142857142, 246.3142857142)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(153, 204, 229.5)',
        '{"darkMode":true}': '#ffffff',
        '{"cScale1":"#123456"}': '#ffffff',
      }),
      cScaleInv2: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(204, 153, 229.5)',
      }),
      cScaleInv3: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(216.75, 229.5, 153)',
        '{"primaryColor":"#3366cc"}': 'rgb(216.75, 229.5, 153)',
      }),
      cScaleInv4: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(178.5, 229.5, 153)',
        '{"primaryColor":"#3366cc"}': 'rgb(178.5, 229.5, 153)',
      }),
      cScaleInv5: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(153, 229.5, 165.75)',
        '{"primaryColor":"#3366cc"}': 'rgb(153, 229.5, 165.75)',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#654321',
      }),
      cScaleInv6: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(153, 229.5, 204)',
        '{"primaryColor":"#3366cc"}': 'rgb(153, 229.5, 204)',
      }),
      cScaleInv7: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(153, 216.75, 229.5)',
        '{"primaryColor":"#3366cc"}': 'rgb(153, 216.75, 229.5)',
      }),
      cScaleInv8: varies({
        none: 'rgb(62.7380952381, 63.75, 64.7619047619)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(38.25, 25.5, 102)',
        '{"primaryColor":"#3366cc"}': 'rgb(38.25, 25.5, 102)',
        '{"darkMode":true}': 'rgb(190.2380952381, 191.25, 192.2619047619)',
      }),
      cScaleInv9: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 153, 216.75)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 153, 216.75)',
      }),
      cScaleInv10: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 153, 178.5)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 153, 178.5)',
      }),
      cScaleInv11: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 165.75, 153)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 165.75, 153)',
      }),
      cScaleLabel0: varies({
        none: '#e0dfdf',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel1: varies({
        none: '#e0dfdf',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel2: varies({
        none: '#e0dfdf',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel3: varies({
        none: '#e0dfdf',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel4: varies({
        none: '#e0dfdf',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel5: varies({
        none: '#e0dfdf',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel6: varies({
        none: '#e0dfdf',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#abcdef',
      }),
      cScaleLabel7: varies({
        none: '#e0dfdf',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel8: varies({
        none: '#e0dfdf',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel9: varies({
        none: '#e0dfdf',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel10: varies({
        none: '#e0dfdf',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel11: varies({
        none: '#e0dfdf',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      pie1: '#1f2020',
      pie2: 'hsl(180, 1.5873015873%, 28.3529411765%)',
      pie3: 'hsl(20, 1.5873015873%, 12.3529411765%)',
      pie4: 'hsl(180, 1.5873015873%, 2.3529411765%)',
      pie6: 'hsl(20, 1.5873015873%, 2.3529411765%)',
      pie7: 'hsl(240, 1.5873015873%, 2.3529411765%)',
      pie8: 'hsl(120, 1.5873015873%, 2.3529411765%)',
      pie9: 'hsl(300, 1.5873015873%, 12.3529411765%)',
      pie10: 'hsl(240, 1.5873015873%, 0%)',
      pie11: 'hsl(120, 1.5873015873%, 0%)',
      pie12: 'hsl(300, 1.5873015873%, 2.3529411765%)',
    },
    'redux-color': {
      cScale0: '#f4a8ff',
      cScale1: varies({
        none: '#46ecd5',
        '{"cScale1":"#123456"}': '#123456',
      }),
      cScale2: '#ffb86a',
      cScale3: '#dab2ff',
      cScale4: varies({
        none: '#7bf1a8',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#123456',
      }),
      cScale5: '#c4b4ff',
      cScale6: '#ffa2a2',
      cScale7: '#ffdf20',
      cScale8: '#a3b3ff',
      cScale9: '#bbf451',
      cScale10: '#74d4ff',
      cScale11: '#ffa1ad',
      cScaleInv0: '#0b5700',
      cScaleInv1: varies({
        none: '#b9132a',
        '{"cScale1":"#123456"}': '#edcba9',
      }),
      cScaleInv2: '#004795',
      cScaleInv3: '#254d00',
      cScaleInv4: varies({
        none: '#840e57',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#edcba9',
      }),
      cScaleInv5: varies({
        none: '#3b4b00',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#654321',
      }),
      cScaleInv6: '#005d5d',
      cScaleInv7: '#0020df',
      cScaleInv8: '#5c4c00',
      cScaleInv9: '#440bae',
      cScaleInv10: '#8b2b00',
      cScaleInv11: '#005e52',
      cScaleLabel0: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel1: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel2: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel3: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel4: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel5: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel6: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#abcdef',
      }),
      cScaleLabel7: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel8: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel9: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel10: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel11: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      pie1: '#f4a8ff',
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
      pie12: '#ffa1ad',
    },
    redux: {
      cScale0: varies({
        none: 'hsl(0, 0%, 75%)',
        '{"darkMode":true}': 'hsl(0, 0%, 25%)',
        '{"mainBkg":"#3366cc"}': 'hsl(220, 60%, 25%)',
      }),
      cScale1: varies({
        none: 'hsl(0, 0%, 75%)',
        '{"darkMode":true}': 'hsl(0, 0%, 25%)',
        '{"mainBkg":"#3366cc"}': 'hsl(220, 60%, 25%)',
        '{"cScale1":"#123456"}': '#123456',
      }),
      cScale2: varies({
        none: 'hsl(0, 0%, 75%)',
        '{"darkMode":true}': 'hsl(0, 0%, 25%)',
        '{"mainBkg":"#3366cc"}': 'hsl(220, 60%, 25%)',
      }),
      cScale3: varies({
        none: 'hsl(0, 0%, 75%)',
        '{"darkMode":true}': 'hsl(0, 0%, 25%)',
        '{"mainBkg":"#3366cc"}': 'hsl(220, 60%, 25%)',
      }),
      cScale4: varies({
        none: 'hsl(0, 0%, 75%)',
        '{"darkMode":true}': 'hsl(0, 0%, 25%)',
        '{"mainBkg":"#3366cc"}': 'hsl(220, 60%, 25%)',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#123456',
      }),
      cScale5: varies({
        none: 'hsl(0, 0%, 75%)',
        '{"darkMode":true}': 'hsl(0, 0%, 25%)',
        '{"mainBkg":"#3366cc"}': 'hsl(220, 60%, 25%)',
      }),
      cScale6: varies({
        none: 'hsl(0, 0%, 75%)',
        '{"darkMode":true}': 'hsl(0, 0%, 25%)',
        '{"mainBkg":"#3366cc"}': 'hsl(220, 60%, 25%)',
      }),
      cScale7: varies({
        none: 'hsl(0, 0%, 75%)',
        '{"darkMode":true}': 'hsl(0, 0%, 25%)',
        '{"mainBkg":"#3366cc"}': 'hsl(220, 60%, 25%)',
      }),
      cScale8: varies({
        none: 'hsl(0, 0%, 75%)',
        '{"darkMode":true}': 'hsl(0, 0%, 25%)',
        '{"mainBkg":"#3366cc"}': 'hsl(220, 60%, 25%)',
      }),
      cScale9: varies({
        none: 'hsl(0, 0%, 75%)',
        '{"darkMode":true}': 'hsl(0, 0%, 25%)',
        '{"mainBkg":"#3366cc"}': 'hsl(220, 60%, 25%)',
      }),
      cScale10: varies({
        none: 'hsl(0, 0%, 75%)',
        '{"darkMode":true}': 'hsl(0, 0%, 25%)',
        '{"mainBkg":"#3366cc"}': 'hsl(220, 60%, 25%)',
      }),
      cScale11: varies({
        none: 'hsl(0, 0%, 75%)',
        '{"darkMode":true}': 'hsl(0, 0%, 25%)',
        '{"mainBkg":"#3366cc"}': 'hsl(220, 60%, 25%)',
      }),
      cScaleInv0: varies({
        none: 'rgb(63.75, 63.75, 63.75)',
        '{"darkMode":true}': 'rgb(191.25, 191.25, 191.25)',
        '{"mainBkg":"#3366cc"}': 'rgb(229.5, 204, 153)',
      }),
      cScaleInv1: varies({
        none: 'rgb(63.75, 63.75, 63.75)',
        '{"darkMode":true}': 'rgb(191.25, 191.25, 191.25)',
        '{"mainBkg":"#3366cc"}': 'rgb(229.5, 204, 153)',
      }),
      cScaleInv2: varies({
        none: 'rgb(63.75, 63.75, 63.75)',
        '{"darkMode":true}': 'rgb(191.25, 191.25, 191.25)',
        '{"mainBkg":"#3366cc"}': 'rgb(229.5, 204, 153)',
      }),
      cScaleInv3: varies({
        none: 'rgb(63.75, 63.75, 63.75)',
        '{"darkMode":true}': 'rgb(191.25, 191.25, 191.25)',
        '{"mainBkg":"#3366cc"}': 'rgb(229.5, 204, 153)',
      }),
      cScaleInv4: varies({
        none: 'rgb(63.75, 63.75, 63.75)',
        '{"darkMode":true}': 'rgb(191.25, 191.25, 191.25)',
        '{"mainBkg":"#3366cc"}': 'rgb(229.5, 204, 153)',
      }),
      cScaleInv5: varies({
        none: 'rgb(63.75, 63.75, 63.75)',
        '{"darkMode":true}': 'rgb(191.25, 191.25, 191.25)',
        '{"mainBkg":"#3366cc"}': 'rgb(229.5, 204, 153)',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#654321',
      }),
      cScaleInv6: varies({
        none: 'rgb(63.75, 63.75, 63.75)',
        '{"darkMode":true}': 'rgb(191.25, 191.25, 191.25)',
        '{"mainBkg":"#3366cc"}': 'rgb(229.5, 204, 153)',
      }),
      cScaleInv7: varies({
        none: 'rgb(63.75, 63.75, 63.75)',
        '{"darkMode":true}': 'rgb(191.25, 191.25, 191.25)',
        '{"mainBkg":"#3366cc"}': 'rgb(229.5, 204, 153)',
      }),
      cScaleInv8: varies({
        none: 'rgb(63.75, 63.75, 63.75)',
        '{"darkMode":true}': 'rgb(191.25, 191.25, 191.25)',
        '{"mainBkg":"#3366cc"}': 'rgb(229.5, 204, 153)',
      }),
      cScaleInv9: varies({
        none: 'rgb(63.75, 63.75, 63.75)',
        '{"darkMode":true}': 'rgb(191.25, 191.25, 191.25)',
        '{"mainBkg":"#3366cc"}': 'rgb(229.5, 204, 153)',
      }),
      cScaleInv10: varies({
        none: 'rgb(63.75, 63.75, 63.75)',
        '{"darkMode":true}': 'rgb(191.25, 191.25, 191.25)',
        '{"mainBkg":"#3366cc"}': 'rgb(229.5, 204, 153)',
      }),
      cScaleInv11: varies({
        none: 'rgb(63.75, 63.75, 63.75)',
        '{"darkMode":true}': 'rgb(191.25, 191.25, 191.25)',
        '{"mainBkg":"#3366cc"}': 'rgb(229.5, 204, 153)',
      }),
      cScaleLabel0: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel1: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel2: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel3: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel4: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel5: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel6: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#abcdef',
      }),
      cScaleLabel7: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel8: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel9: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel10: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel11: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      pie1: '#ECECFE',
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
      pie12: 'hsl(0, 90%, 86.0784313725%)',
    },
    'redux-dark-color': {
      cScale0: '#f4a8ff',
      cScale1: varies({
        none: '#46ecd5',
        '{"cScale1":"#123456"}': '#123456',
      }),
      cScale2: '#ffb86a',
      cScale3: '#dab2ff',
      cScale4: varies({
        none: '#7bf1a8',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#123456',
      }),
      cScale5: '#c4b4ff',
      cScale6: '#ffa2a2',
      cScale7: '#ffdf20',
      cScale8: '#a3b3ff',
      cScale9: '#bbf451',
      cScale10: '#74d4ff',
      cScale11: '#ffa1ad',
      cScaleInv0: '#0b5700',
      cScaleInv1: varies({
        none: '#b9132a',
        '{"cScale1":"#123456"}': '#edcba9',
      }),
      cScaleInv2: '#004795',
      cScaleInv3: '#254d00',
      cScaleInv4: varies({
        none: '#840e57',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#edcba9',
      }),
      cScaleInv5: varies({
        none: '#3b4b00',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#654321',
      }),
      cScaleInv6: '#005d5d',
      cScaleInv7: '#0020df',
      cScaleInv8: '#5c4c00',
      cScaleInv9: '#440bae',
      cScaleInv10: '#8b2b00',
      cScaleInv11: '#005e52',
      cScaleLabel0: 'hsl(292.4137931034, 100%, 7.9411764706%)',
      cScaleLabel1: varies({
        none: 'hsl(171.686746988, 81.3725490196%, 0%)',
        '{"cScale1":"#123456"}': 'hsl(210, 65.3846153846%, 0%)',
      }),
      cScaleLabel2: 'hsl(31.4093959732, 100%, 0%)',
      cScaleLabel3: 'hsl(271.1688311688, 100%, 9.9019607843%)',
      cScaleLabel4: varies({
        none: 'hsl(142.8813559322, 80.8219178082%, 0%)',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}':
          'hsl(210, 65.3846153846%, 0%)',
      }),
      cScaleLabel5: 'hsl(252.8, 100%, 10.2941176471%)',
      cScaleLabel6: varies({
        none: 'hsl(0, 100%, 6.7647058824%)',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#abcdef',
      }),
      cScaleLabel7: 'hsl(51.3901345291, 100%, 0%)',
      cScaleLabel8: 'hsl(229.5652173913, 100%, 6.9607843137%)',
      cScaleLabel9: 'hsl(80.981595092, 88.1081081081%, 0%)',
      cScaleLabel10: 'hsl(198.5611510791, 100%, 0%)',
      cScaleLabel11: 'hsl(352.3404255319, 100%, 6.568627451%)',
      pie1: '#f4a8ff',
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
      pie12: '#ffa1ad',
    },
    default: {
      cScale0: 'hsl(240, 100%, 76.2745098039%)',
      cScale1: varies({
        none: 'hsl(60, 100%, 73.5294117647%)',
        '{"cScale1":"#123456"}': '#123456',
      }),
      cScale2: 'hsl(80, 100%, 76.2745098039%)',
      cScale3: 'hsl(270, 100%, 76.2745098039%)',
      cScale4: varies({
        none: 'hsl(300, 100%, 76.2745098039%)',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#123456',
      }),
      cScale5: 'hsl(330, 100%, 76.2745098039%)',
      cScale6: 'hsl(0, 100%, 76.2745098039%)',
      cScale7: 'hsl(30, 100%, 76.2745098039%)',
      cScale8: 'hsl(90, 100%, 76.2745098039%)',
      cScale9: 'hsl(150, 100%, 76.2745098039%)',
      cScale10: 'hsl(180, 100%, 76.2745098039%)',
      cScale11: 'hsl(210, 100%, 76.2745098039%)',
      cScaleInv0: 'hsl(60, 100%, 86.2745098039%)',
      cScaleInv1: 'hsl(240, 100%, 83.5294117647%)',
      cScaleInv2: 'hsl(260, 100%, 86.2745098039%)',
      cScaleInv3: 'hsl(90, 100%, 86.2745098039%)',
      cScaleInv4: 'hsl(120, 100%, 86.2745098039%)',
      cScaleInv5: varies({
        none: 'hsl(150, 100%, 86.2745098039%)',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#654321',
      }),
      cScaleInv6: 'hsl(180, 100%, 86.2745098039%)',
      cScaleInv7: 'hsl(210, 100%, 86.2745098039%)',
      cScaleInv8: 'hsl(270, 100%, 86.2745098039%)',
      cScaleInv9: 'hsl(330, 100%, 86.2745098039%)',
      cScaleInv10: 'hsl(0, 100%, 86.2745098039%)',
      cScaleInv11: 'hsl(30, 100%, 86.2745098039%)',
      cScaleLabel0: '#ffffff',
      cScaleLabel1: 'black',
      cScaleLabel2: 'black',
      cScaleLabel3: '#ffffff',
      cScaleLabel4: 'black',
      cScaleLabel5: 'black',
      cScaleLabel6: varies({
        none: 'black',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#abcdef',
      }),
      cScaleLabel7: 'black',
      cScaleLabel8: 'black',
      cScaleLabel9: 'black',
      cScaleLabel10: 'black',
      cScaleLabel11: 'black',
      pie1: '#ECECFF',
      pie2: '#ffffde',
      pie4: 'hsl(240, 100%, 86.2745098039%)',
      pie5: 'hsl(60, 100%, 63.5294117647%)',
      pie7: 'hsl(300, 100%, 76.2745098039%)',
      pie8: 'hsl(180, 100%, 56.2745098039%)',
      pie9: 'hsl(0, 100%, 56.2745098039%)',
      pie10: 'hsl(300, 100%, 56.2745098039%)',
      pie11: 'hsl(150, 100%, 56.2745098039%)',
      pie12: 'hsl(0, 100%, 66.2745098039%)',
    },
    dark: {
      cScale0: varies({
        none: '#1f2020',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#3366cc',
        '{"primaryColor":"#3366cc"}': '#3366cc',
      }),
      cScale1: varies({
        none: '#0b0000',
        '{"cScale1":"#123456"}': '#123456',
      }),
      cScale2: '#4d1037',
      cScale3: '#3f5258',
      cScale4: varies({
        none: '#4f2f1b',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#123456',
      }),
      cScale5: '#6e0a0a',
      cScale6: '#3b0048',
      cScale7: '#995a01',
      cScale8: '#154706',
      cScale9: '#161722',
      cScale10: '#00296f',
      cScale11: '#01629c',
      cScaleInv0: varies({
        none: '#e0dfdf',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#cc9933',
        '{"primaryColor":"#3366cc"}': '#cc9933',
      }),
      cScaleInv1: varies({
        none: '#f4ffff',
        '{"cScale1":"#123456"}': '#edcba9',
      }),
      cScaleInv2: '#b2efc8',
      cScaleInv3: '#c0ada7',
      cScaleInv4: varies({
        none: '#b0d0e4',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#edcba9',
      }),
      cScaleInv5: varies({
        none: '#91f5f5',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#654321',
      }),
      cScaleInv6: '#c4ffb7',
      cScaleInv7: '#66a5fe',
      cScaleInv8: '#eab8f9',
      cScaleInv9: '#e9e8dd',
      cScaleInv10: '#ffd690',
      cScaleInv11: '#fe9d63',
      cScaleLabel0: varies({
        none: 'lightgrey',
        '{"darkMode":true}': 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel1: varies({
        none: 'lightgrey',
        '{"darkMode":true}': 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel2: varies({
        none: 'lightgrey',
        '{"darkMode":true}': 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel3: varies({
        none: 'lightgrey',
        '{"darkMode":true}': 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel4: varies({
        none: 'lightgrey',
        '{"darkMode":true}': 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel5: varies({
        none: 'lightgrey',
        '{"darkMode":true}': 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel6: varies({
        none: 'lightgrey',
        '{"darkMode":true}': 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#abcdef',
      }),
      cScaleLabel7: varies({
        none: 'lightgrey',
        '{"darkMode":true}': 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel8: varies({
        none: 'lightgrey',
        '{"darkMode":true}': 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel9: varies({
        none: 'lightgrey',
        '{"darkMode":true}': 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel10: varies({
        none: 'lightgrey',
        '{"darkMode":true}': 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel11: varies({
        none: 'lightgrey',
        '{"darkMode":true}': 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      pie1: varies({
        none: '#0b0000',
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
    },
    forest: {
      cScale0: varies({
        none: 'hsl(78.1578947368, 58.4615384615%, 64.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(220, 60%, 40%)',
        '{"primaryColor":"#3366cc"}': 'hsl(220, 60%, 40%)',
      }),
      cScale1: varies({
        none: 'hsl(98.961038961, 100%, 74.9019607843%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(20, 60%, 40%)',
        '{"cScale1":"#123456"}': '#123456',
      }),
      cScale2: varies({
        none: 'hsl(78.1578947368, 58.4615384615%, 74.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(100, 60%, 40%)',
      }),
      cScale3: varies({
        none: 'hsl(108.1578947368, 58.4615384615%, 64.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(250, 60%, 40%)',
        '{"primaryColor":"#3366cc"}': 'hsl(250, 60%, 40%)',
      }),
      cScale4: varies({
        none: 'hsl(138.1578947368, 58.4615384615%, 64.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(280, 60%, 40%)',
        '{"primaryColor":"#3366cc"}': 'hsl(280, 60%, 40%)',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#123456',
      }),
      cScale5: varies({
        none: 'hsl(168.1578947368, 58.4615384615%, 64.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(310, 60%, 40%)',
        '{"primaryColor":"#3366cc"}': 'hsl(310, 60%, 40%)',
      }),
      cScale6: varies({
        none: 'hsl(198.1578947368, 58.4615384615%, 64.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(340, 60%, 40%)',
        '{"primaryColor":"#3366cc"}': 'hsl(340, 60%, 40%)',
      }),
      cScale7: varies({
        none: 'hsl(228.1578947368, 58.4615384615%, 64.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(10, 60%, 40%)',
        '{"primaryColor":"#3366cc"}': 'hsl(10, 60%, 40%)',
      }),
      cScale8: varies({
        none: 'hsl(288.1578947368, 58.4615384615%, 64.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(70, 60%, 40%)',
        '{"primaryColor":"#3366cc"}': 'hsl(70, 60%, 40%)',
      }),
      cScale9: varies({
        none: 'hsl(348.1578947368, 58.4615384615%, 64.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(130, 60%, 40%)',
        '{"primaryColor":"#3366cc"}': 'hsl(130, 60%, 40%)',
      }),
      cScale10: varies({
        none: 'hsl(18.1578947368, 58.4615384615%, 64.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(160, 60%, 40%)',
        '{"primaryColor":"#3366cc"}': 'hsl(160, 60%, 40%)',
      }),
      cScale11: varies({
        none: 'hsl(48.1578947368, 58.4615384615%, 64.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(190, 60%, 40%)',
        '{"primaryColor":"#3366cc"}': 'hsl(190, 60%, 40%)',
      }),
      cScaleInv0: varies({
        none: 'hsl(258.1578947368, 58.4615384615%, 64.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(40, 60%, 40%)',
        '{"primaryColor":"#3366cc"}': 'hsl(40, 60%, 40%)',
      }),
      cScaleInv1: varies({
        none: 'hsl(278.961038961, 100%, 74.9019607843%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(200, 60%, 40%)',
        '{"cScale1":"#123456"}': 'hsl(30, 65.3846153846%, 10.3921568627%)',
      }),
      cScaleInv2: varies({
        none: 'hsl(258.1578947368, 58.4615384615%, 74.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(280, 60%, 40%)',
      }),
      cScaleInv3: varies({
        none: 'hsl(288.1578947368, 58.4615384615%, 64.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(70, 60%, 40%)',
        '{"primaryColor":"#3366cc"}': 'hsl(70, 60%, 40%)',
      }),
      cScaleInv4: varies({
        none: 'hsl(318.1578947368, 58.4615384615%, 64.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(100, 60%, 40%)',
        '{"primaryColor":"#3366cc"}': 'hsl(100, 60%, 40%)',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}':
          'hsl(30, 65.3846153846%, 10.3921568627%)',
      }),
      cScaleInv5: varies({
        none: 'hsl(348.1578947368, 58.4615384615%, 64.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(130, 60%, 40%)',
        '{"primaryColor":"#3366cc"}': 'hsl(130, 60%, 40%)',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#654321',
      }),
      cScaleInv6: varies({
        none: 'hsl(18.1578947368, 58.4615384615%, 64.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(160, 60%, 40%)',
        '{"primaryColor":"#3366cc"}': 'hsl(160, 60%, 40%)',
      }),
      cScaleInv7: varies({
        none: 'hsl(48.1578947368, 58.4615384615%, 64.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(190, 60%, 40%)',
        '{"primaryColor":"#3366cc"}': 'hsl(190, 60%, 40%)',
      }),
      cScaleInv8: varies({
        none: 'hsl(108.1578947368, 58.4615384615%, 64.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(250, 60%, 40%)',
        '{"primaryColor":"#3366cc"}': 'hsl(250, 60%, 40%)',
      }),
      cScaleInv9: varies({
        none: 'hsl(168.1578947368, 58.4615384615%, 64.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(310, 60%, 40%)',
        '{"primaryColor":"#3366cc"}': 'hsl(310, 60%, 40%)',
      }),
      cScaleInv10: varies({
        none: 'hsl(198.1578947368, 58.4615384615%, 64.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(340, 60%, 40%)',
        '{"primaryColor":"#3366cc"}': 'hsl(340, 60%, 40%)',
      }),
      cScaleInv11: varies({
        none: 'hsl(228.1578947368, 58.4615384615%, 64.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(10, 60%, 40%)',
        '{"primaryColor":"#3366cc"}': 'hsl(10, 60%, 40%)',
      }),
      cScaleLabel0: varies({
        none: 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel1: varies({
        none: 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel2: varies({
        none: 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel3: varies({
        none: 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel4: varies({
        none: 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel5: varies({
        none: 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel6: varies({
        none: 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#abcdef',
      }),
      cScaleLabel7: varies({
        none: 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel8: varies({
        none: 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel9: varies({
        none: 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel10: varies({
        none: 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel11: varies({
        none: 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      pie1: '#cde498',
      pie2: '#cdffb2',
      pie3: 'hsl(78.1578947368, 58.4615384615%, 84.5098039216%)',
      pie4: 'hsl(78.1578947368, 58.4615384615%, 44.5098039216%)',
      pie5: 'hsl(98.961038961, 100%, 54.9019607843%)',
      pie7: 'hsl(138.1578947368, 58.4615384615%, 64.5098039216%)',
      pie8: 'hsl(18.1578947368, 58.4615384615%, 64.5098039216%)',
      pie9: 'hsl(198.1578947368, 58.4615384615%, 74.5098039216%)',
      pie10: 'hsl(138.1578947368, 58.4615384615%, 24.5098039216%)',
      pie11: 'hsl(18.1578947368, 58.4615384615%, 24.5098039216%)',
      pie12: 'hsl(198.1578947368, 58.4615384615%, 24.5098039216%)',
    },
    neutral: {
      cScale0: '#555',
      cScale1: varies({
        none: '#F4F4F4',
        '{"cScale1":"#123456"}': '#123456',
      }),
      cScale2: '#555',
      cScale3: '#BBB',
      cScale4: varies({
        none: '#777',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#123456',
      }),
      cScale5: '#999',
      cScale6: '#DDD',
      cScale7: '#FFF',
      cScale8: '#DDD',
      cScale9: '#BBB',
      cScale10: '#999',
      cScale11: '#777',
      cScaleInv0: '#aaaaaa',
      cScaleInv1: varies({
        none: '#0b0b0b',
        '{"cScale1":"#123456"}': '#edcba9',
      }),
      cScaleInv2: '#aaaaaa',
      cScaleInv3: '#444444',
      cScaleInv4: varies({
        none: '#888888',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#edcba9',
      }),
      cScaleInv5: varies({
        none: '#666666',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#654321',
      }),
      cScaleInv6: '#222222',
      cScaleInv7: '#000000',
      cScaleInv8: '#222222',
      cScaleInv9: '#444444',
      cScaleInv10: '#666666',
      cScaleInv11: '#888888',
      cScaleLabel0: varies({
        none: '#F4F4F4',
        '{"cScale1":"#123456"}': '#123456',
      }),
      cScaleLabel1: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel2: varies({
        none: '#F4F4F4',
        '{"cScale1":"#123456"}': '#123456',
      }),
      cScaleLabel3: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel4: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel5: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel6: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#abcdef',
      }),
      cScaleLabel7: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel8: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel9: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel10: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel11: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      pie1: varies({
        none: '#F4F4F4',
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
      pie12: '#555',
    },
    base: {
      cScale0: varies({
        none: 'hsl(40.5882352941, 100%, 68.3333333333%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(220, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(220, 60%, 25%)',
        '{"darkMode":true}': 'hsl(40.5882352941, 100%, 18.3333333333%)',
      }),
      cScale1: varies({
        none: 'hsl(-79.4117647059, 100%, 68.3333333333%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(20, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(100, 60%, 25%)',
        '{"darkMode":true}': 'hsl(-79.4117647059, 100%, 18.3333333333%)',
        '{"cScale1":"#123456"}': '#123456',
      }),
      cScale2: varies({
        none: 'hsl(220.5882352941, 100%, 73.3333333333%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(100, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(40, 60%, 30%)',
        '{"darkMode":true}': 'hsl(220.5882352941, 100%, 23.3333333333%)',
      }),
      cScale3: varies({
        none: 'hsl(70.5882352941, 100%, 68.3333333333%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(250, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(250, 60%, 25%)',
        '{"darkMode":true}': 'hsl(70.5882352941, 100%, 18.3333333333%)',
      }),
      cScale4: varies({
        none: 'hsl(100.5882352941, 100%, 68.3333333333%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(280, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(280, 60%, 25%)',
        '{"darkMode":true}': 'hsl(100.5882352941, 100%, 18.3333333333%)',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#123456',
      }),
      cScale5: varies({
        none: 'hsl(130.5882352941, 100%, 68.3333333333%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(310, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(310, 60%, 25%)',
        '{"darkMode":true}': 'hsl(130.5882352941, 100%, 18.3333333333%)',
      }),
      cScale6: varies({
        none: 'hsl(160.5882352941, 100%, 68.3333333333%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(340, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(340, 60%, 25%)',
        '{"darkMode":true}': 'hsl(160.5882352941, 100%, 18.3333333333%)',
      }),
      cScale7: varies({
        none: 'hsl(190.5882352941, 100%, 68.3333333333%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(10, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(10, 60%, 25%)',
        '{"darkMode":true}': 'hsl(190.5882352941, 100%, 18.3333333333%)',
      }),
      cScale8: varies({
        none: 'hsl(250.5882352941, 100%, 75%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(70, 60%, 75%)',
        '{"primaryColor":"#3366cc"}': 'hsl(70, 60%, 75%)',
        '{"darkMode":true}': 'hsl(250.5882352941, 100%, 25%)',
      }),
      cScale9: varies({
        none: 'hsl(310.5882352941, 100%, 68.3333333333%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(130, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(130, 60%, 25%)',
        '{"darkMode":true}': 'hsl(310.5882352941, 100%, 18.3333333333%)',
      }),
      cScale10: varies({
        none: 'hsl(340.5882352941, 100%, 68.3333333333%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(160, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(160, 60%, 25%)',
        '{"darkMode":true}': 'hsl(340.5882352941, 100%, 18.3333333333%)',
      }),
      cScale11: varies({
        none: 'hsl(10.5882352941, 100%, 68.3333333333%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(190, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(190, 60%, 25%)',
        '{"darkMode":true}': 'hsl(10.5882352941, 100%, 18.3333333333%)',
      }),
      cScaleInv0: varies({
        none: 'rgb(0, 52.2500000001, 161.5000000002)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 204, 153)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 204, 153)',
        '{"darkMode":true}': 'rgb(161.5000000002, 191.7500000001, 255)',
      }),
      cScaleInv1: varies({
        none: 'rgb(52.2500000001, 161.5000000002, 0)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(153, 204, 229.5)',
        '{"primaryColor":"#3366cc"}': 'rgb(204, 153, 229.5)',
        '{"darkMode":true}': 'rgb(191.7500000001, 255, 161.5000000002)',
        '{"cScale1":"#123456"}': '#ffffff',
      }),
      cScaleInv2: varies({
        none: 'rgb(136.0000000002, 92.0000000001, 0)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(204, 153, 229.5)',
        '{"primaryColor":"#3366cc"}': 'rgb(132.6, 163.2, 224.4)',
        '{"darkMode":true}': 'rgb(255, 216.5, 136.0000000002)',
      }),
      cScaleInv3: varies({
        none: 'rgb(28.5, 0, 161.5000000002)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(216.75, 229.5, 153)',
        '{"primaryColor":"#3366cc"}': 'rgb(216.75, 229.5, 153)',
        '{"darkMode":true}': 'rgb(178.0000000001, 161.5000000002, 255)',
      }),
      cScaleInv4: varies({
        none: 'rgb(109.2500000001, 0, 161.5000000002)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(178.5, 229.5, 153)',
        '{"primaryColor":"#3366cc"}': 'rgb(178.5, 229.5, 153)',
        '{"darkMode":true}': 'rgb(224.75, 161.5000000002, 255)',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#ffffff',
      }),
      cScaleInv5: varies({
        none: 'rgb(161.5000000002, 0, 133.0000000002)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(153, 229.5, 165.75)',
        '{"primaryColor":"#3366cc"}': 'rgb(153, 229.5, 165.75)',
        '{"darkMode":true}': 'rgb(255, 161.5000000002, 238.5000000001)',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#654321',
      }),
      cScaleInv6: varies({
        none: 'rgb(161.5000000002, 0, 52.2500000001)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(153, 229.5, 204)',
        '{"primaryColor":"#3366cc"}': 'rgb(153, 229.5, 204)',
        '{"darkMode":true}': 'rgb(255, 161.5000000002, 191.7500000001)',
      }),
      cScaleInv7: varies({
        none: 'rgb(161.5000000002, 28.5, 0)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(153, 216.75, 229.5)',
        '{"primaryColor":"#3366cc"}': 'rgb(153, 216.75, 229.5)',
        '{"darkMode":true}': 'rgb(255, 178.0000000001, 161.5000000002)',
      }),
      cScaleInv8: varies({
        none: 'rgb(105, 127.5, 0)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(38.25, 25.5, 102)',
        '{"primaryColor":"#3366cc"}': 'rgb(38.25, 25.5, 102)',
        '{"darkMode":true}': 'rgb(232.5, 255, 127.5)',
      }),
      cScaleInv9: varies({
        none: 'rgb(0, 161.5000000002, 28.5)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 153, 216.75)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 153, 216.75)',
        '{"darkMode":true}': 'rgb(161.5000000002, 255, 178.0000000001)',
      }),
      cScaleInv10: varies({
        none: 'rgb(0, 161.5000000002, 109.2500000001)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 153, 178.5)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 153, 178.5)',
        '{"darkMode":true}': 'rgb(161.5000000002, 255, 224.75)',
      }),
      cScaleInv11: varies({
        none: 'rgb(0, 133.0000000002, 161.5000000002)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 165.75, 153)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 165.75, 153)',
        '{"darkMode":true}': 'rgb(161.5000000002, 238.5000000001, 255)',
      }),
      cScaleLabel0: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel1: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel2: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel3: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel4: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel5: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel6: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#abcdef',
      }),
      cScaleLabel7: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel8: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel9: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel10: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel11: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      pie1: '#fff4dd',
      pie2: 'hsl(-79.4117647059, 100%, 93.3333333333%)',
      pie3: 'hsl(220.5882352941, 100%, 98.3333333333%)',
      pie4: 'hsl(40.5882352941, 100%, 83.3333333333%)',
      pie5: 'hsl(-79.4117647059, 100%, 83.3333333333%)',
      pie6: 'hsl(220.5882352941, 100%, 88.3333333333%)',
      pie7: 'hsl(100.5882352941, 100%, 83.3333333333%)',
      pie8: 'hsl(-19.4117647059, 100%, 83.3333333333%)',
      pie9: 'hsl(160.5882352941, 100%, 93.3333333333%)',
      pie10: 'hsl(100.5882352941, 100%, 73.3333333333%)',
      pie11: 'hsl(-19.4117647059, 100%, 73.3333333333%)',
      pie12: 'hsl(160.5882352941, 100%, 83.3333333333%)',
    },
    neo: {
      cScale0: varies({
        none: 'hsl(240, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(240, 90%, 21.0784313725%)',
      }),
      cScale1: varies({
        none: 'hsl(240, 22.2222222222%, 67.9411764706%)',
        '{"darkMode":true}': 'hsl(240, 22.2222222222%, 17.9411764706%)',
        '{"cScale1":"#123456"}': '#123456',
      }),
      cScale2: varies({
        none: 'hsl(60, 90%, 75%)',
        '{"darkMode":true}': 'hsl(60, 90%, 25%)',
      }),
      cScale3: varies({
        none: 'hsl(270, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(270, 90%, 21.0784313725%)',
      }),
      cScale4: varies({
        none: 'hsl(300, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(300, 90%, 21.0784313725%)',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#123456',
      }),
      cScale5: varies({
        none: 'hsl(330, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(330, 90%, 21.0784313725%)',
      }),
      cScale6: varies({
        none: 'hsl(0, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(0, 90%, 21.0784313725%)',
      }),
      cScale7: varies({
        none: 'hsl(30, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(30, 90%, 21.0784313725%)',
      }),
      cScale8: varies({
        none: 'hsl(90, 90%, 75%)',
        '{"darkMode":true}': 'hsl(90, 90%, 25%)',
      }),
      cScale9: varies({
        none: 'hsl(150, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(150, 90%, 21.0784313725%)',
      }),
      cScale10: varies({
        none: 'hsl(180, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(180, 90%, 21.0784313725%)',
      }),
      cScale11: varies({
        none: 'hsl(210, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(210, 90%, 21.0784313725%)',
      }),
      cScaleInv0: varies({
        none: 'rgb(140.1250000002, 140.1250000002, 7.375)',
        '{"darkMode":true}': 'rgb(249.625, 249.625, 152.8750000002)',
      }),
      cScaleInv1: varies({
        none: 'rgb(99.9166666666, 99.9166666666, 63.5833333333)',
        '{"darkMode":true}': 'rgb(219.4166666666, 219.4166666666, 199.0833333333)',
        '{"cScale1":"#123456"}': '#ffffff',
      }),
      cScaleInv2: varies({
        none: 'rgb(6.375, 6.375, 121.125)',
        '{"darkMode":true}': 'rgb(133.875, 133.875, 248.625)',
      }),
      cScaleInv3: varies({
        none: 'rgb(73.7500000001, 140.1250000002, 7.375)',
        '{"darkMode":true}': 'rgb(201.2500000001, 249.625, 152.8750000002)',
      }),
      cScaleInv4: varies({
        none: 'rgb(7.375, 140.1250000002, 7.375)',
        '{"darkMode":true}': 'rgb(152.8750000002, 249.625, 152.8750000002)',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#ffffff',
      }),
      cScaleInv5: varies({
        none: 'rgb(7.375, 140.1250000002, 73.7500000001)',
        '{"darkMode":true}': 'rgb(152.8750000002, 249.625, 201.2500000001)',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#654321',
      }),
      cScaleInv6: varies({
        none: 'rgb(7.375, 140.1250000002, 140.1250000002)',
        '{"darkMode":true}': 'rgb(152.8750000002, 249.625, 249.625)',
      }),
      cScaleInv7: varies({
        none: 'rgb(7.375, 73.7500000001, 140.1250000002)',
        '{"darkMode":true}': 'rgb(152.8750000002, 201.2500000001, 249.625)',
      }),
      cScaleInv8: varies({
        none: 'rgb(63.75, 6.375, 121.125)',
        '{"darkMode":true}': 'rgb(191.25, 133.875, 248.625)',
      }),
      cScaleInv9: varies({
        none: 'rgb(140.1250000002, 7.375, 73.7500000001)',
        '{"darkMode":true}': 'rgb(249.625, 152.8750000002, 201.2500000001)',
      }),
      cScaleInv10: varies({
        none: 'rgb(140.1250000002, 7.375, 7.375)',
        '{"darkMode":true}': 'rgb(249.625, 152.8750000002, 152.8750000002)',
      }),
      cScaleInv11: varies({
        none: 'rgb(140.1250000002, 73.7500000001, 7.375)',
        '{"darkMode":true}': 'rgb(249.625, 201.2500000001, 152.8750000002)',
      }),
      cScaleLabel0: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel1: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel2: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel3: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel4: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel5: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel6: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#abcdef',
      }),
      cScaleLabel7: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel8: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel9: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel10: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel11: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      pie1: '#ECECFE',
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
      pie12: 'hsl(0, 90%, 86.0784313725%)',
    },
    'neo-dark': {
      cScale0: varies({
        none: 'hsl(180, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(220, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(220, 60%, 25%)',
      }),
      cScale1: varies({
        none: 'hsl(180, 1.5873015873%, 3.3529411765%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(20, 60%, 25%)',
        '{"darkMode":true}': 'hsl(180, 1.5873015873%, 0%)',
        '{"cScale1":"#123456"}': '#123456',
      }),
      cScale2: varies({
        none: 'hsl(20, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(100, 60%, 25%)',
      }),
      cScale3: varies({
        none: 'hsl(210, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(250, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(250, 60%, 25%)',
      }),
      cScale4: varies({
        none: 'hsl(240, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(280, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(280, 60%, 25%)',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#123456',
      }),
      cScale5: varies({
        none: 'hsl(270, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(310, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(310, 60%, 25%)',
      }),
      cScale6: varies({
        none: 'hsl(300, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(340, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(340, 60%, 25%)',
      }),
      cScale7: varies({
        none: 'hsl(330, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(10, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(10, 60%, 25%)',
      }),
      cScale8: varies({
        none: 'hsl(30, 1.5873015873%, 75%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(70, 60%, 75%)',
        '{"primaryColor":"#3366cc"}': 'hsl(70, 60%, 75%)',
        '{"darkMode":true}': 'hsl(30, 1.5873015873%, 25%)',
      }),
      cScale9: varies({
        none: 'hsl(90, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(130, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(130, 60%, 25%)',
      }),
      cScale10: varies({
        none: 'hsl(120, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(160, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(160, 60%, 25%)',
      }),
      cScale11: varies({
        none: 'hsl(150, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(190, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(190, 60%, 25%)',
      }),
      cScaleInv0: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 204, 153)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 204, 153)',
      }),
      cScaleInv1: varies({
        none: 'rgb(246.5857142856, 246.3142857142, 246.3142857142)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(153, 204, 229.5)',
        '{"darkMode":true}': '#ffffff',
        '{"cScale1":"#123456"}': '#ffffff',
      }),
      cScaleInv2: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(204, 153, 229.5)',
      }),
      cScaleInv3: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(216.75, 229.5, 153)',
        '{"primaryColor":"#3366cc"}': 'rgb(216.75, 229.5, 153)',
      }),
      cScaleInv4: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(178.5, 229.5, 153)',
        '{"primaryColor":"#3366cc"}': 'rgb(178.5, 229.5, 153)',
      }),
      cScaleInv5: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(153, 229.5, 165.75)',
        '{"primaryColor":"#3366cc"}': 'rgb(153, 229.5, 165.75)',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#654321',
      }),
      cScaleInv6: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(153, 229.5, 204)',
        '{"primaryColor":"#3366cc"}': 'rgb(153, 229.5, 204)',
      }),
      cScaleInv7: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(153, 216.75, 229.5)',
        '{"primaryColor":"#3366cc"}': 'rgb(153, 216.75, 229.5)',
      }),
      cScaleInv8: varies({
        none: 'rgb(62.7380952381, 63.75, 64.7619047619)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(38.25, 25.5, 102)',
        '{"primaryColor":"#3366cc"}': 'rgb(38.25, 25.5, 102)',
        '{"darkMode":true}': 'rgb(190.2380952381, 191.25, 192.2619047619)',
      }),
      cScaleInv9: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 153, 216.75)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 153, 216.75)',
      }),
      cScaleInv10: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 153, 178.5)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 153, 178.5)',
      }),
      cScaleInv11: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 165.75, 153)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 165.75, 153)',
      }),
      cScaleLabel0: varies({
        none: '#e0dfdf',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel1: varies({
        none: '#e0dfdf',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel2: varies({
        none: '#e0dfdf',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel3: varies({
        none: '#e0dfdf',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel4: varies({
        none: '#e0dfdf',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel5: varies({
        none: '#e0dfdf',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel6: varies({
        none: '#e0dfdf',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
        '{"cScale4":"#123456","cScaleInv5":"#654321","cScaleLabel6":"#abcdef"}': '#abcdef',
      }),
      cScaleLabel7: varies({
        none: '#e0dfdf',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel8: varies({
        none: '#e0dfdf',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel9: varies({
        none: '#e0dfdf',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel10: varies({
        none: '#e0dfdf',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      cScaleLabel11: varies({
        none: '#e0dfdf',
        '{"scaleLabelColor":"#3366cc"}': '#3366cc',
      }),
      pie1: '#1f2020',
      pie2: 'hsl(180, 1.5873015873%, 28.3529411765%)',
      pie3: 'hsl(20, 1.5873015873%, 12.3529411765%)',
      pie4: 'hsl(180, 1.5873015873%, 2.3529411765%)',
      pie6: 'hsl(20, 1.5873015873%, 2.3529411765%)',
      pie7: 'hsl(240, 1.5873015873%, 2.3529411765%)',
      pie8: 'hsl(120, 1.5873015873%, 2.3529411765%)',
      pie9: 'hsl(300, 1.5873015873%, 12.3529411765%)',
      pie10: 'hsl(240, 1.5873015873%, 0%)',
      pie11: 'hsl(120, 1.5873015873%, 0%)',
      pie12: 'hsl(300, 1.5873015873%, 2.3529411765%)',
    },
  },
};

const v12Vars = v12Table('v12Vars', V12_VARS);

const PALETTES = ['cScale', 'cScaleInv', 'cScaleLabel'] as const;
type Palettes = Record<(typeof PALETTES)[number], string[]>;

function v12Palettes(theme: string, themeVariables: object = {}): Palettes {
  const vars = v12Vars(theme, themeVariables);
  const out = {} as Palettes;
  for (const p of PALETTES)
    out[p] = Array.from({ length: 12 }, (_, i) => hex(vars[`${p}${i}`], String));
  return out;
}

async function v13Palettes(theme: ThemeName, themeVariables?: object): Promise<Palettes> {
  const t = createTheme(await loadTheme(theme), {
    cssVariables: false,
    themeVariables: themeVariables as Record<string, unknown>,
  });
  const out = {} as Palettes;
  for (const p of PALETTES) out[p] = t.palette(p).map((c) => hex(c, String));
  return out;
}

/**
 * Under `darkMode` v12 also turns these themes' unset `primaryTextColor` to `#eee`, and the
 * labels follow it. v13's `darkMode` switches the derivation rules, not the base colours, so the
 * labels keep the theme's `labelTextColor` (GAPS.md "#338 T4a").
 */
const TEXT_UNDER_DARK_MODE: readonly ThemeName[] = ['base', 'neo', 'redux', 'redux-color'];

/**
 * D544: `redux-dark` draws a `cScaleLabel` slot black where v12's ink is below AA on the slot's
 * fill and black reads better (`contrast(cScale<n>, scaleLabelColor, #000000)`). Its fills are
 * v12's; in the theme values only slot 8 changes. `neo-dark` keeps v12's labels: its readers
 * draw them on `mainBkg`, not on the fill.
 */
const CONTRAST_LABELS: readonly ThemeName[] = ['redux-dark'];

/** What v13 draws where v12 drew `old`: v12's palettes, with D544's labels. */
function expected(theme: ThemeName, old: Palettes): Palettes {
  if (!CONTRAST_LABELS.includes(theme)) return old;
  const black = parseColor('#000000')!;
  const ink = (fill: string, label: string): string => {
    const [f, l] = [parseColor(fill), parseColor(label)];
    if (!f || !l) return label;
    const ratio = contrastRatio(l, f);
    return ratio >= 4.5 || ratio >= contrastRatio(black, f) ? label : '#000000';
  };
  return { ...old, cScaleLabel: old.cScaleLabel.map((l, i) => ink(old.cScale[i]!, l)) };
}

// D907: default and dark were replaced in v13
const V12_THEMES = THEME_NAMES.filter((n) => n !== 'default' && n !== 'dark');

describe('cScale, cScaleInv and cScaleLabel against v12 12.2.0 (#338, D258)', () => {
  it.each(CONTRAST_LABELS)('%s: only the slot-8 label differs from v12 (D544)', async (theme) => {
    const [now, old] = [await v13Palettes(theme), v12Palettes(theme)];
    const differ = now.cScaleLabel.flatMap((l, i) => (l === old.cScaleLabel[i] ? [] : [i]));
    expect([differ, now.cScaleLabel[8], old.cScaleLabel[8]]).toEqual([[8], '#000000', '#e0dfdf']);
    expect([now.cScale, now.cScaleInv]).toEqual([old.cScale, old.cScaleInv]);
  });

  it.each(V12_THEMES)('%s: the theme values', async (theme) => {
    expect(await v13Palettes(theme)).toEqual(expected(theme, v12Palettes(theme)));
  });

  it.each(V12_THEMES)('%s: under primaryColor, secondaryColor and tertiaryColor', async (theme) => {
    const vars = { primaryColor: '#3366cc', secondaryColor: '#cc6633', tertiaryColor: '#66cc33' };
    expect(await v13Palettes(theme, vars)).toEqual(expected(theme, v12Palettes(theme, vars)));
  });

  it.each(V12_THEMES)('%s: under primaryColor alone', async (theme) => {
    const vars = { primaryColor: '#3366cc' };
    expect(await v13Palettes(theme, vars)).toEqual(expected(theme, v12Palettes(theme, vars)));
  });

  it.each(V12_THEMES)('%s: under darkMode', async (theme) => {
    const vars = { darkMode: true };
    const now = await v13Palettes(theme, vars);
    const old = expected(theme, v12Palettes(theme, vars));
    expect(now.cScale).toEqual(old.cScale);
    expect(now.cScaleInv).toEqual(old.cScaleInv);
    if (!TEXT_UNDER_DARK_MODE.includes(theme)) expect(now.cScaleLabel).toEqual(old.cScaleLabel);
    else
      expect(now.cScaleLabel).toEqual(
        Array(12).fill(
          hex(
            createTheme(await loadTheme(theme), {
              diagram: DIAGRAM_TABLES.sequence,
              cssVariables: false,
            }).value('labelTextColor'),
            String
          )
        )
      );
  });

  it('redux follows a mainBkg override, as v12 does', async () => {
    const vars = { mainBkg: '#3366cc' };
    expect(await v13Palettes('redux', vars)).toEqual(v12Palettes('redux', vars));
  });

  // D334: the labels read v12's shared `scaleLabelColor`, no longer sequence's `labelTextColor`.
  it('labels follow a scaleLabelColor override, as v12 does', async () => {
    const vars = { scaleLabelColor: '#3366cc' };
    for (const theme of V12_THEMES)
      expect((await v13Palettes(theme, vars)).cScaleLabel, theme).toEqual(
        expected(theme, v12Palettes(theme, vars)).cScaleLabel
      );
  });

  // v12 derives sequence's actor text from labelTextColor, never from scaleLabelColor.
  it("a scaleLabelColor override leaves sequence's text as the theme draws it", async () => {
    const names = ['actorTextColor', 'labelTextColor', 'loopTextColor'];
    for (const theme of THEME_NAMES) {
      const at = async (themeVariables?: Record<string, unknown>) => {
        const t = createTheme(await loadTheme(theme), {
          diagram: DIAGRAM_TABLES.sequence,
          cssVariables: false,
          themeVariables,
        });
        return names.map((n) => t.value(n));
      };
      expect(await at({ scaleLabelColor: '#3366cc' }), theme).toEqual(await at());
    }
  });

  it.each(THEME_NAMES)('%s: a numbered override replaces its slot verbatim', async (theme) => {
    const vars = { cScale4: '#123456', cScaleInv5: '#654321', cScaleLabel6: '#abcdef' };
    const now = await v13Palettes(theme, vars);
    const old = v12Palettes(theme, vars);
    expect(now.cScale[4]).toBe('#123456');
    expect(now.cScaleInv[5]).toBe('#654321');
    expect(now.cScaleLabel[6]).toBe('#abcdef');
    expect([now.cScale[4], now.cScaleInv[5], now.cScaleLabel[6]]).toEqual([
      old.cScale[4],
      old.cScaleInv[5],
      old.cScaleLabel[6],
    ]);
  });

  it.each(V12_THEMES)('%s: the other palettes follow a cScale override', async (theme) => {
    const vars = { cScale1: '#123456' };
    expect(await v13Palettes(theme, vars)).toEqual(expected(theme, v12Palettes(theme, vars)));
  });
});

/**
 * Series slots v13 sets apart from v12's `pie<i+1>`, by theme: D228 (v12 `dark` leaves `pie12`
 * unset; v13 gives it `cScale0`) and D333(a) (v12's rounding artefacts, which v13 derives from
 * the hex base colour). `packages/conformance/src/pie/theme.spec.ts` checks both values.
 */
const SERIES_DIFFERENCES: Readonly<Partial<Record<ThemeName, readonly number[]>>> = {
  dark: [11],
  default: [2, 5],
  forest: [5],
  'redux-dark': [4],
  'neo-dark': [4],
};

/** Series slots 0–11, each as hex, with the slots `SERIES_DIFFERENCES` lists left out. */
function seriesSlots(theme: ThemeName, read: (i: number) => unknown): (string | undefined)[] {
  const skip = SERIES_DIFFERENCES[theme] ?? [];
  return Array.from({ length: 12 }, (_, i) => (skip.includes(i) ? undefined : hex(read(i))));
}

async function v13Series(theme: ThemeName, themeVariables?: object) {
  const t = createTheme(await loadTheme(theme), {
    cssVariables: false,
    themeVariables: themeVariables as Record<string, unknown>,
  });
  const series = t.palette('seriesColorArray');
  return seriesSlots(theme, (i) => series[i]);
}

function v12Series(theme: ThemeName, themeVariables?: object) {
  const vars = v12Vars(theme, themeVariables);
  return seriesSlots(theme, (i) => vars[`pie${i + 1}`]);
}

// D334: palettes over `cScale` follow an author's `cScale` overrides, as in v12; the series
// palette is v12's `pie1`–`pie12` (#1202).
describe("series slots 0–11 against v12 12.2.0's pie1–pie12 (#1202, D334)", () => {
  it.each(V12_THEMES)('%s: the theme values', async (theme) => {
    expect(await v13Series(theme)).toEqual(v12Series(theme));
  });

  it.each(V12_THEMES)('%s: under a cScale1 override', async (theme) => {
    const vars = { cScale1: '#ff0000' };
    expect(await v13Series(theme, vars)).toEqual(v12Series(theme, vars));
  });
});
