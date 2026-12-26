/**
 * Railroad's theme-table colours in the five classic themes under the override matrix of
 * `override-matrix.ts` (D654, D658): every colour variable that resolves has the value of `V13`
 * with no override and under each override. `V13` holds v13's own values, printed by the capture
 * tool (`override-matrix.ts` says how to run it); a value that changes on purpose is pasted again
 * from the tool.
 */

import { railroad } from '@mermaid-js/diagram-railroad';
import { describe } from 'vitest';
import { describeDiagramOverrides, type ReferenceTable } from '../override-matrix.ts';

/** v13's railroad colours: `capture-theme-overrides.ts railroad`. */
const V13: ReferenceTable = {
  default: {
    railroadTerminalFill: '#ffffde',
    railroadTerminalStroke: '#eeeebc',
    railroadTerminalTextColor: '#000021',
    railroadNonTerminalFill: {
      none: '#ececff',
      'mainBkg:light': '#ffd966',
      'mainBkg:dark': '#2a4d69',
    },
    railroadNonTerminalStroke: '#c7c7f1',
    railroadNonTerminalTextColor: {
      none: '#131300',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    railroadLineColor: {
      none: '#333333',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    railroadMarkerFill: {
      none: '#333333',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    railroadSpecialFill: {
      none: '#f9ffec',
      'tertiaryColor:light': '#ffd966',
      'tertiaryColor:dark': '#2a4d69',
    },
    railroadSpecialStroke: '#e3f1c7',
    railroadRuleNameColor: '#333333',
  },
  dark: {
    railroadTerminalFill: {
      none: '#474949',
      'mainBkg:light': '#ffedb8',
      'mainBkg:dark': '#4178a3',
    },
    railroadTerminalStroke: '#2f2f2f',
    railroadTerminalTextColor: {
      none: '#e0dfdf',
      'secondaryColor:light': '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#333333',
    },
    railroadNonTerminalFill: {
      none: '#1f2020',
      'mainBkg:light': '#ffd966',
      'mainBkg:dark': '#2a4d69',
    },
    railroadNonTerminalStroke: '#cccccc',
    railroadNonTerminalTextColor: {
      none: '#e0dfdf',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    railroadLineColor: {
      none: '#d3d3d3',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    railroadMarkerFill: {
      none: '#d3d3d3',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    railroadSpecialFill: {
      none: '#201f1f',
      'tertiaryColor:light': '#ffd966',
      'tertiaryColor:dark': '#2a4d69',
    },
    railroadSpecialStroke: '#060606',
    railroadRuleNameColor: '#f9fffe',
  },
  forest: {
    railroadTerminalFill: '#cdffb2',
    railroadTerminalStroke: '#b4e599',
    railroadTerminalTextColor: '#32004d',
    railroadNonTerminalFill: {
      none: '#cde498',
      'mainBkg:light': '#ffd966',
      'mainBkg:dark': '#2a4d69',
    },
    railroadNonTerminalStroke: '#abb594',
    railroadNonTerminalTextColor: {
      none: '#321b67',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    railroadLineColor: {
      none: '#000000',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    railroadMarkerFill: {
      none: '#000000',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    railroadSpecialFill: {
      none: '#e1efc0',
      'tertiaryColor:light': '#ffd966',
      'tertiaryColor:dark': '#2a4d69',
    },
    railroadSpecialStroke: '#c3cab2',
    railroadRuleNameColor: '#333333',
  },
  neutral: {
    railroadTerminalFill: '#fcfcfc',
    railroadTerminalStroke: '#e3e3e3',
    railroadTerminalTextColor: '#030303',
    railroadNonTerminalFill: {
      none: '#eeeeee',
      'mainBkg:light': '#ffd966',
      'mainBkg:dark': '#2a4d69',
    },
    railroadNonTerminalStroke: '#d4d4d4',
    railroadNonTerminalTextColor: {
      none: '#111111',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    railroadLineColor: {
      none: '#666666',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    railroadMarkerFill: {
      none: '#666666',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    railroadSpecialFill: {
      none: '#eeeeee',
      'tertiaryColor:light': '#ffd966',
      'tertiaryColor:dark': '#2a4d69',
    },
    railroadSpecialStroke: '#d4d4d4',
    railroadRuleNameColor: '#333333',
  },
  base: {
    railroadTerminalFill: '#ffffde',
    railroadTerminalStroke: {
      none: '#cfbcd9',
      'primaryColor:light': '#b857d9',
      'primaryColor:dark': '#415924',
      'secondaryColor:light': '#d9b857',
      'secondaryColor:dark': '#244159',
      darkMode: '#f6e4ff',
    },
    railroadTerminalTextColor: {
      none: '#333333',
      'primaryColor:dark': '#f4f4f4',
      'secondaryColor:dark': '#f4f4f4',
      'primaryTextColor:light': '#f4f4f4',
      'primaryTextColor:dark': '#2a4d69',
    },
    railroadNonTerminalFill: {
      none: '#fff4dd',
      'primaryColor:light': '#ffd966',
      'primaryColor:dark': '#2a4d69',
      'mainBkg:light': '#ffd966',
      'mainBkg:dark': '#2a4d69',
    },
    railroadNonTerminalStroke: {
      none: '#d9cfbc',
      'primaryColor:light': '#d9b857',
      'primaryColor:dark': '#244159',
      darkMode: '#fff6e4',
    },
    railroadNonTerminalTextColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    railroadLineColor: {
      none: '#0b0b0b',
      'background:light': '#002699',
      'background:dark': '#d5b296',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    railroadMarkerFill: {
      none: '#0b0b0b',
      'background:light': '#002699',
      'background:dark': '#d5b296',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    railroadSpecialFill: {
      none: '#f6f9ff',
      'primaryColor:light': '#809fff',
      'primaryColor:dark': '#7b5231',
      'tertiaryColor:light': '#ffd966',
      'tertiaryColor:dark': '#2a4d69',
    },
    railroadSpecialStroke: {
      none: '#d2d4d9',
      'primaryColor:light': '#6c87d9',
      'primaryColor:dark': '#69462a',
      'tertiaryColor:light': '#d9b857',
      'tertiaryColor:dark': '#244159',
      darkMode: '#f8faff',
    },
    railroadRuleNameColor: {
      none: '#333333',
      'primaryColor:dark': '#f4f4f4',
      'tertiaryColor:dark': '#f4f4f4',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
  },
};

describe('railroad colours under one override (D654, D658)', () => {
  describeDiagramOverrides(railroad.theme, V13);
});
