/**
 * Sequence's theme-table colours in the five classic themes under the override matrix of
 * `override-matrix.ts` (D654, D658): every colour variable that resolves has the value of `V13`
 * with no override and under each override. `V13` holds v13's own values, printed by the capture
 * tool (`override-matrix.ts` says how to run it); a value that changes on purpose is pasted again
 * from the tool.
 */

import { sequence } from '@mermaid-js/diagram-sequence';
import { describe } from 'vitest';
import { describeDiagramOverrides, type ReferenceTable } from '../override-matrix.ts';

/** v13's sequence colours: `capture-theme-overrides.ts sequence`. */
const V13: ReferenceTable = {
  default: {
    actorTextColor: '#000000',
    actorLineColor: '#9370db',
    signalColor: '#333333',
    signalTextColor: '#333333',
    labelBoxBkgColor: { none: '#ececff', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    labelBoxBorderColor: '#9370db',
    labelTextColor: '#000000',
    loopTextColor: '#000000',
    activationBkgColor: '#f4f4f4',
    activationBorderColor: '#666666',
    sequenceNumberColor: '#ffffff',
    rectBkgColor: '#f9ffec',
  },
  dark: {
    actorTextColor: '#d3d3d3',
    actorLineColor: '#cccccc',
    signalColor: '#d3d3d3',
    signalTextColor: '#d3d3d3',
    labelBoxBkgColor: { none: '#1f2020', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    labelBoxBorderColor: '#cccccc',
    labelTextColor: '#d3d3d3',
    loopTextColor: '#d3d3d3',
    activationBkgColor: { none: '#474949', 'mainBkg:light': '#ffedb8', 'mainBkg:dark': '#4178a3' },
    activationBorderColor: '#cccccc',
    sequenceNumberColor: '#000000',
    rectBkgColor: {
      none: '#201f1f',
      'tertiaryColor:light': '#ffd966',
      'tertiaryColor:dark': '#2a4d69',
    },
  },
  forest: {
    actorTextColor: '#000000',
    actorLineColor: '#a6cf47',
    signalColor: '#333333',
    signalTextColor: '#333333',
    labelBoxBkgColor: { none: '#cde498', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    labelBoxBorderColor: '#326932',
    labelTextColor: '#000000',
    loopTextColor: '#000000',
    activationBkgColor: '#f4f4f4',
    activationBorderColor: '#666666',
    sequenceNumberColor: '#ffffff',
    rectBkgColor: {
      none: '#e1efc0',
      'tertiaryColor:light': '#ffd966',
      'tertiaryColor:dark': '#2a4d69',
    },
  },
  neutral: {
    actorTextColor: '#333333',
    actorLineColor: '#d4d4d4',
    signalColor: '#333333',
    signalTextColor: '#333333',
    labelBoxBkgColor: { none: '#eeeeee', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    labelBoxBorderColor: '#d4d4d4',
    labelTextColor: '#333333',
    loopTextColor: '#333333',
    activationBkgColor: '#f4f4f4',
    activationBorderColor: '#666666',
    sequenceNumberColor: '#ffffff',
    rectBkgColor: {
      none: '#eeeeee',
      'tertiaryColor:light': '#ffd966',
      'tertiaryColor:dark': '#2a4d69',
    },
  },
  base: {
    actorTextColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    actorLineColor: {
      none: '#d9cfbc',
      'primaryColor:light': '#d9b857',
      'primaryColor:dark': '#244159',
      darkMode: '#fff6e4',
    },
    signalColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    signalTextColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    labelBoxBkgColor: {
      none: '#fff4dd',
      'primaryColor:light': '#ffd966',
      'primaryColor:dark': '#2a4d69',
      'mainBkg:light': '#ffd966',
      'mainBkg:dark': '#2a4d69',
    },
    labelBoxBorderColor: {
      none: '#d9cfbc',
      'primaryColor:light': '#d9b857',
      'primaryColor:dark': '#244159',
      darkMode: '#fff6e4',
    },
    labelTextColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    loopTextColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    activationBkgColor: {
      none: '#f4ddff',
      'primaryColor:light': '#d966ff',
      'primaryColor:dark': '#4d692a',
      'secondaryColor:light': '#ffd966',
      'secondaryColor:dark': '#2a4d69',
    },
    activationBorderColor: {
      none: '#d5c1df',
      'primaryColor:light': '#be59df',
      'primaryColor:dark': '#435c25',
      'secondaryColor:light': '#dfbe59',
      'secondaryColor:dark': '#25435c',
    },
    sequenceNumberColor: {
      none: '#f4f4f4',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
      'lineColor:light': '#002699',
      'lineColor:dark': '#d5b296',
    },
    rectBkgColor: {
      none: '#f6f9ff',
      'primaryColor:light': '#809fff',
      'primaryColor:dark': '#7b5231',
      'tertiaryColor:light': '#ffd966',
      'tertiaryColor:dark': '#2a4d69',
    },
  },
};

describe('sequence colours under one override (D654, D658)', () => {
  describeDiagramOverrides(sequence.theme, V13);
});
