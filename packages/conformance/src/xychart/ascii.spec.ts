import type { MeasuredLabel } from '@mermaid-js/core/text';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import type { XyChartLayout, XyChartModel } from '@mermaid-js/diagram-xychart/testing';
import { labelLines, sourceLabel } from '../ascii/chart-checks.ts';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';

const fixture = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const source = fixture('./fixtures/gaps.mmd');

it('places the negative bar below zero and keys the shared endpoint at February', async () => {
  const { text } = await createMermaid().render('xy', source, { format: 'ascii' });
  expect(text).toContain('stock (Feb, 2)');
  expect(text).toContain('price (Feb, 2)');
  expect(text).toMatch(/-2 +│.*█/u);
  const rows = text.split('\n');
  const categories = rows.find((row) => row.includes('Mar') && row.includes('Apr'))!;
  const zero = rows.find((row) => /^0 +│/u.test(row))!;
  expect(zero[categories.indexOf('Mar')]).toBe('█');
  expect(zero.padEnd(categories.length)[categories.indexOf('Apr')]).toBe(' ');
});
textFixtureProperties('xychart', (_source, result, charset, laid, prepared) => {
  const layout = laid.layout as XyChartLayout,
    model = prepared.parse.model as XyChartModel;
  const view = (t: { text: string; label?: MeasuredLabel }) =>
    t.label ? labelLines(t.label).join(' ') : t.text;
  for (const axis of [layout.xAxis, layout.yAxis]) {
    if (axis.title) expect(result.text).toContain(view(axis.title));
    for (const tick of axis.ticks) if (tick.label) expect(result.text).toContain(view(tick.label));
  }
  const rows = result.text.split('\n');
  const bottom = rows.findIndex((s) =>
    charset === 'ascii' ? /^[ ]*\+-+/.test(s) : /^[ ]*└─+/.test(s)
  );
  expect(bottom).toBeGreaterThan(0);
  for (const p of model.plots) {
    const drawn = layout.legend?.rows.find((r) => r.index === p.index);
    const read = (raw: string) => {
      const markdown = model.markdownStrings?.includes(raw);
      return sourceLabel(markdown ? raw.slice(1, -1) : raw, markdown, prepared).join(' ');
    };
    const name = drawn ? view(drawn.label) : read(p.name);
    const key = rows
      .slice(bottom + 1)
      .find((r) => r[1] === ' ' && r.slice(2).startsWith(name || p.kind));
    expect(key).toBeDefined();
    if (p.data.some((v) => v.y !== undefined))
      expect(
        rows
          .slice(0, bottom)
          .some((r) => r.includes(key![0]!) || r.includes(charset === 'ascii' ? 'X' : '×'))
      ).toBe(true);
    for (const [i, text] of (p.pointLabels ?? []).entries())
      if (text && p.data[i]?.y !== undefined) expect(result.text).toContain(read(text));
  }
});

it.each(['ascii', 'unicode'] as const)('pins the distances example in %s', async (charset) => {
  const input = fixture(
    '../../../../e2e/diagrams/xychart/nightly-check/correct-distances-between-data-points.mmd'
  );
  const options = { format: 'ascii', ascii: { charset } } as const;
  const api = createMermaid();
  await api.prepare(input, options);
  expect(api.renderSync(input, options).text).toBe(
    fixture(`./fixtures/distances.${charset}.txt`).trimEnd()
  );
});

it('preserves the zero, absent value and shared endpoint in horizontal orientation', async () => {
  const api = createMermaid();
  const result = await api.render('h', source.replace('xychart', 'xychart horizontal'), {
    format: 'ascii',
    styled: true,
  });
  const rows = result.text.split('\n');
  expect(rows.find((r) => r.startsWith('Jan '))).toMatch(/│█{2,}/u);
  expect(rows.find((r) => r.startsWith('Mar '))).toMatch(/│ +█$/u);
  expect(rows.find((r) => r.startsWith('Apr '))).toMatch(/│$/u);
  expect(result.text).toContain('stock (Feb, 2) / price (Feb, 2)');
  expect(result.styledRows.flat().some((r) => r.role === 'series' && r.series === 1)).toBe(true);
});

