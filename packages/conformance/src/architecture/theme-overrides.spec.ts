/**
 * Architecture's theme-table colours in the five classic themes under the override matrix of
 * `override-matrix.ts` (D654, D658): every colour variable that resolves has the value of `V13`
 * with no override and under each override. `V13` holds v13's own values, printed by the capture
 * tool (`override-matrix.ts` says how to run it); a value that changes on purpose is pasted again
 * from the tool.
 */

import { architecture } from '@mermaid-js/diagram-architecture';
import { describe } from 'vitest';
import { describeDiagramOverrides, type ReferenceTable } from '../override-matrix.ts';

/** v13's architecture colours: `capture-theme-overrides.ts architecture`. */
const V13: ReferenceTable = {
  default: {
    archEdgeColor: { none: '#333333', 'lineColor:light': '#ffd966', 'lineColor:dark': '#2a4d69' },
    archEdgeArrowColor: {
      none: '#333333',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    archGroupBorderColor: '#c7c7f1',
  },
  dark: {
    archEdgeColor: '#d3d3d3',
    archEdgeArrowColor: '#d3d3d3',
    archGroupBorderColor: '#cccccc',
  },
  forest: {
    archEdgeColor: { none: '#000000', 'lineColor:light': '#ffd966', 'lineColor:dark': '#2a4d69' },
    archEdgeArrowColor: {
      none: '#000000',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    archGroupBorderColor: '#abb594',
  },
  neutral: {
    archEdgeColor: { none: '#666666', 'lineColor:light': '#ffd966', 'lineColor:dark': '#2a4d69' },
    archEdgeArrowColor: {
      none: '#666666',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    archGroupBorderColor: '#d4d4d4',
  },
  base: {
    archEdgeColor: {
      none: '#0b0b0b',
      'background:light': '#002699',
      'background:dark': '#d5b296',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    archEdgeArrowColor: {
      none: '#0b0b0b',
      'background:light': '#002699',
      'background:dark': '#d5b296',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    archGroupBorderColor: {
      none: '#d9cfbc',
      'primaryColor:light': '#d9b857',
      'primaryColor:dark': '#244159',
      darkMode: '#fff6e4',
    },
  },
};

describe('architecture colours under one override (D654, D658)', () => {
  describeDiagramOverrides(architecture.theme, V13);
});
