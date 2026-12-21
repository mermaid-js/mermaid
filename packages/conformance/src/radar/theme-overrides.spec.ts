/**
 * Radar's theme-table colours in the five classic themes under the override matrix of
 * `override-matrix.ts` (D654, D658): every colour variable that resolves has the value of `V13`
 * with no override and under each override. `V13` holds v13's own values, printed by the capture
 * tool (`override-matrix.ts` says how to run it); a value that changes on purpose is pasted again
 * from the tool.
 */

import { radar } from '@mermaid-js/diagram-radar';
import { describe } from 'vitest';
import { describeDiagramOverrides, type ReferenceTable } from '../override-matrix.ts';

/** v13's radar colours: `capture-theme-overrides.ts radar`. */
const V13: ReferenceTable = {
  default: {
    radarAxisColor: { none: '#333333', 'lineColor:light': '#ffd966', 'lineColor:dark': '#2a4d69' },
    radarGraticuleColor: '#dedede',
  },
  dark: {
    radarAxisColor: { none: '#d3d3d3', 'lineColor:light': '#ffd966', 'lineColor:dark': '#2a4d69' },
    radarGraticuleColor: '#dedede',
  },
  forest: {
    radarAxisColor: { none: '#000000', 'lineColor:light': '#ffd966', 'lineColor:dark': '#2a4d69' },
    radarGraticuleColor: '#dedede',
  },
  neutral: {
    radarAxisColor: { none: '#666666', 'lineColor:light': '#ffd966', 'lineColor:dark': '#2a4d69' },
    radarGraticuleColor: '#dedede',
  },
  base: {
    radarAxisColor: {
      none: '#0b0b0b',
      'background:light': '#002699',
      'background:dark': '#d5b296',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    radarGraticuleColor: '#dedede',
  },
};

describe('radar colours under one override (D654, D658)', () => {
  describeDiagramOverrides(radar.theme, V13);
});
