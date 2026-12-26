/**
 * TreeView's theme-table colours in the five classic themes under the override matrix of
 * `override-matrix.ts` (D654, D658): every colour variable that resolves has the value of `V13`
 * with no override and under each override. `V13` holds v13's own values, printed by the capture
 * tool (`override-matrix.ts` says how to run it); a value that changes on purpose is pasted again
 * from the tool.
 */

import { treeView } from '@mermaid-js/diagram-treeview';
import { describe } from 'vitest';
import { describeDiagramOverrides, type ReferenceTable } from '../override-matrix.ts';

/** v13's treeView colours: `capture-theme-overrides.ts treeView`. */
const V13: ReferenceTable = {
  default: {
    treeViewLabelColor: '#000000',
    treeViewDirLabelColor: '#000000',
    treeViewLineColor: '#000000',
    treeViewIconColor: '#546e7a',
    treeViewDescriptionColor: '#6a9955',
    treeViewHighlightBg: '#ffc10726',
    treeViewHighlightStroke: '#ffc107',
  },
  dark: {
    treeViewLabelColor: '#cccccc',
    treeViewDirLabelColor: '#cccccc',
    treeViewLineColor: {
      none: '#d3d3d3',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    treeViewIconColor: '#90a4ae',
    treeViewDescriptionColor: '#6a9955',
    treeViewHighlightBg: '#ffc10726',
    treeViewHighlightStroke: '#ffc107',
  },
  forest: {
    treeViewLabelColor: '#000000',
    treeViewDirLabelColor: '#000000',
    treeViewLineColor: '#000000',
    treeViewIconColor: '#546e7a',
    treeViewDescriptionColor: '#6a9955',
    treeViewHighlightBg: '#ffc10726',
    treeViewHighlightStroke: '#ffc107',
  },
  neutral: {
    treeViewLabelColor: '#000000',
    treeViewDirLabelColor: '#000000',
    treeViewLineColor: '#000000',
    treeViewIconColor: '#546e7a',
    treeViewDescriptionColor: '#6a9955',
    treeViewHighlightBg: '#ffc10726',
    treeViewHighlightStroke: '#ffc107',
  },
  base: {
    treeViewLabelColor: '#000000',
    treeViewDirLabelColor: '#000000',
    treeViewLineColor: '#000000',
    treeViewIconColor: '#546e7a',
    treeViewDescriptionColor: '#6a9955',
    treeViewHighlightBg: '#ffc10726',
    treeViewHighlightStroke: '#ffc107',
  },
};

describe('treeView colours under one override (D654, D658)', () => {
  describeDiagramOverrides(treeView.theme, V13);
});
