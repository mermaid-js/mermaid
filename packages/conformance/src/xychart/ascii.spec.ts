import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';

const fixture = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const source = fixture('./fixtures/gaps.mmd');

it('places the negative bar below zero and keys the shared endpoint at February', async () => {
  const { text } = await createMermaid().render('xy', source, { format: 'ascii' });
  expect(text).toContain('stock (Feb, 2)');
  expect(text).toContain('price (Feb, 2)');
  expect(text).toMatch(/-2 +│.*█/u);
  expect(text).toContain('Apr');
});
textFixtureProperties('xychart');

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
