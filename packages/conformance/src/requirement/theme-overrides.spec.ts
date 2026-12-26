/**
 * Requirement's theme-table colours in the five classic themes under the override matrix of
 * `override-matrix.ts` (D654, D658): every colour variable that resolves has the value of `V13`
 * with no override and under each override. `V13` holds v13's own values, printed by the capture
 * tool (`override-matrix.ts` says how to run it); a value that changes on purpose is pasted again
 * from the tool.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { contrastRatio, parseColor, type Rgba } from '@mermaid-js/core/theme';
import { requirement } from '@mermaid-js/diagram-requirement';
import { createMermaid, type InitializeConfig } from 'mermaid';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../corpus.ts';
import { hex } from '../hex.ts';
import { describeDiagramOverrides, type ReferenceTable } from '../override-matrix.ts';
import { parseSvg } from '../svg-tree.ts';

/** v13's requirement colours: `capture-theme-overrides.ts requirement`. */
const V13: ReferenceTable = {
  default: {
    requirementBackground: {
      none: '#ececff',
      'mainBkg:light': '#ffd966',
      'mainBkg:dark': '#2a4d69',
    },
    requirementBorderColor: '#9370db',
    requirementTextColor: '#333333',
    relationLabelBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    relationColor: '#333333',
    relationLabelColor: { none: '#333333', 'background:dark': '#ffffff' },
    requirementEdgeLabelBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    requirementEdgeLabelColor: { none: '#333333', 'background:dark': '#ffffff' },
  },
  dark: {
    requirementBackground: {
      none: '#1f2020',
      'mainBkg:light': '#ffd966',
      'mainBkg:dark': '#2a4d69',
    },
    requirementBorderColor: '#cccccc',
    requirementTextColor: '#cccccc',
    relationLabelBackground: {
      none: '#333333',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    relationColor: '#d3d3d3',
    relationLabelColor: { none: '#cccccc', 'background:light': '#000000' },
    requirementEdgeLabelBackground: {
      none: '#333333',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    requirementEdgeLabelColor: { none: '#cccccc', 'background:light': '#000000' },
  },
  forest: {
    requirementBackground: {
      none: '#cde498',
      'mainBkg:light': '#ffd966',
      'mainBkg:dark': '#2a4d69',
    },
    requirementBorderColor: '#13540c',
    requirementTextColor: '#000000',
    relationLabelBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    relationColor: { none: '#000000', 'lineColor:light': '#ffd966', 'lineColor:dark': '#2a4d69' },
    relationLabelColor: { none: '#000000', 'background:dark': '#ffffff' },
    requirementEdgeLabelBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    requirementEdgeLabelColor: { none: '#000000', 'background:dark': '#ffffff' },
  },
  neutral: {
    requirementBackground: {
      none: '#eeeeee',
      'mainBkg:light': '#ffd966',
      'mainBkg:dark': '#2a4d69',
    },
    requirementBorderColor: '#999999',
    requirementTextColor: '#000000',
    relationLabelBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    relationColor: { none: '#666666', 'lineColor:light': '#ffd966', 'lineColor:dark': '#2a4d69' },
    relationLabelColor: { none: '#000000', 'background:dark': '#ffffff' },
    requirementEdgeLabelBackground: {
      none: '#ffffff',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    requirementEdgeLabelColor: { none: '#000000', 'background:dark': '#ffffff' },
  },
  base: {
    requirementBackground: {
      none: '#fff4dd',
      'primaryColor:light': '#ffd966',
      'primaryColor:dark': '#2a4d69',
      'mainBkg:light': '#ffd966',
      'mainBkg:dark': '#2a4d69',
    },
    requirementBorderColor: {
      none: '#d9cfbc',
      'primaryColor:light': '#d9b857',
      'primaryColor:dark': '#244159',
      darkMode: '#fff6e4',
    },
    requirementTextColor: {
      none: '#333333',
      'primaryTextColor:light': '#ffd966',
      'primaryTextColor:dark': '#2a4d69',
    },
    relationLabelBackground: {
      none: '#f4f4f4',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    relationColor: {
      none: '#0b0b0b',
      'background:light': '#002699',
      'background:dark': '#d5b296',
      'lineColor:light': '#ffd966',
      'lineColor:dark': '#2a4d69',
    },
    relationLabelColor: {
      none: '#333333',
      'background:dark': '#ffffff',
      'primaryTextColor:light': '#000000',
      'primaryTextColor:dark': '#2a4d69',
    },
    requirementEdgeLabelBackground: {
      none: '#f4f4f4',
      'background:light': '#ffd966',
      'background:dark': '#2a4d69',
    },
    requirementEdgeLabelColor: {
      none: '#333333',
      'background:dark': '#ffffff',
      'primaryTextColor:light': '#000000',
      'primaryTextColor:dark': '#2a4d69',
    },
  },
};

describe('requirement colours under one override (D654, D658)', () => {
  describeDiagramOverrides(requirement.theme, V13);
});

describe('#1322: the relation label ink reads on the tag (D713)', () => {
  // The issue's repro: the dark theme's light ink on an author's light background.
  const source = readFileSync(
    join(REPO_ROOT, 'e2e/diagrams/requirement/nightly-check/dark-theme-base-colour-overrides.mmd'),
    'utf8'
  );

  it('draws every relation label at 4.5:1 or more on its tag', async () => {
    const m = createMermaid();
    m.initialize({ deterministic: true, output: { cssVariables: false } } as InitializeConfig);
    const tree = parseSvg((await m.render('rq1322', source)).svg);
    const tags = tree.find({ class: 'edgeLabel' });
    expect(tags).toHaveLength(4);
    for (const tag of tags) {
      const [rect, text] = tree.children(tag);
      const fill = hex(tree.getAttr(rect!, 'fill'), String);
      const ink = hex(tree.getAttr(text!, 'fill'), String);
      expect(fill).toBe('#fff2cc');
      expect(
        contrastRatio(parseColor(ink) as Rgba, parseColor(fill) as Rgba)
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('#1323: authored requirementBackground and requirementBorderColor beat redux-color palette (D815)', () => {
  const repro = `---
config:
  themeVariables:
    requirementBackground: '#ffffcc'
    requirementBorderColor: '#cc0000'
---
requirementDiagram
    requirement a {
        id: 1
    }
`;

  it('applies authored fill and border under the default redux-color theme while keeping style/classDef highest priority', async () => {
    const m = createMermaid();
    m.initialize({ deterministic: true, output: { cssVariables: false } } as InitializeConfig);

    // #1323 repro: default requirement theme is redux-color
    const tree = parseSvg((await m.render('rq1323', repro)).svg);
    const rect = tree.find({ class: 'outer-path' })[0]!;
    expect(hex(tree.getAttr(rect, 'fill'), String)).toBe('#ffffcc');
    expect(hex(tree.getAttr(rect, 'stroke'), String)).toBe('#cc0000');
    const dividerGroup = tree.find({ class: 'divider' })[0]!;
    const dividerPath = tree.children(dividerGroup)[0]!;
    expect(hex(tree.getAttr(dividerPath, 'stroke'), String)).toBe('#cc0000');

    // style and classDef beat authored themeVariables and the palette
    const precedence = `${repro}    requirement b {\n        id: 2\n    }\n    element c {\n    }\n    classDef hi fill:#112233,stroke:#445566\n    class b hi\n    style c fill:#778899,stroke:#aabbcc\n`;
    const precTree = parseSvg((await m.render('rq1323-prec', precedence)).svg);
    const rects = precTree.find({ class: 'outer-path' });
    expect(rects).toHaveLength(3);
    expect([
      hex(precTree.getAttr(rects[0]!, 'fill'), String),
      hex(precTree.getAttr(rects[0]!, 'stroke'), String),
    ]).toEqual(['#ffffcc', '#cc0000']);
    expect([
      hex(precTree.getAttr(rects[1]!, 'fill'), String),
      hex(precTree.getAttr(rects[1]!, 'stroke'), String),
    ]).toEqual(['#112233', '#445566']);
    expect([
      hex(precTree.getAttr(rects[2]!, 'fill'), String),
      hex(precTree.getAttr(rects[2]!, 'stroke'), String),
    ]).toEqual(['#778899', '#aabbcc']);

    // Without overrides, default redux-color keeps the per-kind palette slot
    const plain = `requirementDiagram\n    requirement a {\n        id: 1\n    }\n`;
    const plainTree = parseSvg((await m.render('rq1323-plain', plain)).svg);
    const plainRect = plainTree.find({ class: 'outer-path' })[0]!;
    expect([
      hex(plainTree.getAttr(plainRect, 'fill'), String),
      hex(plainTree.getAttr(plainRect, 'stroke'), String),
    ]).toEqual(['#fdf4ff', '#e879f9']);
  });
});
