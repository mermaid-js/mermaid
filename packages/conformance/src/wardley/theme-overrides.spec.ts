/**
 * Wardley's theme-table colours in the five classic themes under the override matrix of
 * `override-matrix.ts` (D654, D658): every colour variable that resolves has the value of `V13`
 * with no override and under each override. `V13` holds v13's own values, printed by the capture
 * tool (`override-matrix.ts` says how to run it); a value that changes on purpose is pasted again
 * from the tool.
 */

import { wardley } from '@mermaid-js/diagram-wardley';
import { describe } from 'vitest';
import { describeDiagramOverrides, type ReferenceTable } from '../override-matrix.ts';

/** v13's wardley colours: `capture-theme-overrides.ts wardley`. */
const V13: ReferenceTable = {
  default: {
    wardleyBackgroundColor: '#ffffff',
    wardleyAxisColor: '#333333',
    wardleyAxisTextColor: '#131300',
    wardleyGridColor: '#d3d3d3',
    wardleyComponentFill: '#ffffff',
    wardleyComponentStroke: '#333333',
    wardleyComponentLabelColor: '#131300',
    wardleyLinkStroke: '#333333',
    wardleyEvolutionStroke: '#dc3545',
    wardleyAnnotationStroke: '#333333',
    wardleyAnnotationTextColor: '#131300',
    wardleyAnnotationFill: '#ffffff',
    wardleyEvolutionColor: '#dc3545',
  },
  dark: {
    wardleyBackgroundColor: {
      none: '#333333',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    wardleyAxisColor: '#d3d3d3',
    wardleyAxisTextColor: {
      none: '#e0dfdf',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    wardleyGridColor: '#d3d3d3',
    wardleyComponentFill: {
      none: '#1f2020',
      'mainBkg:light': '#ffd966',
      'mainBkg:dark': '#2a4d69',
    },
    wardleyComponentStroke: '#d3d3d3',
    wardleyComponentLabelColor: {
      none: '#e0dfdf',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    wardleyLinkStroke: '#d3d3d3',
    wardleyEvolutionStroke: '#ff6b6b',
    wardleyAnnotationStroke: '#d3d3d3',
    wardleyAnnotationTextColor: {
      none: '#e0dfdf',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    wardleyAnnotationFill: {
      none: '#1f2020',
      'mainBkg:light': '#ffd966',
      'mainBkg:dark': '#2a4d69',
    },
    wardleyEvolutionColor: '#ff6b6b',
  },
  forest: {
    wardleyBackgroundColor: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    wardleyAxisColor: {
      none: '#000000',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    wardleyAxisTextColor: {
      none: '#321b67',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    wardleyGridColor: '#d3d3d3',
    wardleyComponentFill: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    wardleyComponentStroke: {
      none: '#000000',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    wardleyComponentLabelColor: {
      none: '#321b67',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    wardleyLinkStroke: {
      none: '#000000',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    wardleyEvolutionStroke: '#dc3545',
    wardleyAnnotationStroke: {
      none: '#000000',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    wardleyAnnotationTextColor: {
      none: '#321b67',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    wardleyAnnotationFill: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    wardleyEvolutionColor: '#dc3545',
  },
  neutral: {
    wardleyBackgroundColor: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    wardleyAxisColor: {
      none: '#666666',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    wardleyAxisTextColor: {
      none: '#111111',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    wardleyGridColor: '#d3d3d3',
    wardleyComponentFill: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    wardleyComponentStroke: {
      none: '#666666',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    wardleyComponentLabelColor: {
      none: '#111111',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    wardleyLinkStroke: {
      none: '#666666',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    wardleyEvolutionStroke: '#dc3545',
    wardleyAnnotationStroke: {
      none: '#666666',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    wardleyAnnotationTextColor: {
      none: '#111111',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    wardleyAnnotationFill: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    wardleyEvolutionColor: '#dc3545',
  },
  base: {
    wardleyBackgroundColor: {
      none: '#f4f4f4',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    wardleyAxisColor: {
      none: '#0b0b0b',
      'background:light': '#002699',
      'background:dark': '#d5b296',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    wardleyAxisTextColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    wardleyGridColor: '#d3d3d3',
    wardleyComponentFill: {
      none: '#f4f4f4',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    wardleyComponentStroke: {
      none: '#0b0b0b',
      'background:light': '#002699',
      'background:dark': '#d5b296',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    wardleyComponentLabelColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    wardleyLinkStroke: {
      none: '#0b0b0b',
      'background:light': '#002699',
      'background:dark': '#d5b296',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    wardleyEvolutionStroke: '#dc3545',
    wardleyAnnotationStroke: {
      none: '#0b0b0b',
      'background:light': '#002699',
      'background:dark': '#d5b296',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    wardleyAnnotationTextColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    wardleyAnnotationFill: {
      none: '#f4f4f4',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    wardleyEvolutionColor: '#dc3545',
  },
};

describe('wardley colours under one override (D654, D658)', () => {
  describeDiagramOverrides(wardley.theme, V13);
});
