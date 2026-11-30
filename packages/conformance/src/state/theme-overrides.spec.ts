/**
 * #1037 (spec #1035 T0, D654): state's theme-table colours in the five classic themes against v12
 * 12.2.0 under the override matrix of `override-matrix.ts`. Where a variable matches v12 with no
 * override, it must match under every override; where it differs with no override, it must move
 * under exactly the overrides that move v12's. v12's values are the literals of `V12`, printed by
 * the capture tool (`override-matrix.ts` says how to run it), so the spec runs without v12. Each
 * difference is listed in `DIFFERENCES` as `theme / override / variable`, under the decision that
 * accounts for it (a D-id with a MIGRATION row): an unlisted difference fails, and so does a
 * listed one that has gone.
 */

import { state } from '@mermaid-js/diagram-state';
import { describe } from 'vitest';
import { describeTagVariables } from '../edge-label-tag-paint.ts';
import { describeDiagramOverrides, keys, type ReferenceTable } from '../override-matrix.ts';

/** v12 12.2.0's state colours: `capture-theme-overrides.ts state`. */
const V12: ReferenceTable = {
  default: {
    compositeBackground: '#ffffff',
    compositeTitleBackground: '#ececff',
    altBackground: '#f0f0f0',
    stateLabelColor: '#131300',
    stateBkg: '#ececff',
    transitionColor: '#333333',
    transitionLabelColor: '#333333',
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
    stateBkg: { none: '#1f2020', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    transitionColor: '#d3d3d3',
    transitionLabelColor: '#cccccc',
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
    stateBkg: { none: '#cde498', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    transitionColor: { none: '#000000', 'lineColor:light': '#ffd966', 'lineColor:dark': '#2a4d69' },
    transitionLabelColor: '#000000',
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
    stateBkg: { none: '#eeeeee', 'mainBkg:light': '#ffd966', 'mainBkg:dark': '#2a4d69' },
    transitionColor: '#000000',
    transitionLabelColor: '#000000',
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
      darkMode: '#eeeeee',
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
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
      darkMode: '#eeeeee',
    },
  },
};

/**
 * Each difference from v12, keyed `theme / override / variable`, grouped by the decision that
 * accounts for it (D654).
 */
const DIFFERENCES: Readonly<Record<string, readonly string[]>> = {
  "D638: an author's primaryTextColor recolours state text and composite titles in default too; v12's default fixed stateLabelColor before the override was applied":
    [...keys('default', ['primaryTextColor:light', 'primaryTextColor:dark'], ['stateLabelColor'])],
  "D571: v12's darkMode turns base's primaryTextColor, and the text inks that follow it, to #eee; v13's darkMode switches only the derivation rules":
    [...keys('base', ['darkMode'], ['stateLabelColor', 'transitionLabelColor'])],
  'D814: setting lineColor recolours state transitions and arrowheads together in every theme; v12 fixed transitionColor before overrides in default, dark and neutral':
    [
      ...keys('default', ['lineColor:light', 'lineColor:dark'], ['transitionColor']),
      ...keys('dark', ['lineColor:light', 'lineColor:dark'], ['transitionColor']),
      ...keys('neutral', ['lineColor:light', 'lineColor:dark'], ['transitionColor']),
    ],
  "D815: stateBkg follows mainBkg in every theme; v12's default fixed stateBkg before a mainBkg override was applied":
    [...keys('default', ['mainBkg:light', 'mainBkg:dark'], ['stateBkg'])],
  'D713, D815: transitionLabelColor defaults to stateEdgeLabelColor, which flips to black or white when an override leaves textColor unreadable on the transition tag':
    [
      ...keys('default', ['background:dark'], ['transitionLabelColor']),
      ...keys('dark', ['background:light'], ['transitionLabelColor']),
      ...keys('forest', ['background:dark'], ['transitionLabelColor']),
      ...keys('neutral', ['background:dark'], ['transitionLabelColor']),
      ...keys('base', ['background:dark', 'primaryTextColor:light'], ['transitionLabelColor']),
    ],
};

/**
 * The variables that differ from v12 with no override, which the type's no-override spec
 * accounts for: each is compared by its response only (D654).
 */
const RESPONSE_ONLY: readonly string[] = [...keys('neutral', ['none'], ['transitionColor'])];

describe('state colours under one override, against v12 12.2.0 (#1037, D654)', () => {
  describeDiagramOverrides(state.theme, {
    reference: V12,
    differences: DIFFERENCES,
    responseOnly: RESPONSE_ONLY,
  });
});

describe('the state transition-label tag (#1346, D713, D715)', () => {
  describeTagVariables('state', 'state-diagram-v2', ['tags', 'tags-in-container']);
});
