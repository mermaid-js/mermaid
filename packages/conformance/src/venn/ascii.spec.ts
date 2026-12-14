import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';
const fixture = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
textFixtureProperties('venn');
it('marks a triple overlap exactly once, attaching region text and distinguishing the default size', async () => {
  const r = await createMermaid().render('sets', fixture('./fixtures/three.mmd'), {
    format: 'ascii',
    ascii: { charset: 'ascii', maxWidth: 15 },
    styled: true,
  });
  const rows = r.text.split('\n');
  expect(rows).toHaveLength(5);
  const [a, b, c] = ['A', 'B', 'C'].map((set) => rows[0]!.indexOf(set));
  for (const [i, col] of [a!, b!, c!].entries()) {
    expect(rows[i + 1]![col]).toBe('x');
    expect(rows[4]![col]).toBe('x');
  }
  expect(rows[4]).toMatch(/Innovation .*2 +共同/);
  expect(rows[1]).not.toMatch(/default/);
  expect(rows[2]).toContain('10 (default)');
  expect(r.warnings.map((w) => w.code)).toContain('ASCII_TOO_WIDE');
  const first = r.styledRows[4]?.find((run) => run.series === 0 && run.text === 'x');
  expect(first?.style?.foreground).toBe('#cc5700');
});

it.each(['ascii', 'unicode'] as const)('pins the triple example in %s', async (charset) => {
  const input = fixture(
    '../../../../e2e/diagrams/venn/pr-check/16-should-render-a-venn-diagram-with-a-3-set-union-without-explicit-pairwise-subsets.mmd'
  );
  const options = { format: 'ascii', ascii: { charset } } as const;
  const api = createMermaid();
  await api.prepare(input, options);
  expect(api.renderSync(input, options).text).toBe(
    fixture(`./fixtures/triple.${charset}.txt`).trimEnd()
  );
});
