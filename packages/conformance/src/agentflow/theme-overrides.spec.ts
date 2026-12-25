/**
 * Agentflow's theme-table colours in the five classic themes under the override matrix of
 * `override-matrix.ts` (D654, D658): every colour variable that resolves has the value of `V13`
 * with no override and under each override. `V13` holds v13's own values, printed by the capture
 * tool (`override-matrix.ts` says how to run it); a value that changes on purpose is pasted again
 * from the tool.
 */

import { agentflow } from '@mermaid-js/diagram-agentflow';
import { describe } from 'vitest';
import { describeTagVariables } from '../edge-label-tag-paint.ts';
import { describeDiagramOverrides, type ReferenceTable } from '../override-matrix.ts';

/** v13's agentflow colours: `capture-theme-overrides.ts agentflow`. */
const V13: ReferenceTable = {
  default: {
    flowContainerStroke: '#eeeebc',
    flowContainerBkg: '#3333330d',
    agentflowEdgeLabelBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    agentflowEdgeLabelColor: { none: '#333333', 'background:dark': '#ffffff' },
  },
  dark: {
    flowContainerStroke: '#2f2f2f',
    flowContainerBkg: '#f9fffe0d',
    agentflowEdgeLabelBackground: {
      none: '#333333',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    agentflowEdgeLabelColor: { none: '#cccccc', 'background:light': '#000000' },
  },
  forest: {
    flowContainerStroke: '#b4e599',
    flowContainerBkg: '#3333330d',
    agentflowEdgeLabelBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    agentflowEdgeLabelColor: { none: '#000000', 'background:dark': '#ffffff' },
  },
  neutral: {
    flowContainerStroke: '#e3e3e3',
    flowContainerBkg: '#3333330d',
    agentflowEdgeLabelBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    agentflowEdgeLabelColor: { none: '#000000', 'background:dark': '#ffffff' },
  },
  base: {
    flowContainerStroke: {
      none: '#cfbcd9',
      'primaryColor:light': '#b857d9',
      'primaryColor:dark': '#415924',
      'secondaryColor:light': '#d9b857',
      'secondaryColor:dark': '#244159',
      darkMode: '#f6e4ff',
    },
    flowContainerBkg: {
      none: '#3333330d',
      'primaryColor:dark': '#f4f4f40d',
      'tertiaryColor:dark': '#f4f4f40d',
      'primaryTextColor:light': '#ffd9660d',
      'primaryTextColor:dark': '#2a4d690d',
    },
    agentflowEdgeLabelBackground: {
      none: '#f4f4f4',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    agentflowEdgeLabelColor: {
      none: '#333333',
      'background:dark': '#ffffff',
      'primaryTextColor:light': '#000000',
      'primaryTextColor:dark': '#2a4d69',
    },
  },
};

describe('agentflow colours under one override (D654, D658)', () => {
  describeDiagramOverrides(agentflow.theme, V13);
});

describe('the agentflow edge-label tag (#1348, D713, D715)', () => {
  describeTagVariables('agentflow', 'agentflow', ['tags', 'tags-in-container']);
});
