/**
 * Quadrant's theme-table colours in the five classic themes under the override matrix of
 * `override-matrix.ts` (D654, D658): every colour variable that resolves has the value of `V13`
 * with no override and under each override. `V13` holds v13's own values, printed by the capture
 * tool (`override-matrix.ts` says how to run it); a value that changes on purpose is pasted again
 * from the tool.
 */

import { quadrant } from '@mermaid-js/diagram-quadrant';
import { describe } from 'vitest';
import { describeDiagramOverrides, type ReferenceTable } from '../override-matrix.ts';

/** v13's quadrant colours: `capture-theme-overrides.ts quadrant`. */
const V13: ReferenceTable = {
  default: {
    quadrant1Fill: '#ececff',
    quadrant2Fill: '#f1f1ff',
    quadrant3Fill: '#f6f6ff',
    quadrant4Fill: '#fbfbff',
    quadrant1TextFill: '#131300',
    quadrant2TextFill: '#0e0e00',
    quadrant3TextFill: '#090900',
    quadrant4TextFill: '#040400',
    quadrantPointFill: '#333333',
    quadrantPointTextFill: '#131300',
    quadrantXAxisTextFill: '#131300',
    quadrantYAxisTextFill: '#131300',
    quadrantInternalBorderStrokeFill: '#c7c7f1',
    quadrantExternalBorderStrokeFill: '#c7c7f1',
    quadrantTitleFill: '#131300',
  },
  dark: {
    quadrant1Fill: {
      none: '#1f2020',
      'primaryColor:light': '#ffd966',
      'primaryColor:dark': '#2a4d69',
    },
    quadrant2Fill: {
      none: '#242525',
      'primaryColor:light': '#ffde6b',
      'primaryColor:dark': '#2f526e',
    },
    quadrant3Fill: {
      none: '#292a2a',
      'primaryColor:light': '#ffe370',
      'primaryColor:dark': '#345773',
    },
    quadrant4Fill: {
      none: '#2e2f2f',
      'primaryColor:light': '#ffe875',
      'primaryColor:dark': '#395c78',
    },
    quadrant1TextFill: {
      none: '#e0dfdf',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    quadrant2TextFill: {
      none: '#dbdada',
      'primaryTextColor:light': '#fad461',
      'primaryTextColor:dark': '#254864',
    },
    quadrant3TextFill: {
      none: '#d6d5d5',
      'primaryTextColor:light': '#f5cf5c',
      'primaryTextColor:dark': '#20435f',
    },
    quadrant4TextFill: {
      none: '#d1d0d0',
      'primaryTextColor:light': '#f0ca57',
      'primaryTextColor:dark': '#1b3e5a',
    },
    quadrantPointFill: '#cccccc',
    quadrantPointTextFill: {
      none: '#e0dfdf',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    quadrantXAxisTextFill: {
      none: '#e0dfdf',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    quadrantYAxisTextFill: {
      none: '#e0dfdf',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    quadrantInternalBorderStrokeFill: '#cccccc',
    quadrantExternalBorderStrokeFill: '#cccccc',
    quadrantTitleFill: {
      none: '#e0dfdf',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
  },
  forest: {
    quadrant1Fill: {
      none: '#cde498',
      'primaryColor:light': '#ffd966',
      'primaryColor:dark': '#2a4d69',
    },
    quadrant2Fill: {
      none: '#d2e99d',
      'primaryColor:light': '#ffde6b',
      'primaryColor:dark': '#2f526e',
    },
    quadrant3Fill: {
      none: '#d7eea2',
      'primaryColor:light': '#ffe370',
      'primaryColor:dark': '#345773',
    },
    quadrant4Fill: {
      none: '#dcf3a7',
      'primaryColor:light': '#ffe875',
      'primaryColor:dark': '#395c78',
    },
    quadrant1TextFill: {
      none: '#321b67',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    quadrant2TextFill: {
      none: '#2d1662',
      'primaryTextColor:light': '#fad461',
      'primaryTextColor:dark': '#254864',
    },
    quadrant3TextFill: {
      none: '#28115d',
      'primaryTextColor:light': '#f5cf5c',
      'primaryTextColor:dark': '#20435f',
    },
    quadrant4TextFill: {
      none: '#230c58',
      'primaryTextColor:light': '#f0ca57',
      'primaryTextColor:dark': '#1b3e5a',
    },
    quadrantPointFill: '#000000',
    quadrantPointTextFill: {
      none: '#321b67',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    quadrantXAxisTextFill: {
      none: '#321b67',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    quadrantYAxisTextFill: {
      none: '#321b67',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    quadrantInternalBorderStrokeFill: '#abb594',
    quadrantExternalBorderStrokeFill: '#abb594',
    quadrantTitleFill: {
      none: '#321b67',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
  },
  neutral: {
    quadrant1Fill: {
      none: '#eeeeee',
      'primaryColor:light': '#ffd966',
      'primaryColor:dark': '#2a4d69',
    },
    quadrant2Fill: {
      none: '#f3f3f3',
      'primaryColor:light': '#ffde6b',
      'primaryColor:dark': '#2f526e',
    },
    quadrant3Fill: {
      none: '#f8f8f8',
      'primaryColor:light': '#ffe370',
      'primaryColor:dark': '#345773',
    },
    quadrant4Fill: {
      none: '#fdfdfd',
      'primaryColor:light': '#ffe875',
      'primaryColor:dark': '#395c78',
    },
    quadrant1TextFill: {
      none: '#111111',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    quadrant2TextFill: {
      none: '#0c0c0c',
      'primaryTextColor:light': '#fad461',
      'primaryTextColor:dark': '#254864',
    },
    quadrant3TextFill: {
      none: '#070707',
      'primaryTextColor:light': '#f5cf5c',
      'primaryTextColor:dark': '#20435f',
    },
    quadrant4TextFill: {
      none: '#020202',
      'primaryTextColor:light': '#f0ca57',
      'primaryTextColor:dark': '#1b3e5a',
    },
    quadrantPointFill: '#000000',
    quadrantPointTextFill: {
      none: '#111111',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    quadrantXAxisTextFill: {
      none: '#111111',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    quadrantYAxisTextFill: {
      none: '#111111',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    quadrantInternalBorderStrokeFill: '#d4d4d4',
    quadrantExternalBorderStrokeFill: '#d4d4d4',
    quadrantTitleFill: {
      none: '#111111',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
  },
  base: {
    quadrant1Fill: {
      none: '#fff4dd',
      'primaryColor:light': '#ffd966',
      'primaryColor:dark': '#2a4d69',
    },
    quadrant2Fill: {
      none: '#fff9e2',
      'primaryColor:light': '#ffde6b',
      'primaryColor:dark': '#2f526e',
    },
    quadrant3Fill: {
      none: '#fffee7',
      'primaryColor:light': '#ffe370',
      'primaryColor:dark': '#345773',
    },
    quadrant4Fill: {
      none: '#ffffec',
      'primaryColor:light': '#ffe875',
      'primaryColor:dark': '#395c78',
    },
    quadrant1TextFill: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    quadrant2TextFill: {
      none: '#2e2e2e',
      'primaryTextColor:light': '#fad461',
      'primaryTextColor:dark': '#254864',
    },
    quadrant3TextFill: {
      none: '#292929',
      'primaryTextColor:light': '#f5cf5c',
      'primaryTextColor:dark': '#20435f',
    },
    quadrant4TextFill: {
      none: '#242424',
      'primaryTextColor:light': '#f0ca57',
      'primaryTextColor:dark': '#1b3e5a',
    },
    quadrantPointFill: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    quadrantPointTextFill: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    quadrantXAxisTextFill: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    quadrantYAxisTextFill: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    quadrantInternalBorderStrokeFill: {
      none: '#d9cfbc',
      'primaryColor:light': '#d9b857',
      'primaryColor:dark': '#244159',
      darkMode: '#fff6e4',
    },
    quadrantExternalBorderStrokeFill: {
      none: '#d9cfbc',
      'primaryColor:light': '#d9b857',
      'primaryColor:dark': '#244159',
      darkMode: '#fff6e4',
    },
    quadrantTitleFill: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
  },
};

describe('quadrant colours under one override (D654, D658)', () => {
  describeDiagramOverrides(quadrant.theme, V13);
});
