import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import type { PieLayout, PieModel } from '@mermaid-js/diagram-pie/testing';
import { labelLines } from '../ascii/chart-checks.ts';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';

const fixture = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

it('places 75% and 25% beside 3:1 bars and preserves the raw values', async () => {
  const { text } = await createMermaid().render('tea', fixture('./fixtures/tea.mmd'), {
    format: 'ascii',
  });
  const [tea, coffee] = text.split('\n');
  expect(tea).toMatch(/^Tea \[3\] +█+ +75%$/u);
  expect(coffee).toMatch(/^Coffee \[1\] +█+ +25%$/u);
  expect(/█+/u.exec(tea!)![0].length).toBe(3 * /█+/u.exec(coffee!)![0].length);
});

textFixtureProperties('pie', (_source, result, charset, laid, prepared) => {
  const layout = laid.layout as PieLayout,
    model = prepared.parse.model as PieModel;
  const rows = result.text.split('\n');
  let y = layout.title?.text.lines.length ?? 0;
  let previousShare = -1,
    previousWidth = 0;
  const scale = Math.max(1, ...model.sections.map((s) => s.value));
  const total = model.sections.reduce((sum, s) => sum + s.value / scale, 0);
  for (const entry of layout.legend) {
    const labels = labelLines(entry.label.text);
    labels.forEach((s, i) => expect(rows[y + i]?.startsWith(s)).toBe(true));
    const share = total ? model.sections[entry.index]!.value / scale / total : 0;
    const tail = rows[y]!.slice(labels[0]?.length ?? 0).trim();
    expect(tail).toMatch(new RegExp('(^| )' + (share * 100).toFixed(0) + '%$'));
    const width = tail
      .split(' ')[0]!
      .split('')
      .filter((c) => c === (charset === 'ascii' ? '#' : '█')).length;
    if (share > previousShare) expect(width).toBeGreaterThanOrEqual(previousWidth);
    if (share < previousShare) expect(width).toBeLessThanOrEqual(previousWidth);
    previousShare = share;
    previousWidth = width;
    y += Math.max(1, labels.length);
  }
});

it.each(['ascii', 'unicode'] as const)(
  'keeps the zero row distinct from a positive sub-cell slice in %s',
  async (charset) => {
    const api = createMermaid();
    const options = { format: 'ascii', ascii: { charset } } as const;
    const source = fixture(
      '../../../../e2e/diagrams/pie/baseline/data/show-data-and-tiny-slices.mmd'
    );
    await api.prepare(source, options);
    expect(api.renderSync(source, options).text).toBe(
      fixture(`./fixtures/tiny.${charset}.txt`).trimEnd()
    );
    const zeros = await api.render(
      'zeros',
      fixture('../../../../e2e/diagrams/pie/baseline/data/all-zero.mmd'),
      options
    );
    expect(
      zeros.text
        .split('\n')
        .slice(1)
        .map((l) => l.trim().split(/ +/u))
    ).toEqual([
      ['Dogs', '0%'],
      ['Cats', '0%'],
    ]);
  }
);

it('applies a declared slice color only to its bar and compacts to the width budget', async () => {
  const api = createMermaid();
  const source = fixture('./fixtures/tea.mmd');
  const result = await api.render('tea', source, {
    format: 'ascii',
    styled: true,
    config: { themeVariables: { pie1: '#238abc' } },
    ascii: { maxWidth: 24 },
  });
  expect(result.columns).toBeLessThanOrEqual(24);
  expect(result.styledRows.flat()).toContainEqual(
    expect.objectContaining({ role: 'series', series: 0, style: { foreground: '#238abc' } })
  );
  expect(
    result.styledRows
      .flat()
      .filter((r) => r.series === 1)
      .some((r) => r.style?.foreground === '#238abc')
  ).toBe(false);
  expect(result.warnings).toEqual([]);
});

it.each([
  ['pieTitleTextColor', 'Sales', ['title']],
  ['pieLegendTextColor', 'Tea [3]', ['slice:Tea', 'slice:Coffee']],
  ['pieSectionTextColor', '75%', ['slice:Tea', 'slice:Coffee']],
] as const)('reports and preserves the authored %s on its text', async (name, label, astIds) => {
  const data = fixture('./fixtures/tea.mmd');
  const src = data.replace('pie showData', 'pie showData\n title Sales');
  const api = createMermaid();
  const opts = { format: 'ascii', config: { themeVariables: { [name]: '#123456' } } } as const;
  const plain = await api.render('plain', src, opts);
  expect(plain.warnings).toContainEqual(
    expect.objectContaining({ code: 'ASCII_DROPPED', feature: 'style', astIds })
  );
  const rich = api.renderSync(src, { ...opts, styled: true });
  expect(rich.warnings).not.toContainEqual(expect.objectContaining({ feature: 'style' }));
  expect(
    rich.styledRows.flat().find((r) => r.role === 'label' && r.text === label)?.style?.foreground
  ).toBe('#123456');
  if (name === 'pieTitleTextColor') {
    expect(api.renderSync(data, opts).warnings).not.toContainEqual(
      expect.objectContaining({ feature: 'style' })
    );
  }
});

it('gives an empty-label slice its own bar and percentage row', async () => {
  const result = await createMermaid().render('empty', fixture('./fixtures/empty-label.mmd'), {
    format: 'ascii',
    styled: true,
  });
  const [first, second] = result.styledRows;
  expect(first?.find((r) => r.text === '75%')?.series).toBe(0);
  expect(second?.find((r) => r.text === '25%')?.series).toBe(1);
  expect(result.text.split('\n')).toEqual([
    expect.stringMatching(/^ +█+ +75%$/u),
    expect.stringMatching(/^Tea +█+ +25%$/u),
  ]);
});
