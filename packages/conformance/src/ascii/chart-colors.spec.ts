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
  ['../gitgraph/fixtures/backward-parent.mmd', 'git0', ['c:B', 'c:C', 'c:A@2']],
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

it.each([
  ['../pie/fixtures/tea.mmd', 'pie1', 'currentColor', ['slice:Tea']],
  [
    '../quadrant/fixtures/coincident.mmd',
    'quadrantPointFill',
    'oklch(0.7 0.2 150)',
    ['pt:A', 'pt:B', 'pt:Near', 'pt:Below', 'pt:Above'],
  ],
  ['../treemap/fixtures/twins.mmd', 'treemapSectionFill0', 'currentColor', ['node:Partner']],
  [
    '../xychart/fixtures/negative-domain.mmd',
    'xyChartPlotColorPalette',
    ['currentColor'],
    ['plot:1'],
  ],
] as const)(
  'reports an authored terminal-incompatible %s / %s only on its owners',
  async (path, name, color, astIds) => {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8');
    const api = createMermaid();
    const opts = { format: 'ascii', config: { themeVariables: { [name]: color } } } as const;
    const plain = await api.render('plain', source, opts);
    const rich = api.renderSync(source, { ...opts, styled: true });
    for (const result of [plain, rich]) {
      expect(
        result.warnings.filter((w) => w.code === 'ASCII_DROPPED' && w.feature === 'style')
      ).toEqual([expect.objectContaining({ astIds })]);
    }
    expect(
      rich.styledRows
        .flat()
        .every(
          (r) =>
            !Object.values(r.style ?? {}).some(
              (v) => typeof v === 'string' && /currentcolor|oklch/i.test(v)
            )
        )
    ).toBe(true);
  }
);

it.each([
  [
    '../treemap/fixtures/twins.mmd',
    'classic',
    'cScale0',
    'currentColor',
    ['node:Partner', 'node:Partner/東京', 'node:Partner/東京@2'],
  ],
  [
    '../quadrant/fixtures/coincident.mmd',
    'dark',
    'primaryColor',
    'oklch(0.7 0.2 150)',
    ['q:1', 'q:2', 'q:3', 'q:4'],
  ],
  [
    '../pie/fixtures/tea.mmd',
    'default',
    'background',
    'var(--mermaid-primaryColor)',
    ['slice:Tea', 'slice:Coffee'],
  ],
] as const)(
  'reports a CSS-only input to a derived colour in %s',
  async (path, theme, name, value, astIds) => {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8');
    const { styledRows, warnings } = await createMermaid().render('css', source, {
      format: 'ascii',
      styled: true,
      config: { theme, themeVariables: { [name]: value } },
    });
    expect(warnings).toContainEqual(
      expect.objectContaining({ code: 'ASCII_DROPPED', feature: 'style', astIds })
    );
    expect(styledRows.flat().every((run) => !run.style?.background && !run.style?.foreground)).toBe(
      true
    );
  }
);

it.each(['currentColor', 'oklch(0.7 0.2 150)'])(
  'attributes GitGraph CSS-only lane ink %s to its commits',
  async (git0) => {
    const source = readFileSync(
      new URL('../gitgraph/fixtures/backward-parent.mmd', import.meta.url),
      'utf8'
    );
    const api = createMermaid();
    const options = {
      format: 'ascii',
      config: { theme: 'classic', themeVariables: { git0 } },
    } as const;
    const plain = await api.render('plain', source, options);
    const styled = api.renderSync(source, { ...options, styled: true });
    for (const result of [plain, styled]) {
      expect(result.warnings.filter((w) => w.feature === 'style')).toEqual([
        expect.objectContaining({ astIds: ['c:B', 'c:C', 'c:A@2'] }),
      ]);
    }
    expect(
      styled.styledRows.flat().every((r) => !r.style?.foreground && !r.style?.background)
    ).toBe(true);
  }
);
