/**
 * Pie's theme-table colours in the five classic themes under the override matrix of
 * `override-matrix.ts` (D654, D658): every colour variable that resolves has the value of `V13`
 * with no override and under each override. `V13` holds v13's own values, printed by the capture
 * tool (`override-matrix.ts` says how to run it); a value that changes on purpose is pasted again
 * from the tool.
 */

import { pie } from '@mermaid-js/diagram-pie';
import { describe } from 'vitest';
import { describeDiagramOverrides, type ReferenceTable } from '../override-matrix.ts';

/** v13's pie colours: `capture-theme-overrides.ts pie`. */
const V13: ReferenceTable = {
  default: {
    pie1: '#ececff',
    pie2: '#ffffde',
    pie3: '#b9ff20',
    pie4: '#b9b9ff',
    pie5: '#ffff45',
    pie6: '#d9ff86',
    pie7: '#ff86ff',
    pie8: '#20ffff',
    pie9: '#ff2020',
    pie10: '#ff20ff',
    pie11: '#20ff8f',
    pie12: '#ff5353',
    pieTitleTextColor: '#000000',
    pieSectionTextColor: '#333333',
    pieLegendTextColor: '#000000',
    pieStrokeColor: '#000000',
    pieOuterStrokeColor: '#000000',
  },
  dark: {
    pie1: '#0b0000',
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
    pie12: { none: '#1f2020', 'primaryColor:light': '#ffd966', 'primaryColor:dark': '#2a4d69' },
    pieTitleTextColor: '#d3d3d3',
    pieSectionTextColor: '#cccccc',
    pieLegendTextColor: '#d3d3d3',
    pieStrokeColor: '#000000',
    pieOuterStrokeColor: '#000000',
  },
  forest: {
    pie1: { none: '#cde498', 'primaryColor:light': '#ffd966', 'primaryColor:dark': '#2a4d69' },
    pie2: { none: '#cdffb2', 'secondaryColor:light': '#ffd966', 'secondaryColor:dark': '#2a4d69' },
    pie3: { none: '#e1efc0', 'tertiaryColor:light': '#ffd966', 'tertiaryColor:dark': '#2a4d69' },
    pie4: { none: '#8cb42f', 'primaryColor:light': '#cc9900', 'primaryColor:dark': '#000000' },
    pie5: { none: '#6aff19', 'secondaryColor:light': '#cc9900', 'secondaryColor:dark': '#000000' },
    pie6: { none: '#33b52e', 'tertiaryColor:light': '#599900', 'tertiaryColor:dark': '#000000' },
    pie7: { none: '#70d990', 'primaryColor:light': '#66ff33', 'primaryColor:dark': '#2e1b45' },
    pie8: { none: '#d99070', 'primaryColor:light': '#ff3366', 'primaryColor:dark': '#1b452e' },
    pie9: { none: '#98cde4', 'primaryColor:light': '#66ffd9', 'primaryColor:dark': '#692a4d' },
    pie10: { none: '#1a6330', 'primaryColor:light': '#196600', 'primaryColor:dark': '#000000' },
    pie11: { none: '#63301a', 'primaryColor:light': '#660019', 'primaryColor:dark': '#000000' },
    pie12: { none: '#1a4d63', 'primaryColor:light': '#00664d', 'primaryColor:dark': '#000000' },
    pieTitleTextColor: '#000000',
    pieSectionTextColor: '#000000',
    pieLegendTextColor: '#000000',
    pieStrokeColor: '#000000',
    pieOuterStrokeColor: '#000000',
  },
  neutral: {
    pie1: '#f4f4f4',
    pie2: '#555555',
    pie3: '#bbbbbb',
    pie4: '#777777',
    pie5: '#999999',
    pie6: '#dddddd',
    pie7: '#ffffff',
    pie8: '#dddddd',
    pie9: '#bbbbbb',
    pie10: '#999999',
    pie11: '#777777',
    pie12: '#555555',
    pieTitleTextColor: '#333333',
    pieSectionTextColor: '#000000',
    pieLegendTextColor: '#333333',
    pieStrokeColor: '#000000',
    pieOuterStrokeColor: '#000000',
  },
  base: {
    pie1: { none: '#fff4dd', 'primaryColor:light': '#ffd966', 'primaryColor:dark': '#2a4d69' },
    pie2: {
      none: '#f4ddff',
      'primaryColor:light': '#d966ff',
      'primaryColor:dark': '#4d692a',
      'secondaryColor:light': '#ffd966',
      'secondaryColor:dark': '#2a4d69',
    },
    pie3: {
      none: '#f6f9ff',
      'primaryColor:light': '#809fff',
      'primaryColor:dark': '#7b5231',
      'tertiaryColor:light': '#ffd966',
      'tertiaryColor:dark': '#2a4d69',
    },
    pie4: { none: '#ffe3aa', 'primaryColor:light': '#ffcc33', 'primaryColor:dark': '#1b3245' },
    pie5: {
      none: '#e3aaff',
      'primaryColor:light': '#cc33ff',
      'primaryColor:dark': '#32451b',
      'secondaryColor:light': '#ffcc33',
      'secondaryColor:dark': '#1b3245',
    },
    pie6: {
      none: '#c3d7ff',
      'primaryColor:light': '#4d79ff',
      'primaryColor:dark': '#573a23',
      'tertiaryColor:light': '#ffcc33',
      'tertiaryColor:dark': '#1b3245',
    },
    pie7: { none: '#c5ffaa', 'primaryColor:light': '#66ff33', 'primaryColor:dark': '#2e1b45' },
    pie8: { none: '#ffaac5', 'primaryColor:light': '#ff3366', 'primaryColor:dark': '#1b452e' },
    pie9: { none: '#ddfff4', 'primaryColor:light': '#66ffd9', 'primaryColor:dark': '#692a4d' },
    pie10: { none: '#a3ff77', 'primaryColor:light': '#3fff00', 'primaryColor:dark': '#150d20' },
    pie11: { none: '#ff77a3', 'primaryColor:light': '#ff003f', 'primaryColor:dark': '#0d2015' },
    pie12: { none: '#aaffe3', 'primaryColor:light': '#33ffcc', 'primaryColor:dark': '#451b32' },
    pieTitleTextColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    pieSectionTextColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    pieLegendTextColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    pieStrokeColor: '#000000',
    pieOuterStrokeColor: '#000000',
  },
};

describe('pie colours under one override (D654, D658)', () => {
  describeDiagramOverrides(pie.theme, V13);
});
