import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';
const fixture = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
textFixtureProperties('treemap');
it('allocates more area to Build, retaining the sub-cell Tools tile and its formatted value under Budget', async () => {
  const result = await createMermaid().render('budget', fixture('./fixtures/budget.mmd'), {
    format: 'ascii',
    styled: true,
  });
  expect(result.text).toContain('Budget / Tools  $0.01');
  expect(result.text).toContain('Build  $6,000.00');
  const area = (color: string) =>
    result.styledRows
      .flat()
      .filter((r) => r.style?.background === color)
      .reduce((sum, r) => sum + r.text.length, 0);
  expect(area('#00bafe')).toBeGreaterThan(0);
  expect(area('#f9ba00')).toBeGreaterThan(area('#00bafe') * 1.6);
});
it('disambiguates repeated wide labels under a narrow bound and honors hidden values', async () => {
  const result = await createMermaid().render('twins', fixture('./fixtures/twins.mmd'), {
    format: 'ascii',
    ascii: { maxWidth: 4 },
    config: { treemap: { showValues: false } },
  });
  expect(result.text).toContain('Partner / 東京@2');
  expect(result.text).toContain('Partner / 東京\n');
  expect(result.text).not.toContain('東京  2');
  expect(result.warnings.map((w) => w.code)).toContain('ASCII_TOO_WIDE');
});

it.each(['ascii', 'unicode'] as const)('pins the market example in %s', async (charset) => {
  const input = fixture('../../../../e2e/diagrams/treemap/baseline/config/value-formats.mmd');
  const options = { format: 'ascii', ascii: { charset } } as const;
  const api = createMermaid();
  await api.prepare(input, options);
  expect(api.renderSync(input, options).text).toBe(
    fixture(`./fixtures/market.${charset}.txt`).trimEnd()
  );
});
it('groups unsupported tile declarations while preserving supported colors', async () => {
  const source = fixture('../../../../e2e/diagrams/treemap/baseline/styles/classdef.mmd');
  const api = createMermaid();
  const plain = await api.render('plain', source, { format: 'ascii' });
  const rich = await api.render('rich', source, { format: 'ascii', styled: true });
  const dropped = (ws: typeof plain.warnings) => ws.filter((w) => w.code === 'ASCII_DROPPED');
  expect(dropped(plain.warnings)).toHaveLength(1);
  expect(dropped(rich.warnings)).toHaveLength(1);
  expect(dropped(rich.warnings)[0]).toMatchObject({
    astIds: ['node:Hot section', 'node:Normal section/Dashed leaf'],
  });
  expect(rich.styledRows.flat().some((r) => r.style?.background === '#bbdefb')).toBe(true);
});
