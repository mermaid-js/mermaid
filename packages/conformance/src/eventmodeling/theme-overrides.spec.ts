/**
 * Eventmodeling's theme-table colours in the five classic themes under the override matrix of
 * `override-matrix.ts` (D654, D658): every colour variable that resolves has the value of `V13`
 * with no override and under each override. `V13` holds v13's own values, printed by the capture
 * tool (`override-matrix.ts` says how to run it); a value that changes on purpose is pasted again
 * from the tool.
 */

import { eventmodeling } from '@mermaid-js/diagram-eventmodeling';
import { describe } from 'vitest';
import { describeDiagramOverrides, type ReferenceTable } from '../override-matrix.ts';

/** v13's eventmodeling colours: `capture-theme-overrides.ts eventmodeling`. */
const V13: ReferenceTable = {
  default: {
    emUiFill: '#ffffff',
    emUiStroke: '#dbdada',
    emProcessorFill: '#edb3f6',
    emProcessorStroke: '#b88cbf',
    emReadModelFill: '#d3f1a2',
    emReadModelStroke: '#a3b732',
    emCommandFill: '#bcd6fe',
    emCommandStroke: '#679ac3',
    emEventFill: '#ffb778',
    emEventStroke: '#c19a0f',
    emSwimlaneBackgroundOdd: '#fafafa',
    emSwimlaneBackgroundStroke: '#f0f0f0',
    emRelationStroke: '#333333',
    emArrowhead: '#333333',
    emTextColor: '#333333',
    emSwimlaneLabelColor: '#333333',
  },
  dark: {
    emUiFill: '#2d2d2d',
    emUiStroke: '#555555',
    emProcessorFill: '#78517b',
    emProcessorStroke: '#8a6d8c',
    emReadModelFill: '#547c3e',
    emReadModelStroke: '#6d8c5c',
    emCommandFill: '#3e547c',
    emCommandStroke: '#5c6d8c',
    emEventFill: '#7c5f3e',
    emEventStroke: '#8c755c',
    emSwimlaneBackgroundOdd: {
      none: '#404040',
      'background:light': '#ffdf80',
      'background:dark': '#315a7b',
    },
    emSwimlaneBackgroundStroke: {
      none: '#525252',
      'background:light': '#ffe8a3',
      'background:dark': '#3b6d95',
    },
    emRelationStroke: '#d3d3d3',
    emArrowhead: '#d3d3d3',
    emTextColor: '#cccccc',
    emSwimlaneLabelColor: '#cccccc',
  },
  forest: {
    emUiFill: '#ffffff',
    emUiStroke: '#dbdada',
    emProcessorFill: '#edb3f6',
    emProcessorStroke: '#b88cbf',
    emReadModelFill: '#d3f1a2',
    emReadModelStroke: '#a3b732',
    emCommandFill: '#bcd6fe',
    emCommandStroke: '#679ac3',
    emEventFill: '#ffb778',
    emEventStroke: '#c19a0f',
    emSwimlaneBackgroundOdd: '#fafafa',
    emSwimlaneBackgroundStroke: '#f0f0f0',
    emRelationStroke: {
      none: '#000000',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    emArrowhead: { none: '#000000', 'lineColor:light': '#ffd966', 'lineColor:dark': '#2a4d69' },
    emTextColor: '#000000',
    emSwimlaneLabelColor: '#000000',
  },
  neutral: {
    emUiFill: '#ffffff',
    emUiStroke: '#dbdada',
    emProcessorFill: '#edb3f6',
    emProcessorStroke: '#b88cbf',
    emReadModelFill: '#d3f1a2',
    emReadModelStroke: '#a3b732',
    emCommandFill: '#bcd6fe',
    emCommandStroke: '#679ac3',
    emEventFill: '#ffb778',
    emEventStroke: '#c19a0f',
    emSwimlaneBackgroundOdd: '#fafafa',
    emSwimlaneBackgroundStroke: '#f0f0f0',
    emRelationStroke: {
      none: '#666666',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    emArrowhead: { none: '#666666', 'lineColor:light': '#ffd966', 'lineColor:dark': '#2a4d69' },
    emTextColor: '#000000',
    emSwimlaneLabelColor: '#000000',
  },
  base: {
    emUiFill: '#ffffff',
    emUiStroke: '#dbdada',
    emProcessorFill: '#edb3f6',
    emProcessorStroke: '#b88cbf',
    emReadModelFill: '#d3f1a2',
    emReadModelStroke: '#a3b732',
    emCommandFill: '#bcd6fe',
    emCommandStroke: '#679ac3',
    emEventFill: '#ffb778',
    emEventStroke: '#c19a0f',
    emSwimlaneBackgroundOdd: '#fafafa',
    emSwimlaneBackgroundStroke: '#f0f0f0',
    emRelationStroke: {
      none: '#0b0b0b',
      'background:light': '#002699',
      'background:dark': '#d5b296',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    emArrowhead: {
      none: '#0b0b0b',
      'background:light': '#002699',
      'background:dark': '#d5b296',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    emTextColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    emSwimlaneLabelColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
  },
};

describe('eventmodeling colours under one override (D654, D658)', () => {
  describeDiagramOverrides(eventmodeling.theme, V13);
});
