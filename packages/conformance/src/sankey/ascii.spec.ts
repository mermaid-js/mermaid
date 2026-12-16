import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { cellWidth } from '@mermaid-js/core/ascii';
import { createMermaid } from 'mermaid';
import type { SankeyLayout } from '@mermaid-js/diagram-sankey/testing';
import { cells, labelLines } from '../ascii/chart-checks.ts';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';

textFixtureProperties('sankey', (_source, result, charset, laid, prepared) => {
  const layout = laid.layout as SankeyLayout;
  const lines = result.text.split('\n'),
    cfg = prepared.config.sankey;
  for (const node of layout.nodes)
    for (const text of labelLines(node.label.text)) expect(result.text).toContain(text);
  const head = charset === 'ascii' ? '>' : '►';
  if (!layout.links.length) return;
  const flowStart = lines.findIndex(
    (s) => s.includes(head) && (s.includes(charset === 'ascii' ? '+' : '└') || s.includes('├'))
  );
  expect(flowStart, 'first flow').toBeGreaterThan(0);
  const headings = cells(lines[flowStart - 1]!);
  const stations = new Map<number, number>();
  let col = 0;
  for (const n of [...layout.nodes].sort((a, b) => a.layer - b.layer || a.index - b.index)) {
    const key = 'N' + (n.index + 1);
    const compact = lines
      .slice(flowStart + layout.links.length)
      .some((r) => r.startsWith(key + '  '));
    const last = compact ? key : (labelLines(n.label.text).at(-1) ?? '');
    const glyphs = cells(last);
    const x = headings.findIndex(
      (_, i) => i >= col && glyphs.every((g, j) => headings[i + j] === g)
    );
    expect(x, 'heading ' + last).toBeGreaterThanOrEqual(col);
    stations.set(n.index, x);
    col = x + Math.max(1, glyphs.length);
  }
  for (const l of layout.links) {
    const amount = (cfg?.prefix ?? '') + l.flow + (cfg?.suffix ?? '');
    const r = cells(lines[flowStart + l.index]!);
    const left = stations.get(l.source)!,
      right = stations.get(l.target)!;
    expect(right).toBeGreaterThan(left);
    expect(r[right - 1]).toBe(head);
    const value = r.slice(left + 2).join('');
    const linkKey = 'L' + (l.index + 1);
    if (value.startsWith(linkKey) && !value.startsWith(amount))
      expect(result.text).toContain(linkKey + '  ' + amount);
    else expect(value.startsWith(amount)).toBe(true);
  }
});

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

it('charges the compact rail grid and each legend row before styling', async () => {
  const src = readFileSync(new URL('./fixtures/parallel.mmd', import.meta.url), 'utf8');
  const api = createMermaid();
  const opts = { format: 'ascii', ascii: { maxWidth: 10 } } as const;
  const reference = await api.render('compact', src, opts);
  const [grid, key] = reference.text.split('\n\n');
  const lines = grid!.split('\n');
  const work =
    Math.max(...lines.map(cellWidth)) * lines.length +
    1 +
    key!.split('\n').reduce((n, line) => n + cellWidth(line), 0);
  api.initialize({ limits: { maxLayoutWork: work } });
  expect((await api.render('exact', src, { ...opts, styled: true })).text).toBe(reference.text);
  api.initialize({ limits: { maxLayoutWork: work - 1 } });
  for (const styled of [true, false]) {
    await expect(api.render('over', src, { ...opts, styled })).rejects.toMatchObject({
      code: 'LIMIT',
      limit: 'maxLayoutWork',
      cause: { found: work },
    });
  }
});

it('counts zero-width source units before formatting each quantity', async () => {
  const api = createMermaid();
  api.initialize({ limits: { maxLayoutWork: 8 } });
  await expect(
    api.render('units', merge, {
      format: 'ascii',
      config: { sankey: { prefix: '\u200b'.repeat(4) } },
    })
  ).rejects.toMatchObject({ code: 'LIMIT', limit: 'maxLayoutWork', cause: { found: 12 } });
});
