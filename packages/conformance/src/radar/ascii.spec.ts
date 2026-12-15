import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import type { RadarLayout, RadarModel } from '@mermaid-js/diagram-radar/testing';
import { labelLines } from '../ascii/chart-checks.ts';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';
const fixture = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
textFixtureProperties('radar', (_source, result, charset, laid, prepared) => {
  const layout = laid.layout as RadarLayout,
    model = prepared.parse.model as RadarModel;
  const rows = result.text.split('\n');
  for (const legend of layout.legend)
    for (const text of labelLines(legend.label.text)) expect(result.text).toContain(text);
  let row = rows.findIndex((s) => s.startsWith('Axis')) + 1;
  for (const spoke of layout.spokes) {
    const name = labelLines(spoke.label.text);
    const at = rows.findIndex((s, i) => i >= row && s.startsWith(name[0] ?? ''));
    expect(at).toBeGreaterThanOrEqual(row);
    let col = (name[0] ?? '').length;
    for (const curve of layout.curves) {
      const n = String(model.curves[curve.index]!.entries[spoke.index]!.value);
      const found = rows[at]!.indexOf(' ' + n, col);
      expect(found).toBeGreaterThanOrEqual(col);
      col = found + 1 + n.length;
    }
    for (const [i, s] of name.entries()) expect(rows[at + i]!.startsWith(s)).toBe(true);
    row = at + name.length;
  }
});
it('compares A and B on each axis using the same scale, with B peaking on Reach', async () => {
  const { text } = await createMermaid().render('r', fixture('./fixtures/peak.mmd'), {
    format: 'ascii',
  });
  const [header, speed, reach] = text.split('\n');
  const a = header!.indexOf('A', 1);
  const b = header!.indexOf('B', a + 1);
  expect(speed!.slice(a, b).trim()).toBe('4 ████████');
  expect(speed!.slice(b).trim()).toBe('2 ████');
  expect(reach!.slice(a, b).trim()).toBe('1 ██');
  expect(reach!.slice(b).trim()).toBe('5 ██████████');
});

it('retains the thirteenth curve as its own column and series when colors cycle', async () => {
  const result = await createMermaid().render(
    'many',
    fixture('../../../../e2e/diagrams/radar/baseline/data/thirteen-curves.mmd'),
    {
      format: 'ascii',
      styled: true,
      ascii: { maxWidth: 35 },
      config: { themeVariables: { cScale0: '#078965' } },
    }
  );
  expect(result.text.split('\n')[0]).toContain('Curve 13');
  expect(result.warnings.map((w) => w.code)).toContain('ASCII_TOO_WIDE');
  const sameColor = result.styledRows
    .flat()
    .filter((r) => r.role === 'series' && r.style?.foreground === '#078965');
  expect(new Set(sameColor.map((r) => r.series))).toEqual(new Set([0, 12]));
});

it.each(['ascii', 'unicode'] as const)('pins the curves example in %s', async (charset) => {
  const input = fixture(
    '../../../../e2e/diagrams/radar/pr-check/should-render-a-radar-diagram-with-multiple-curves.mmd'
  );
  const options = { format: 'ascii', ascii: { charset } } as const;
  const api = createMermaid();
  await api.prepare(input, options);
  expect(api.renderSync(input, options).text).toBe(
    fixture(`./fixtures/curves.${charset}.txt`).trimEnd()
  );
});

it('reads links in the curve column header when the SVG legend is hidden', async () => {
  const result = await createMermaid().render('headers', fixture('./fixtures/curve-link.mmd'), {
    format: 'ascii',
  });
  expect(result.text).toContain('X');
  expect(result.text).not.toContain('href');
  expect(result.warnings).toContainEqual(expect.objectContaining({ code: 'ASCII_DROPPED' }));
});

it('fits wide, indented curve headers and leaves every bar on the same scale', async () => {
  const { text, columns, warnings } = await createMermaid().render(
    'width',
    fixture('./fixtures/wide-headers.mmd'),
    {
      format: 'ascii',
      ascii: { maxWidth: 36 },
    }
  );
  const [header, nested, values] = text.split('\n');
  expect(header).toMatch(/^Axis +• First +B +C$/u);
  expect(nested).toBe(' '.repeat(8) + '◦ 東京東京東京');
  expect(values?.match(/█+/gu)).toEqual(['███', '███', '███']);
  expect(columns).toBe(36);
  expect(warnings.map((w) => w.code)).not.toContain('ASCII_TOO_WIDE');
});
