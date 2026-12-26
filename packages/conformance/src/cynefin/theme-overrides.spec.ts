/**
 * Cynefin's theme-table colours in the five classic themes under the override matrix of
 * `override-matrix.ts` (D654, D658): every colour variable that resolves has the value of `V13`
 * with no override and under each override. `V13` holds v13's own values, printed by the capture
 * tool (`override-matrix.ts` says how to run it); a value that changes on purpose is pasted again
 * from the tool.
 */

import { cynefin } from '@mermaid-js/diagram-cynefin';
import { describe } from 'vitest';
import { describeDiagramOverrides, type ReferenceTable } from '../override-matrix.ts';

/** v13's cynefin colours: `capture-theme-overrides.ts cynefin`. */
const V13: ReferenceTable = {
  default: {
    cynefinComplexBg: '#e8f5e9',
    cynefinComplicatedBg: '#e3f2fd',
    cynefinChaoticBg: '#fbe9e7',
    cynefinClearBg: '#fff8e1',
    cynefinConfusionBg: '#f3e5f5',
    cynefinBoundaryColor: '#333333',
    cynefinCliffColor: '#8b0000',
    cynefinArrowColor: '#333333',
    cynefinTextColor: '#333333',
    cynefinLabelColor: '#131300',
  },
  dark: {
    cynefinComplexBg: '#1b5e20',
    cynefinComplicatedBg: '#0d47a1',
    cynefinChaoticBg: '#bf360c',
    cynefinClearBg: '#f57f17',
    cynefinConfusionBg: '#4a148c',
    cynefinBoundaryColor: '#d3d3d3',
    cynefinCliffColor: '#ff6b6b',
    cynefinArrowColor: '#d3d3d3',
    cynefinTextColor: '#cccccc',
    cynefinLabelColor: {
      none: '#e0dfdf',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
  },
  forest: {
    cynefinComplexBg: '#e8f5e9',
    cynefinComplicatedBg: '#e3f2fd',
    cynefinChaoticBg: '#fbe9e7',
    cynefinClearBg: '#fff8e1',
    cynefinConfusionBg: '#f3e5f5',
    cynefinBoundaryColor: {
      none: '#000000',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    cynefinCliffColor: '#8b0000',
    cynefinArrowColor: {
      none: '#000000',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    cynefinTextColor: '#000000',
    cynefinLabelColor: {
      none: '#321b67',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
  },
  neutral: {
    cynefinComplexBg: '#e8f5e9',
    cynefinComplicatedBg: '#e3f2fd',
    cynefinChaoticBg: '#fbe9e7',
    cynefinClearBg: '#fff8e1',
    cynefinConfusionBg: '#f3e5f5',
    cynefinBoundaryColor: {
      none: '#666666',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    cynefinCliffColor: '#8b0000',
    cynefinArrowColor: {
      none: '#666666',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    cynefinTextColor: '#000000',
    cynefinLabelColor: {
      none: '#111111',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
  },
  base: {
    cynefinComplexBg: '#e8f5e9',
    cynefinComplicatedBg: '#e3f2fd',
    cynefinChaoticBg: '#fbe9e7',
    cynefinClearBg: '#fff8e1',
    cynefinConfusionBg: '#f3e5f5',
    cynefinBoundaryColor: {
      none: '#0b0b0b',
      'background:light': '#002699',
      'background:dark': '#d5b296',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    cynefinCliffColor: '#8b0000',
    cynefinArrowColor: {
      none: '#0b0b0b',
      'background:light': '#002699',
      'background:dark': '#d5b296',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    cynefinTextColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    cynefinLabelColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
  },
};

describe('cynefin colours under one override (D654, D658)', () => {
  describeDiagramOverrides(cynefin.theme, V13);
});
