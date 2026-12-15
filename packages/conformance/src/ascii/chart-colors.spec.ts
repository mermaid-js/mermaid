import { readFileSync } from 'node:fs';
import { createMermaid } from 'mermaid';
import { expect, it } from 'vitest';

it.each([
  [
    '../wardley/fixtures/crossing.mmd',
    'wardleyLinkStroke',
    ['link:Left->Right', 'link:Top->Bottom'],
  ],
  ['../cynefin/fixtures/center.mmd', 'cynefinComplexBg', ['d:complex']],
  ['../quadrant/fixtures/coincident.mmd', 'quadrant1Fill', ['q:1']],
  ['../treemap/fixtures/twins.mmd', 'treemapSectionFill0', ['node:Partner']],
  [
    '../../../../e2e/diagrams/venn/pr-check/1-should-render-a-simple-two-set-venn-diagram.mmd',
    'vennSetTextColor',
    ['set:A', 'set:B', 'union:A+B'],
  ],
  ['../radar/fixtures/peak.mmd', 'textColor', ['curve:a', 'curve:b', 'axis:speed', 'axis:reach']],
  [
    '../../../../e2e/diagrams/eventmodeling/pr-check/state-change-pattern.mmd',
    'emEventFill',
    ['frame:03', 'frame:05'],
  ],
  ['../gitGraph/fixtures/backward-parent.mmd', 'git0', ['c:B', 'c:C', 'c:A@2']],
] as const)(
  'groups the omitted author theme color %s / %s once in plain text',
  async (path, name, astIds) => {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8');
    const api = createMermaid();
    const color = '#b813ad';
    const options = {
      format: 'ascii',
      config: { theme: 'classic', themeVariables: { [name]: color } },
    } as const;
    const plain = await api.render('plain', source, options);
    const rich = api.renderSync(source, { ...options, styled: true });
    expect(rich.styledRows.flat().some((r) => Object.values(r.style ?? {}).includes(color))).toBe(
      true
    );
    for (const [result, expected] of [
      [plain, [expect.objectContaining({ astIds })]],
      [rich, []],
    ] as const) {
      expect(
        result.warnings.filter(
          (w) => w.code === 'ASCII_DROPPED' && 'feature' in w && w.feature === 'style'
        )
      ).toEqual(expected);
    }
  }
);
