/**
 * Er's theme-table colours in the five classic themes under the override matrix of
 * `override-matrix.ts` (D654, D658): every colour variable that resolves has the value of `V13`
 * with no override and under each override. `V13` holds v13's own values, printed by the capture
 * tool (`override-matrix.ts` says how to run it); a value that changes on purpose is pasted again
 * from the tool.
 */

import { er } from '@mermaid-js/diagram-er';
import { describe } from 'vitest';
import { describeTagVariables } from '../edge-label-tag-paint.ts';
import { describeDiagramOverrides, type ReferenceTable } from '../override-matrix.ts';

/** v13's er colours: `capture-theme-overrides.ts er`. */
const V13: ReferenceTable = {
  default: {
    rowOdd: '#ffffff',
    rowEven: { none: '#f1f1ff', 'primaryColor:light': '#ffda6b', 'primaryColor:dark': '#2b506d' },
    erEdgeLabelBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    erEdgeLabelColor: { none: '#333333', 'background:dark': '#ffffff' },
    erMarkerFill: '#ffffff',
    erRowOddTextColor: '#333333',
    erRowEvenTextColor: { none: '#333333', 'primaryColor:dark': '#ffffff' },
  },
  dark: {
    rowOdd: '#2c2d2d',
    rowEven: '#060606',
    erEdgeLabelBackground: {
      none: '#333333',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    erEdgeLabelColor: { none: '#cccccc', 'background:light': '#000000' },
    erMarkerFill: '#ffffff',
    erRowOddTextColor: '#cccccc',
    erRowEvenTextColor: '#cccccc',
  },
  forest: {
    rowOdd: { none: '#ffffff', darkMode: '#d7e9ac' },
    rowEven: { none: '#f4f9e9', 'mainBkg:light': '#fff2cc', 'mainBkg:dark': '#4782b2' },
    erEdgeLabelBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    erEdgeLabelColor: { none: '#000000', 'background:dark': '#ffffff' },
    erMarkerFill: '#ffffff',
    erRowOddTextColor: '#000000',
    erRowEvenTextColor: '#000000',
  },
  neutral: {
    rowOdd: '#ffffff',
    rowEven: '#f4f4f4',
    erEdgeLabelBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    erEdgeLabelColor: { none: '#000000', 'background:dark': '#ffffff' },
    erMarkerFill: '#ffffff',
    erRowOddTextColor: '#000000',
    erRowEvenTextColor: '#000000',
  },
  base: {
    rowOdd: { none: '#ffffff', darkMode: '#fffcf6' },
    rowEven: {
      none: '#fffcf6',
      'primaryColor:light': '#ffdf80',
      'primaryColor:dark': '#315a7b',
      'mainBkg:light': '#ffdf80',
      'mainBkg:dark': '#315a7b',
      darkMode: '#ffe3aa',
    },
    erEdgeLabelBackground: {
      none: '#f4f4f4',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    erEdgeLabelColor: {
      none: '#333333',
      'background:dark': '#ffffff',
      'primaryTextColor:light': '#000000',
      'primaryTextColor:dark': '#2a4d69',
    },
    erMarkerFill: '#ffffff',
    erRowOddTextColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    erRowEvenTextColor: {
      none: '#333333',
      'primaryColor:dark': '#f4f4f4',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
      'mainBkg:dark': '#f4f4f4',
    },
  },
};

describe('er colours under one override (D654, D658)', () => {
  describeDiagramOverrides(er.theme, V13);
});

describe('the ER relationship-label tag (#1347, D713, D715)', () => {
  describeTagVariables('er', 'er-diagram', ['tags', 'tags-in-container']);
});
