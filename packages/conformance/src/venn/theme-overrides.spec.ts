/**
 * Venn's theme-table colours in the five classic themes under the override matrix of
 * `override-matrix.ts` (D654, D658): every colour variable that resolves has the value of `V13`
 * with no override and under each override. `V13` holds v13's own values, printed by the capture
 * tool (`override-matrix.ts` says how to run it); a value that changes on purpose is pasted again
 * from the tool.
 */

import { venn } from '@mermaid-js/diagram-venn';
import { describe } from 'vitest';
import { describeDiagramOverrides, type ReferenceTable } from '../override-matrix.ts';

/** v13's venn colours: `capture-theme-overrides.ts venn`. */
const V13: ReferenceTable = {
  default: {
    venn1: '#5353ff',
    venn2: '#ffff45',
    venn3: '#b9ff20',
    venn4: '#ff53ff',
    venn5: '#53ffff',
    venn6: '#45ff45',
    venn7: '#ff5353',
    venn8: '#45ffff',
    vennTitleTextColor: '#333333',
    vennSetTextColor: '#333333',
  },
  dark: {
    venn1: { none: '#6a6e6e', 'primaryColor:light': '#ffffff', 'primaryColor:dark': '#699bc3' },
    venn2: '#a40000',
    venn3: '#cc2a91',
    venn4: '#87a1a9',
    venn5: '#bf7344',
    venn6: '#eb2626',
    venn7: '#b800e1',
    venn8: '#feab35',
    vennTitleTextColor: '#f9fffe',
    vennSetTextColor: '#cccccc',
  },
  forest: {
    venn1: { none: '#8cb42f', 'primaryColor:light': '#cc9900', 'primaryColor:dark': '#000000' },
    venn2: { none: '#6aff19', 'secondaryColor:light': '#cc9900', 'secondaryColor:dark': '#000000' },
    venn3: { none: '#8db52e', 'tertiaryColor:light': '#997300', 'tertiaryColor:dark': '#000000' },
    venn4: { none: '#2fb457', 'primaryColor:light': '#33cc00', 'primaryColor:dark': '#000000' },
    venn5: { none: '#b4572f', 'primaryColor:light': '#cc0033', 'primaryColor:dark': '#000000' },
    venn6: { none: '#19ffae', 'secondaryColor:light': '#33cc00', 'secondaryColor:dark': '#000000' },
    venn7: { none: '#2f8cb4', 'primaryColor:light': '#00cc99', 'primaryColor:dark': '#000000' },
    venn8: { none: '#196aff', 'secondaryColor:light': '#00cc99', 'secondaryColor:dark': '#000000' },
    vennTitleTextColor: '#333333',
    vennSetTextColor: '#000000',
  },
  neutral: {
    venn1: { none: '#a1a1a1', 'primaryColor:light': '#cc9900', 'primaryColor:dark': '#000000' },
    venn2: { none: '#b0b0b0', 'secondaryColor:light': '#cc9900', 'secondaryColor:dark': '#000000' },
    venn3: { none: '#888888', 'tertiaryColor:light': '#997300', 'tertiaryColor:dark': '#000000' },
    venn4: { none: '#a1a1a1', 'primaryColor:light': '#33cc00', 'primaryColor:dark': '#000000' },
    venn5: { none: '#a1a1a1', 'primaryColor:light': '#cc0033', 'primaryColor:dark': '#000000' },
    venn6: { none: '#b0b0b0', 'secondaryColor:light': '#33cc00', 'secondaryColor:dark': '#000000' },
    venn7: { none: '#a1a1a1', 'primaryColor:light': '#00cc99', 'primaryColor:dark': '#000000' },
    venn8: { none: '#b0b0b0', 'secondaryColor:light': '#00cc99', 'secondaryColor:dark': '#000000' },
    vennTitleTextColor: '#333333',
    vennSetTextColor: '#000000',
  },
  base: {
    venn1: { none: '#ffc244', 'primaryColor:light': '#cc9900', 'primaryColor:dark': '#000000' },
    venn2: {
      none: '#c244ff',
      'primaryColor:light': '#9900cc',
      'primaryColor:dark': '#000000',
      'secondaryColor:light': '#cc9900',
      'secondaryColor:dark': '#000000',
    },
    venn3: {
      none: '#2a6fff',
      'primaryColor:light': '#002cb3',
      'primaryColor:dark': '#000000',
      'tertiaryColor:light': '#997300',
      'tertiaryColor:dark': '#000000',
    },
    venn4: { none: '#80ff44', 'primaryColor:light': '#33cc00', 'primaryColor:dark': '#000000' },
    venn5: { none: '#ff4480', 'primaryColor:light': '#cc0033', 'primaryColor:dark': '#000000' },
    venn6: {
      none: '#ff4480',
      'primaryColor:light': '#cc0033',
      'primaryColor:dark': '#000000',
      'secondaryColor:light': '#33cc00',
      'secondaryColor:dark': '#000000',
    },
    venn7: { none: '#44ffc2', 'primaryColor:light': '#00cc99', 'primaryColor:dark': '#000000' },
    venn8: {
      none: '#ffc244',
      'primaryColor:light': '#cc9900',
      'primaryColor:dark': '#000000',
      'secondaryColor:light': '#00cc99',
      'secondaryColor:dark': '#000000',
    },
    vennTitleTextColor: {
      none: '#090600',
      'primaryColor:light': '#806000',
      'primaryColor:dark': '#84adce',
      'tertiaryColor:light': '#002699',
      'tertiaryColor:dark': '#d5b296',
    },
    vennSetTextColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
  },
};

describe('venn colours under one override (D654, D658)', () => {
  describeDiagramOverrides(venn.theme, V13);
});
