/**
 * Usecase's theme-table colours in the five classic themes under the override matrix of
 * `override-matrix.ts` (D654, D658): every colour variable that resolves has the value of `V13`
 * with no override and under each override. `V13` holds v13's own values, printed by the capture
 * tool (`override-matrix.ts` says how to run it); a value that changes on purpose is pasted again
 * from the tool.
 */

import { usecase } from '@mermaid-js/diagram-usecase';
import { describe } from 'vitest';
import { describeDiagramOverrides, type ReferenceTable } from '../override-matrix.ts';

/** v13's usecase colours: `capture-theme-overrides.ts usecase`. */
const V13: ReferenceTable = {
  default: {
    usecaseActorBkg: { none: '#ececff', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    usecaseActorBorder: '#9370db',
    usecaseBkg: { none: '#ececff', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    usecaseBorder: '#9370db',
    usecaseBoundaryBkg: '#ffffde',
    usecaseBoundaryBorder: '#aaaa33',
    usecaseIncludeLine: {
      none: '#333333',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    usecaseExtendLine: {
      none: '#333333',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    usecaseEdgeLabelBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    usecaseEdgeLabelColor: { none: '#333333', 'background:dark': '#ffffff' },
  },
  dark: {
    usecaseActorBkg: { none: '#1f2020', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    usecaseActorBorder: '#cccccc',
    usecaseBkg: { none: '#1f2020', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    usecaseBorder: '#cccccc',
    usecaseBoundaryBkg: { none: '#474949', 'mainBkg:light': '#ffedb8', 'mainBkg:dark': '#4178a3' },
    usecaseBoundaryBorder: '#ffffff40',
    usecaseIncludeLine: {
      none: '#d3d3d3',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    usecaseExtendLine: {
      none: '#d3d3d3',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    usecaseEdgeLabelBackground: {
      none: '#333333',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    usecaseEdgeLabelColor: { none: '#cccccc', 'background:light': '#000000' },
  },
  forest: {
    usecaseActorBkg: { none: '#cde498', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    usecaseActorBorder: '#a6cf47',
    usecaseBkg: { none: '#cde498', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    usecaseBorder: '#13540c',
    usecaseBoundaryBkg: '#cdffb2',
    usecaseBoundaryBorder: '#6eaa49',
    usecaseIncludeLine: {
      none: '#000000',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    usecaseExtendLine: {
      none: '#000000',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    usecaseEdgeLabelBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    usecaseEdgeLabelColor: { none: '#000000', 'background:dark': '#ffffff' },
  },
  neutral: {
    usecaseActorBkg: { none: '#eeeeee', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    usecaseActorBorder: '#d4d4d4',
    usecaseBkg: { none: '#eeeeee', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    usecaseBorder: '#999999',
    usecaseBoundaryBkg: '#fcfcfc',
    usecaseBoundaryBorder: '#707070',
    usecaseIncludeLine: {
      none: '#666666',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    usecaseExtendLine: {
      none: '#666666',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    usecaseEdgeLabelBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    usecaseEdgeLabelColor: { none: '#000000', 'background:dark': '#ffffff' },
  },
  base: {
    usecaseActorBkg: {
      none: '#fff4dd',
      'primaryColor:light': '#ffd966',
      'primaryColor:dark': '#2a4d69',
      'mainBkg:light': '#ffd966',
      'mainBkg:dark': '#2a4d69',
    },
    usecaseActorBorder: {
      none: '#d9cfbc',
      'primaryColor:light': '#d9b857',
      'primaryColor:dark': '#244159',
      darkMode: '#fff6e4',
    },
    usecaseBkg: {
      none: '#fff4dd',
      'primaryColor:light': '#ffd966',
      'primaryColor:dark': '#2a4d69',
      'mainBkg:light': '#ffd966',
      'mainBkg:dark': '#2a4d69',
    },
    usecaseBorder: {
      none: '#d9cfbc',
      'primaryColor:light': '#d9b857',
      'primaryColor:dark': '#244159',
      darkMode: '#fff6e4',
    },
    usecaseBoundaryBkg: {
      none: '#f6f9ff',
      'primaryColor:light': '#809fff',
      'primaryColor:dark': '#7b5231',
      'tertiaryColor:light': '#ffd966',
      'tertiaryColor:dark': '#2a4d69',
    },
    usecaseBoundaryBorder: {
      none: '#d2d4d9',
      'primaryColor:light': '#6c87d9',
      'primaryColor:dark': '#69462a',
      'tertiaryColor:light': '#d9b857',
      'tertiaryColor:dark': '#244159',
      darkMode: '#f8faff',
    },
    usecaseIncludeLine: {
      none: '#0b0b0b',
      'background:light': '#002699',
      'background:dark': '#d5b296',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    usecaseExtendLine: {
      none: '#0b0b0b',
      'background:light': '#002699',
      'background:dark': '#d5b296',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    usecaseEdgeLabelBackground: {
      none: '#f4f4f4',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    usecaseEdgeLabelColor: {
      none: '#333333',
      'background:dark': '#ffffff',
      'primaryTextColor:light': '#000000',
      'primaryTextColor:dark': '#2a4d69',
    },
  },
};

describe('usecase colours under one override (D654, D658)', () => {
  describeDiagramOverrides(usecase.theme, V13);
});
