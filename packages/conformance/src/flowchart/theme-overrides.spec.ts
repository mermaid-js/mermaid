/**
 * Flowchart's theme-table colours in the five classic themes under the override matrix of
 * `override-matrix.ts` (D654, D658): every colour variable that resolves has the value of `V13`
 * with no override and under each override. `V13` holds v13's own values, printed by the capture
 * tool (`override-matrix.ts` says how to run it); a value that changes on purpose is pasted again
 * from the tool.
 */

import { flowchart } from '@mermaid-js/diagram-flowchart';
import { describe } from 'vitest';
import { describeDiagramOverrides, type ReferenceTable } from '../override-matrix.ts';

/** v13's flowchart colours: `capture-theme-overrides.ts flowchart`. */
const V13: ReferenceTable = {
  default: {
    flowchartEdgeLabelBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    flowchartEdgeLabelColor: { none: '#333333', 'background:dark': '#ffffff' },
  },
  dark: {
    flowchartEdgeLabelBackground: {
      none: '#333333',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    flowchartEdgeLabelColor: { none: '#cccccc', 'background:light': '#000000' },
  },
  forest: {
    flowchartEdgeLabelBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    flowchartEdgeLabelColor: { none: '#000000', 'background:dark': '#ffffff' },
  },
  neutral: {
    flowchartEdgeLabelBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    flowchartEdgeLabelColor: { none: '#000000', 'background:dark': '#ffffff' },
  },
  base: {
    flowchartEdgeLabelBackground: {
      none: '#f4f4f4',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    flowchartEdgeLabelColor: {
      none: '#333333',
      'background:dark': '#ffffff',
      'primaryTextColor:light': '#000000',
      'primaryTextColor:dark': '#2a4d69',
    },
  },
};

describe('flowchart colours under one override (D654, D658)', () => {
  describeDiagramOverrides(flowchart.theme, V13);
});
