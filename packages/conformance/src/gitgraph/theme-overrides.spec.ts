/**
 * Gitgraph's theme-table colours in the five classic themes under the override matrix of
 * `override-matrix.ts` (D654, D658): every colour variable that resolves has the value of `V13`
 * with no override and under each override. `V13` holds v13's own values, printed by the capture
 * tool (`override-matrix.ts` says how to run it); a value that changes on purpose is pasted again
 * from the tool.
 */

import { gitGraph } from '@mermaid-js/diagram-gitgraph';
import { describe } from 'vitest';
import { describeDiagramOverrides, type ReferenceTable } from '../override-matrix.ts';

/** v13's gitgraph colours: `capture-theme-overrides.ts gitgraph`. */
const V13: ReferenceTable = {
  default: {
    commitLabelColor: '#000021',
    commitLabelBackground: '#ffffde',
    tagLabelColor: '#131300',
    tagLabelBackground: '#ececff',
    tagLabelBorder: '#c7c7f1',
  },
  dark: {
    commitLabelColor: '#b8b6b6',
    commitLabelBackground: {
      none: '#474949',
      'secondaryColor:light': '#ffd966',
      'secondaryColor:dark': '#2a4d69',
    },
    tagLabelColor: {
      none: '#e0dfdf',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    tagLabelBackground: {
      none: '#1f2020',
      'primaryColor:light': '#ffd966',
      'primaryColor:dark': '#2a4d69',
    },
    tagLabelBorder: '#cccccc',
    commitLineColor: { none: '#d3d3d3', 'lineColor:light': '#ffd966', 'lineColor:dark': '#2a4d69' },
    gitCherryPickInk: '#000000',
  },
  forest: {
    commitLabelColor: '#32004d',
    commitLabelBackground: {
      none: '#cdffb2',
      'secondaryColor:light': '#ffd966',
      'secondaryColor:dark': '#2a4d69',
    },
    tagLabelColor: {
      none: '#321b67',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    tagLabelBackground: {
      none: '#cde498',
      'primaryColor:light': '#ffd966',
      'primaryColor:dark': '#2a4d69',
    },
    tagLabelBorder: '#abb594',
  },
  neutral: {
    commitLabelColor: '#030303',
    commitLabelBackground: {
      none: '#fcfcfc',
      'secondaryColor:light': '#ffd966',
      'secondaryColor:dark': '#2a4d69',
    },
    tagLabelColor: {
      none: '#111111',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    tagLabelBackground: {
      none: '#eeeeee',
      'primaryColor:light': '#ffd966',
      'primaryColor:dark': '#2a4d69',
    },
    tagLabelBorder: '#d4d4d4',
  },
  base: {
    commitLabelColor: {
      none: '#0b2200',
      'primaryColor:light': '#269900',
      'primaryColor:dark': '#b296d5',
      'secondaryColor:light': '#002699',
      'secondaryColor:dark': '#d5b296',
    },
    commitLabelBackground: {
      none: '#f4ddff',
      'primaryColor:light': '#d966ff',
      'primaryColor:dark': '#4d692a',
      'secondaryColor:light': '#ffd966',
      'secondaryColor:dark': '#2a4d69',
    },
    tagLabelColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    tagLabelBackground: {
      none: '#fff4dd',
      'primaryColor:light': '#ffd966',
      'primaryColor:dark': '#2a4d69',
    },
    tagLabelBorder: {
      none: '#d9cfbc',
      'primaryColor:light': '#d9b857',
      'primaryColor:dark': '#244159',
      darkMode: '#fff6e4',
    },
  },
};

describe('gitgraph colours under one override (D654, D658)', () => {
  describeDiagramOverrides(gitGraph.theme, V13);
});
