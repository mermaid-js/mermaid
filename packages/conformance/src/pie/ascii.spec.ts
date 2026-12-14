import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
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

textFixtureProperties('pie');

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
