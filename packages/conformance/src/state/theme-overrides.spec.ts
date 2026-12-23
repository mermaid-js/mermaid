/**
 * State's theme-table colours in the five classic themes under the override matrix of
 * `override-matrix.ts` (D654, D658): every colour variable that resolves has the value of `V13`
 * with no override and under each override. `V13` holds v13's own values, printed by the capture
 * tool (`override-matrix.ts` says how to run it); a value that changes on purpose is pasted again
 * from the tool.
 */

import { state } from '@mermaid-js/diagram-state';
import { describe } from 'vitest';
import { describeTagVariables } from '../edge-label-tag-paint.ts';
import { describeDiagramOverrides, type ReferenceTable } from '../override-matrix.ts';

/** v13's state colours: `capture-theme-overrides.ts state`. */
const V13: ReferenceTable = {
  default: {
    compositeBackground: '#ffffff',
    compositeTitleBackground: '#ececff',
    altBackground: '#f0f0f0',
    stateLabelColor: {
      none: '#131300',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    compositeTitleColor: {
      none: '#131300',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    stateEdgeLabelBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    stateEdgeLabelColor: { none: '#333333', 'background:dark': '#ffffff' },
    stateBkg: { none: '#ececff', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    transitionColor: { none: '#333333', 'lineColor:light': '#ffd966', 'lineColor:dark': '#2a4d69' },
    transitionLabelColor: { none: '#333333', 'background:dark': '#ffffff' },
  },
  dark: {
    compositeBackground: {
      none: '#333333',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    compositeTitleBackground: {
      none: '#1f2020',
      'mainBkg:light': '#ffd966',
      'mainBkg:dark': '#2a4d69',
    },
    altBackground: '#555555',
    stateLabelColor: {
      none: '#e0dfdf',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    compositeTitleColor: {
      none: '#e0dfdf',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    stateEdgeLabelBackground: {
      none: '#333333',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    stateEdgeLabelColor: { none: '#cccccc', 'background:light': '#000000' },
    stateBkg: { none: '#1f2020', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    transitionColor: { none: '#d3d3d3', 'lineColor:light': '#ffd966', 'lineColor:dark': '#2a4d69' },
    transitionLabelColor: { none: '#cccccc', 'background:light': '#000000' },
  },
  forest: {
    compositeBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    compositeTitleBackground: {
      none: '#cde498',
      'mainBkg:light': '#ffd966',
      'mainBkg:dark': '#2a4d69',
    },
    altBackground: '#f0f0f0',
    stateLabelColor: {
      none: '#321b67',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    compositeTitleColor: {
      none: '#321b67',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    stateEdgeLabelBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    stateEdgeLabelColor: { none: '#000000', 'background:dark': '#ffffff' },
    stateBkg: { none: '#cde498', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    transitionColor: { none: '#000000', 'lineColor:light': '#ffd966', 'lineColor:dark': '#2a4d69' },
    transitionLabelColor: { none: '#000000', 'background:dark': '#ffffff' },
  },
  neutral: {
    compositeBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    compositeTitleBackground: {
      none: '#eeeeee',
      'mainBkg:light': '#ffd966',
      'mainBkg:dark': '#2a4d69',
    },
    altBackground: '#f4f4f4',
    stateLabelColor: {
      none: '#111111',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    compositeTitleColor: {
      none: '#111111',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    stateEdgeLabelBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    stateEdgeLabelColor: { none: '#000000', 'background:dark': '#ffffff' },
    stateBkg: { none: '#eeeeee', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    transitionColor: { none: '#666666', 'lineColor:light': '#ffd966', 'lineColor:dark': '#2a4d69' },
    transitionLabelColor: { none: '#000000', 'background:dark': '#ffffff' },
  },
  base: {
    compositeBackground: {
      none: '#f4f4f4',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    compositeTitleBackground: {
      none: '#fff4dd',
      'primaryColor:light': '#ffd966',
      'primaryColor:dark': '#2a4d69',
      'mainBkg:light': '#ffd966',
      'mainBkg:dark': '#2a4d69',
    },
    altBackground: {
      none: '#f6f9ff',
      'primaryColor:light': '#809fff',
      'primaryColor:dark': '#7b5231',
      'tertiaryColor:light': '#ffd966',
      'tertiaryColor:dark': '#2a4d69',
    },
    stateLabelColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    compositeTitleColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    stateEdgeLabelBackground: {
      none: '#f4f4f4',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    stateEdgeLabelColor: {
      none: '#333333',
      'background:dark': '#ffffff',
      'primaryTextColor:light': '#000000',
      'primaryTextColor:dark': '#2a4d69',
    },
    stateBkg: {
      none: '#fff4dd',
      'primaryColor:light': '#ffd966',
      'primaryColor:dark': '#2a4d69',
      'mainBkg:light': '#ffd966',
      'mainBkg:dark': '#2a4d69',
    },
    transitionColor: {
      none: '#0b0b0b',
      'background:light': '#002699',
      'background:dark': '#d5b296',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    transitionLabelColor: {
      none: '#333333',
      'background:dark': '#ffffff',
      'primaryTextColor:light': '#000000',
      'primaryTextColor:dark': '#2a4d69',
    },
  },
};

describe('state colours under one override (D654, D658)', () => {
  describeDiagramOverrides(state.theme, V13);
});

describe('the state transition-label tag (#1346, D713, D715)', () => {
  describeTagVariables('state', 'state-diagram-v2', ['tags', 'tags-in-container']);
});
