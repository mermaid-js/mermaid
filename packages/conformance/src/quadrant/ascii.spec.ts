import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import type { QuadrantLayout, QuadrantModel } from '@mermaid-js/diagram-quadrant/testing';
import { cells, sourceLabel } from '../ascii/chart-checks.ts';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';
const fixture = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
textFixtureProperties('quadrant-chart', (_source, result, charset, laid, prepared) => {
  const layout = laid.layout as QuadrantLayout,
    model = prepared.parse.model as QuadrantModel;
  const rows = result.text.split('\n');
  const frame = rows.findIndex((s) => s.startsWith(charset === 'ascii' ? '+' : '┌'));
  expect(frame).toBeGreaterThanOrEqual(0);
  const middle = Math.floor(cells(rows[frame]!).length / 2);
  for (const q of layout.quadrants) {
    const name =
      sourceLabel(q.text.label.text, q.text.label.markdown, prepared).join(' ') || 'Q' + q.quadrant;
    expect(result.text).toContain(name);
  }
  for (const p of model.points) {
    const name = sourceLabel(p.label.text, p.label.markdown, prepared).join(' ');
    const keyRow = rows
      .slice(frame + 13)
      .find((s) => s.includes(name + ' (' + p.x + ', ' + p.y + ')'));
    expect(keyRow).toBeDefined();
    const key = keyRow!.split(' ')[0]!;
    const band =
      Number(p.y) < 0.5 ? rows.slice(frame + 6, frame + 12) : rows.slice(frame + 1, frame + 7);
    const half = band.map((r) =>
      Number(p.x) < 0.5
        ? cells(r).slice(0, middle + key.length)
        : cells(r).slice(middle - key.length + 1)
    );
    expect(half.some((row) => row.join('').includes(key))).toBe(true);
  }
});
it('uses one plotted key for three occupants and preserves each side of the dividing lines', async () => {
  const { text } = await createMermaid().render('q', fixture('./fixtures/coincident.mmd'), {
    format: 'ascii',
  });
  const [chart, key] = text.split('\n\n');
  expect(key).toContain('1  A (0.8, 0.8) / B (0.8, 0.8) / Near (0.801, 0.801)');
  expect(chart!.split('1')).toHaveLength(2);
  const rows = chart!.split('\n');
  const middle = rows.findIndex((r) => r.includes('┼'));
  const axis = rows[middle]!.indexOf('┼');
  expect(rows.findIndex((r) => r.includes('2'))).toBeGreaterThan(middle);
  expect(rows.find((r) => r.includes('2'))!.indexOf('2')).toBeLessThan(axis);
  expect(rows.findIndex((r) => r.includes('3'))).toBeLessThan(middle);
  expect(rows.find((r) => r.includes('3'))!.indexOf('3')).toBeGreaterThan(axis);
});

it.each(['ascii', 'unicode'] as const)('pins the edges example in %s', async (charset) => {
  const input = fixture('../../../../e2e/diagrams/quadrant-chart/baseline/points/edges.mmd');
  const options = { format: 'ascii', ascii: { charset } } as const;
  const api = createMermaid();
  await api.prepare(input, options);
  expect(api.renderSync(input, options).text).toBe(
    fixture(`./fixtures/edges.${charset}.txt`).trimEnd()
  );
});

it('carries point color to the marker and key, retaining the radius and outline warning', async () => {
  const result = await createMermaid().render(
    'q',
    fixture('../../../../e2e/diagrams/quadrant-chart/baseline/points/styles.mmd'),
    { format: 'ascii', styled: true }
  );
  const runs = result.styledRows.flat();
  expect(runs.some((r) => r.role === 'series' && r.style?.foreground === '#1971c2')).toBe(true);
  expect(runs.some((r) => r.text.includes('Overridden') && r.style?.foreground === '#1971c2')).toBe(
    true
  );
  expect(result.warnings.find((w) => w.code === 'ASCII_DROPPED')?.astIds).toContain('pt:Outlined');
  expect(result.warnings).toContainEqual(
    expect.objectContaining({
      code: 'ASCII_DROPPED',
      feature: 'style',
    })
  );
});

it('reports a standalone stroke color and retains the other point’s fill', async () => {
  const { warnings, styledRows } = await createMermaid().render(
    'q',
    fixture('./fixtures/stroke-only.mmd'),
    { format: 'ascii', styled: true }
  );
  expect(warnings).toContainEqual(
    expect.objectContaining({
      code: 'ASCII_DROPPED',
      feature: 'style',
      astIds: ['c:unused', 'pt:Outlined'],
    })
  );
  expect(styledRows.flat().some((r) => r.style?.foreground === '#fedcba')).toBe(true);
});

it('preserves the quadrant fill under markers and the point color on legend keys', async () => {
  const { styledRows } = await createMermaid().render('q', fixture('./fixtures/coincident.mmd'), {
    format: 'ascii',
    styled: true,
    config: { themeVariables: { quadrant1Fill: '#112233', quadrantPointFill: '#fedcba' } },
  });
  const marked = styledRows.flat().filter((r) => r.role === 'series' && r.text === '1');
  expect(marked.map((r) => r.style)).toEqual([
    { foreground: '#fedcba', background: '#112233' },
    { foreground: '#fedcba' },
  ]);
});

it.each(['ascii', 'unicode'] as const)(
  'uses %s for the axis delimiter and preserves authored arrows',
  async (charset) => {
    const { text, styledRows } = await createMermaid().render(
      'q',
      fixture('./fixtures/axis-delimiter.mmd'),
      {
        format: 'ascii',
        ascii: { charset },
        styled: true,
      }
    );
    const expected = charset === 'ascii' ? 'Literal ⟶ -->' : 'Literal ⟶ ⟶';
    expect(text.split('\n')).toEqual(expect.arrayContaining([expected, 'Authored ⟶']));
    expect(styledRows.map((row) => row.map((run) => run.text).join('')).join('\n')).toBe(text);
  }
);
