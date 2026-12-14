import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';
const fixture = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
textFixtureProperties('radar');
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
