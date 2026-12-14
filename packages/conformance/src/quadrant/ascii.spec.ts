import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';
const fixture = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
textFixtureProperties('quadrant-chart');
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
