import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';

textFixtureProperties('sankey');

const merge = readFileSync(new URL('./fixtures/merge.mmd', import.meta.url), 'utf8');

it('routes both incoming quantities into B and the combined flow from B into D', async () => {
  const api = createMermaid();
  const result = await api.render('merge', merge, { format: 'ascii' });
  const [names, eight, two, ten] = result.text.split('\n');
  const a = names!.indexOf('A');
  const b = names!.indexOf('B');
  const c = names!.indexOf('C');
  const d = names!.indexOf('D');
  expect(eight!.slice(a, b + 1)).toMatch(/^└─8─*╪─*►┤$/u);
  expect(eight![c]).toBe('╪');
  expect(two!.slice(c, b + 1)).toMatch(/^└─2─*►┤$/u);
  expect(ten!.slice(b, d + 1)).toMatch(/^└─10─*►┘$/u);
});

it.each(['ascii', 'unicode'] as const)(
  'draws the complete merge and split in %s',
  async (charset) => {
    const source = readFileSync(
      new URL('../../../../e2e/diagrams/sankey/nightly-check/justify-nodes.mmd', import.meta.url),
      'utf8'
    );
    const golden = readFileSync(
      new URL(`./fixtures/justify.${charset}.txt`, import.meta.url),
      'utf8'
    ).trimEnd();
    const api = createMermaid();
    const options = { format: 'ascii', ascii: { charset } } as const;
    await api.prepare(source, options);
    expect(api.renderSync(source, options).text).toBe(golden);
  }
);

it('keeps parallel sub-cell flows on separate rows with exact formatted quantities', async () => {
  const source = readFileSync(new URL('./fixtures/parallel.mmd', import.meta.url), 'utf8');
  const api = createMermaid();
  const out = await api.render('parallel', source, {
    format: 'ascii',
    ascii: { charset: 'ascii' },
  });
  const [, first, second, third] = out.text.split('\n');
  expect(first).toContain('+-📦0.000125箱');
  expect(second).toBe(first);
  expect(third).toContain('+-📦0箱');
  expect(out.warnings).toContainEqual(
    expect.objectContaining({
      code: 'ASCII_DROPPED',
      feature: 'style',
      astIds: ['node:Incoming stock'],
    })
  );
  const narrow = await api.render('parallel', source, { format: 'ascii', ascii: { maxWidth: 10 } });
  expect(narrow.columns).toBeLessThan(out.columns);
  expect(narrow.warnings).toContainEqual(expect.objectContaining({ code: 'ASCII_TOO_WIDE' }));
  expect(narrow.text).toContain('N1  Incoming stock');
  expect(narrow.text).toContain('L2  📦0.000125箱');
});
