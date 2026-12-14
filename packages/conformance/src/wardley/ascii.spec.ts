import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';
const fixture = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
textFixtureProperties('wardley');
it('plots visibility upward and evolution rightward and preserves coincident identities', async () => {
  const r = await createMermaid().render('map', fixture('./fixtures/positions.mmd'), {
    format: 'ascii',
    ascii: { charset: 'ascii', maxWidth: 35 },
    styled: true,
    config: { themeVariables: { wardley: { linkStroke: '#247acf' } } },
  });
  const rows = r.text.split('\n');
  const first = rows.findIndex((s) => s.startsWith('|') && s.includes('1'));
  const second = rows.findIndex((s) => s.startsWith('|') && s.includes('2'));
  expect(first).toBeGreaterThanOrEqual(0);
  expect(second).toBeGreaterThan(first);
  expect(rows[second]!.indexOf('2')).toBeGreaterThan(rows[first]!.indexOf('1'));
  expect(r.text).toContain('2.1  [30, 80]  API');
  expect(r.text).toContain('2.2  [30, 80]  東京');
  expect(r.text).toContain('1 +> 2.1  calls');
  expect(r.text).toContain('Evolve 2.1 -> 3');
  expect(
    r.styledRows
      .flat()
      .some((run) => run.role === 'connector' && run.style?.foreground === '#247acf')
  ).toBe(true);
});
it('names every pipeline member and retains each link kind and its endpoints', async () => {
  const api = createMermaid();
  const pipelines = await api.render(
    'p',
    fixture('../../../../e2e/diagrams/wardley/pr-check/3-should-render-pipelines.mmd'),
    { format: 'ascii' }
  );
  expect(pipelines.text).toContain(
    'Pipeline 1  4 Campfire Kettle, 5 Electric Kettle, 6 Smart Kettle'
  );
  expect(pipelines.text).toContain('3 -> 5');
  const kinds = await api.render(
    'links',
    fixture(
      '../../../../e2e/diagrams/wardley/pr-check/4-should-render-link-types-and-annotations.mmd'
    ),
    { format: 'ascii' }
  );
  expect(kinds.text).toContain('3 +<> 4');
  expect(kinds.text).toContain('4 +< 6');
  expect(kinds.text).toContain('6 +> 5  backup');
});

it.each(['ascii', 'unicode'] as const)('pins the kettle example in %s', async (charset) => {
  const input = fixture('../../../../e2e/diagrams/wardley/pr-check/3-should-render-pipelines.mmd');
  const options = { format: 'ascii', ascii: { charset } } as const;
  const api = createMermaid();
  await api.prepare(input, options);
  expect(api.renderSync(input, options).text).toBe(
    fixture(`./fixtures/kettle.${charset}.txt`).trimEnd()
  );
});
