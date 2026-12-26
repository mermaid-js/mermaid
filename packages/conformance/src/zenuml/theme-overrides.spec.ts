/**
 * Zenuml's theme-table colours in the five classic themes under the override matrix of
 * `override-matrix.ts` (D654, D658): every colour variable that resolves has the value of `V13`
 * with no override and under each override. `V13` holds v13's own values, printed by the capture
 * tool (`override-matrix.ts` says how to run it); a value that changes on purpose is pasted again
 * from the tool.
 */

import { zenuml } from '@mermaid-js/diagram-zenuml';
import { describe } from 'vitest';
import { describeDiagramOverrides, type ReferenceTable } from '../override-matrix.ts';

/** v13's zenuml colours: `capture-theme-overrides.ts zenuml`. */
const V13: ReferenceTable = {
  default: {
    zenumlFrameBkg: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    zenumlFrameBorder: '#9370db',
    zenumlActorBkg: { none: '#ececff', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    zenumlActorBorder: '#9370db',
    zenumlSequenceColor: '#333333',
    zenumlCommentColor: '#333333',
    zenumlActorTextColor: '#000000',
    zenumlLifelineColor: '#9370db',
    zenumlMessageColor: '#333333',
    zenumlMessageTextColor: '#333333',
    zenumlActivationBkg: '#f4f4f4',
    zenumlActivationBorder: '#666666',
    zenumlFragmentBkg: { none: '#ececff', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    zenumlFragmentBorder: '#9370db',
    zenumlFragmentTextColor: '#000000',
    zenumlDividerTextColor: '#000000',
    zenumlDividerBkg: '#ffffde',
    zenumlDividerBorder: '#aaaa33',
    zenumlStarterColor: {
      none: '#333333',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
  },
  dark: {
    zenumlFrameBkg: {
      none: '#333333',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    zenumlFrameBorder: '#cccccc',
    zenumlActorBkg: { none: '#1f2020', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    zenumlActorBorder: '#cccccc',
    zenumlSequenceColor: '#d3d3d3',
    zenumlCommentColor: '#d3d3d3',
    zenumlActorTextColor: '#d3d3d3',
    zenumlLifelineColor: '#cccccc',
    zenumlMessageColor: '#d3d3d3',
    zenumlMessageTextColor: '#d3d3d3',
    zenumlActivationBkg: {
      none: '#474949',
      'secondaryColor:light': '#ffd966',
      'secondaryColor:dark': '#2a4d69',
    },
    zenumlActivationBorder: '#cccccc',
    zenumlFragmentBkg: { none: '#1f2020', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    zenumlFragmentBorder: '#cccccc',
    zenumlFragmentTextColor: '#d3d3d3',
    zenumlDividerTextColor: '#d3d3d3',
    zenumlDividerBkg: { none: '#474949', 'mainBkg:light': '#ffedb8', 'mainBkg:dark': '#4178a3' },
    zenumlDividerBorder: '#ffffff40',
    zenumlStarterColor: {
      none: '#d3d3d3',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
  },
  forest: {
    zenumlFrameBkg: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    zenumlFrameBorder: '#326932',
    zenumlActorBkg: { none: '#cde498', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    zenumlActorBorder: '#a6cf47',
    zenumlSequenceColor: '#333333',
    zenumlCommentColor: '#333333',
    zenumlActorTextColor: '#000000',
    zenumlLifelineColor: '#a6cf47',
    zenumlMessageColor: '#333333',
    zenumlMessageTextColor: '#333333',
    zenumlActivationBkg: '#f4f4f4',
    zenumlActivationBorder: '#666666',
    zenumlFragmentBkg: { none: '#cde498', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    zenumlFragmentBorder: '#326932',
    zenumlFragmentTextColor: '#000000',
    zenumlDividerTextColor: '#000000',
    zenumlDividerBkg: '#cdffb2',
    zenumlDividerBorder: '#6eaa49',
    zenumlStarterColor: {
      none: '#000000',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
  },
  neutral: {
    zenumlFrameBkg: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    zenumlFrameBorder: '#d4d4d4',
    zenumlActorBkg: { none: '#eeeeee', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    zenumlActorBorder: '#d4d4d4',
    zenumlSequenceColor: '#333333',
    zenumlCommentColor: '#333333',
    zenumlActorTextColor: '#333333',
    zenumlLifelineColor: '#d4d4d4',
    zenumlMessageColor: '#333333',
    zenumlMessageTextColor: '#333333',
    zenumlActivationBkg: '#f4f4f4',
    zenumlActivationBorder: '#666666',
    zenumlFragmentBkg: { none: '#eeeeee', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    zenumlFragmentBorder: '#d4d4d4',
    zenumlFragmentTextColor: '#333333',
    zenumlDividerTextColor: '#333333',
    zenumlDividerBkg: '#fcfcfc',
    zenumlDividerBorder: '#707070',
    zenumlStarterColor: {
      none: '#666666',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
  },
  base: {
    zenumlFrameBkg: {
      none: '#f4f4f4',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    zenumlFrameBorder: {
      none: '#d9cfbc',
      'primaryColor:light': '#d9b857',
      'primaryColor:dark': '#244159',
      darkMode: '#fff6e4',
    },
    zenumlActorBkg: {
      none: '#fff4dd',
      'primaryColor:light': '#ffd966',
      'primaryColor:dark': '#2a4d69',
      'mainBkg:light': '#ffd966',
      'mainBkg:dark': '#2a4d69',
    },
    zenumlActorBorder: {
      none: '#d9cfbc',
      'primaryColor:light': '#d9b857',
      'primaryColor:dark': '#244159',
      darkMode: '#fff6e4',
    },
    zenumlSequenceColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    zenumlCommentColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    zenumlActorTextColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    zenumlLifelineColor: {
      none: '#d9cfbc',
      'primaryColor:light': '#d9b857',
      'primaryColor:dark': '#244159',
      darkMode: '#fff6e4',
    },
    zenumlMessageColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    zenumlMessageTextColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    zenumlActivationBkg: {
      none: '#f4ddff',
      'primaryColor:light': '#d966ff',
      'primaryColor:dark': '#4d692a',
      'secondaryColor:light': '#ffd966',
      'secondaryColor:dark': '#2a4d69',
    },
    zenumlActivationBorder: {
      none: '#d5c1df',
      'primaryColor:light': '#be59df',
      'primaryColor:dark': '#435c25',
      'secondaryColor:light': '#dfbe59',
      'secondaryColor:dark': '#25435c',
    },
    zenumlFragmentBkg: {
      none: '#fff4dd',
      'primaryColor:light': '#ffd966',
      'primaryColor:dark': '#2a4d69',
      'mainBkg:light': '#ffd966',
      'mainBkg:dark': '#2a4d69',
    },
    zenumlFragmentBorder: {
      none: '#d9cfbc',
      'primaryColor:light': '#d9b857',
      'primaryColor:dark': '#244159',
      darkMode: '#fff6e4',
    },
    zenumlFragmentTextColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    zenumlDividerTextColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    zenumlDividerBkg: {
      none: '#f6f9ff',
      'primaryColor:light': '#809fff',
      'primaryColor:dark': '#7b5231',
      'tertiaryColor:light': '#ffd966',
      'tertiaryColor:dark': '#2a4d69',
    },
    zenumlDividerBorder: {
      none: '#d2d4d9',
      'primaryColor:light': '#6c87d9',
      'primaryColor:dark': '#69462a',
      'tertiaryColor:light': '#d9b857',
      'tertiaryColor:dark': '#244159',
      darkMode: '#f8faff',
    },
    zenumlStarterColor: {
      none: '#0b0b0b',
      'background:light': '#002699',
      'background:dark': '#d5b296',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
  },
};

describe('zenuml colours under one override (D654, D658)', () => {
  describeDiagramOverrides(zenuml.theme, V13);
});