it('keys plots whose generated and authored names coincide', async () => {
  const result = await createMermaid().render('names', fixture('./fixtures/colliding-names.mmd'), {
    format: 'ascii',
  });
  expect(result.text).toContain('bar 1 [1] (A, 5)');
  expect(result.text).toContain('bar 1 [2] (A, 5)');
});

it.each(['vertical', 'horizontal'] as const)(
  'starts bars in a negative domain at the %s plot edge',
  async (orientation) => {
    const input = fixture('./fixtures/negative-domain.mmd');
    const src = input.replace('xychart', 'xychart ' + orientation);
    const { text } = await createMermaid().render('negative', src, { format: 'ascii' });
    const rows = text.split('\n');
    if (orientation === 'vertical') {
      expect(rows.find((s) => s.startsWith('-20 '))).toMatch(/│█ +█$/u);
      expect(rows.find((s) => s.startsWith('-10 '))).toMatch(/│$/u);
    } else {
      const low = rows.find((s) => s.startsWith('Low '))!;
      const high = rows.find((s) => s.startsWith('High '))!;
      expect(low).toMatch(/│█+$/u);
      expect(high).toMatch(/│█+$/u);
      expect(high.length).toBeGreaterThan(low.length);
    }
  }
);

it.each(['line', 'bar'])(
  'plots overflow values at the finite opposite ends for a %s',
  async (kind) => {
    const input = fixture('./fixtures/overflow-values.mmd').replace('line Net', kind + ' Net');
    const { text } = await createMermaid().render('overflow', input, { format: 'ascii' });
    const rows = text.split('\n');
    const mark = kind === 'line' ? '●' : '█';
    const ticks = rows.find((s) => s.includes('Loss') && s.includes('Gain'))!;
    expect(rows.find((s) => s.startsWith('-2 '))?.[ticks.indexOf('Loss')]).toBe(mark);
    expect(rows.find((s) => s.startsWith('2 '))?.[ticks.indexOf('Gain')]).toBe(mark);
  }
);

it.each([false, true])(
  'reports omitted numeric bar labels on their plot when styled is %s',
  async (styled) => {
    const { warnings } = await createMermaid().render('labels', source, {
      format: 'ascii',
      styled,
      config: { xyChart: { showDataLabel: true } },
    });
    expect(warnings).toContainEqual(
      expect.objectContaining({ code: 'ASCII_DROPPED', feature: 'data-label', astIds: ['plot:1'] })
    );
  }
);

it.each([
  [{ xyChartPlotColorPalette: 'notacolor' }, undefined],
  [{ xyChartPlotColorPalette: ['red', 'notacolor'] }, undefined],
  [{ xyChart: { plotColorPalette: ['#145678'] } }, '#145678'],
  [{ plotColorArray: ['#145678'] }, '#145678'],
] as const)('uses only resolved author palettes for the series (%j)', async (vars, expected) => {
  const api = createMermaid();
  const options = { format: 'ascii', config: { themeVariables: vars } } as const;
  const plain = await api.render('palette', source, options);
  const rich = api.renderSync(source, { ...options, styled: true });
  const series = rich.styledRows
    .flat()
    .filter((r) => r.role === 'series' && r.series !== undefined);
  expect(series.length).toBeGreaterThan(0);
  expect(new Set(series.map((r) => r.style?.foreground))).toEqual(new Set([expected]));
  expect(plain.warnings.filter((w) => 'feature' in w && w.feature === 'style')).toHaveLength(
    expected ? 1 : 0
  );
});

it('describes only plotted point labels and uses the visible category text', async () => {
  const options = { format: 'ascii', styled: true } as const;
  const { text } = await createMermaid().render(
    'labels',
    fixture('./fixtures/point-label-band.mmd'),
    options
  );
  expect(text).toContain('A 1: first');
  expect(text).toContain('B: second');
  expect(text).not.toContain('third');
});

it('warns that whiskers are dropped when the y range clips all of them', async () => {
  const input = 'xychart\n y-axis 0 --> 10\n bar [20]\n errorbar: [1]';
  const { warnings } = await createMermaid().render('e', input, { format: 'ascii' });
  expect(JSON.stringify(warnings)).toContain('error bars');
});
