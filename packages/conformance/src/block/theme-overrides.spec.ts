/**
 * Block's theme-table colours in the five classic themes under the override matrix of
 * `override-matrix.ts` (D654, D658): every colour variable that resolves has the value of `V13`
 * with no override and under each override. `V13` holds v13's own values, printed by the capture
 * tool (`override-matrix.ts` says how to run it); a value that changes on purpose is pasted again
 * from the tool.
 */

import { block } from '@mermaid-js/diagram-block';
import { describe } from 'vitest';
import { describeDiagramOverrides, type ReferenceTable } from '../override-matrix.ts';

/** v13's block colours: `capture-theme-overrides.ts block`. */
const V13: ReferenceTable = {
  default: {
    blockEdgeLabelBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    blockEdgeLabelColor: { none: '#333333', 'background:dark': '#ffffff' },
  },
  dark: {
    blockEdgeLabelBackground: {
      none: '#333333',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    blockEdgeLabelColor: { none: '#cccccc', 'background:light': '#000000' },
  },
  forest: {
    blockEdgeLabelBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    blockEdgeLabelColor: { none: '#000000', 'background:dark': '#ffffff' },
  },
  neutral: {
    blockEdgeLabelBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    blockEdgeLabelColor: { none: '#000000', 'background:dark': '#ffffff' },
  },
  base: {
    blockEdgeLabelBackground: {
      none: '#f4f4f4',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    blockEdgeLabelColor: {
      none: '#333333',
      'background:dark': '#ffffff',
      'primaryTextColor:light': '#000000',
      'primaryTextColor:dark': '#2a4d69',
    },
  },
};

describe('block colours under one override (D654, D658)', () => {
  describeDiagramOverrides(block.theme, V13);
});
