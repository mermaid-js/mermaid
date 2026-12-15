import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';
import { REPO_ROOT } from '../index.ts';

const fixture = (name: string) =>
  readFileSync(join(REPO_ROOT, 'e2e/diagrams/mindmap', name + '.mmd'), 'utf8');
const api = createMermaid();

it('keeps the two Cost nodes attached to different parents (D931)', async () => {
  const source = readFileSync(new URL('./fixtures/repeated-cost.mmd', import.meta.url), 'utf8');
  const result = await api.render('m', source, { format: 'ascii' });
  expect(result.text.split('\n')).toEqual([
    'Plan',
    '├── Build',
    '│   └── Cost',
    '└── Run',
    '    └── Cost',
  ]);
});

it.each([
  ['unicode', 'The root\n└── child1\n    ├── child2\n    └── child3'],
  ['ascii', 'The root\n`-- child1\n    |-- child2\n    `-- child3'],
] as const)('draws the grandchildren fixture in %s', async (charset, golden) => {
  const out = await api.render('m', fixture('nightly-check/adding-grand-children'), {
    format: 'ascii',
    config: { ascii: { charset } },
  });
  expect(out.text).toBe(golden);
});

textFixtureProperties('mindmap');

it('reports decoration and shape losses with their node identities', async () => {
  const { warnings } = await api.render('m', fixture('baseline/shapes/classes'), {
    format: 'ascii',
  });
  expect(warnings).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ code: 'ASCII_DROPPED', feature: 'style', astIds: ['n:a', 'n:b'] }),
      expect.objectContaining({
        code: 'ASCII_SHAPE',
        shapes: ['circle', 'rect', 'rounded', 'hexagon'],
        astIds: ['n:root', 'n:a', 'n:b', 'n:c'],
      }),
    ])
  );
  const icon = await api.render('m', fixture('baseline/syntax/icon-replaced'), { format: 'ascii' });
  expect(icon.warnings).toContainEqual(
    expect.objectContaining({ code: 'ASCII_DROPPED', feature: 'icon', astIds: ['n:Reading'] })
  );
});

it('keeps multiline labels attached and measures whole graphemes', async () => {
  const source = readFileSync(
    new URL('./fixtures/label-continuation.mmd', import.meta.url),
    'utf8'
  );
  for (const charset of ['unicode', 'ascii'] as const) {
    const call = { format: 'ascii', ascii: { charset } } as const;
    await api.prepare(source, call);
    const out = api.renderSync(source, call);
    const bar = charset === 'ascii' ? '|' : '│';
    expect(out.text.split('\n')[2]).toBe(bar + '   👩‍🔬界');
    expect(out.columns).toBe(13);
  }
});

it('fits a deep branch by shortening connectors, then warns for a narrower limit', async () => {
  const source = fixture('baseline/sections/deep-edges');
  const draw = (maxWidth: number) =>
    api.render('m', source, { format: 'ascii', ascii: { maxWidth } });
  const fit = await draw(14);
  expect(fit.text.split('\n').at(-1)).toBe('          └ L6');
  expect(fit.warnings.map((w) => w.code)).not.toContain('ASCII_TOO_WIDE');
  const narrow = await draw(13);
  expect(narrow.text).toBe(fit.text);
  expect(narrow.warnings.map((w) => w.code)).toContain('ASCII_TOO_WIDE');
  expect(
    (await api.render('m', fixture('nightly-check/only-a-root'), { format: 'ascii' })).text
  ).toBe('root');
});

it('retains the measured emphasis of each wrapped front-matter title line', async () => {
  const source = readFileSync(new URL('./fixtures/styled-title.mmd', import.meta.url), 'utf8');
  const options = { format: 'ascii', ascii: { maxWidth: 4 } } as const;
  const plain = await api.render('m', source, options);
  const styled = api.renderSync(source, { ...options, styled: true });
  expect(styled.text).toBe('Road\nmap\nNext\nroot');
  expect(styled.text).toBe(plain.text);
  expect(styled.styledRows[0]?.find((r) => r.text === 'Road')?.style?.bold).toBe(true);
  expect(styled.styledRows[1]?.find((r) => r.text === 'map')?.style?.bold).toBe(true);
  expect(styled.styledRows[2]?.find((r) => r.text === 'Next')?.style?.italic).toBe(true);
  expect(plain.warnings.filter((w) => w.feature === 'emphasis')).toHaveLength(1);
  expect(styled.warnings.filter((w) => w.feature === 'emphasis')).toHaveLength(0);
  const underlined = api.renderSync(source.replace('<i>Next</i>', '<u>Next</u>'), {
    ...options,
    styled: true,
  });
  expect(underlined.warnings.filter((w) => w.feature === 'emphasis')).toHaveLength(1);
});

it('keeps wrapped title padding outside the author’s bold span', async () => {
  const source = readFileSync(new URL('./fixtures/wrapped-padding.mmd', import.meta.url), 'utf8');
  const result = await api.render('m', source, {
    format: 'ascii',
    ascii: { maxWidth: 10 },
    styled: true,
  });
  const row = result.styledRows[1]!;
  expect(row.map((r) => r.text)).toEqual(['  ', 'extra']);
  expect(row[0]?.style).toBeUndefined();
  expect(row[1]?.style?.bold).toBe(true);
});

it('keeps leading zero-width title characters in their authored runs after centering', async () => {
  const source = readFileSync(
    new URL('./fixtures/centered-zero-width.mmd', import.meta.url),
    'utf8'
  );
  const result = await api.render('m', source, { format: 'ascii', styled: true });
  const row = result.styledRows[0]!;
  expect(row.map((r) => r.text)).toEqual(['   ', '\u200b', '\u200bRoad']);
  expect(row[0]?.style).toBeUndefined();
  expect(row[1]?.style).toEqual({ italic: true });
  expect(row[2]?.style).toEqual({ bold: true });
  expect(row.map((r) => r.text).join('')).toBe(result.text.split('\n')[0]);
});

it('retains the first authored space’s emphasis when wrapping collapses a title gap', async () => {
  const source = readFileSync(new URL('./fixtures/title-spaces.mmd', import.meta.url), 'utf8');
  const options = { format: 'ascii', ascii: { maxWidth: 10 } } as const;
  const plain = await api.render('m', source, options);
  const wrapped = api.renderSync(source, { ...options, styled: true });
  const spans = (row: (typeof wrapped.styledRows)[number]) =>
    row.map((run) => [run.text, run.style]);
  expect(wrapped.text).toBe('Alpha Beta\nGamma\nAlpha Beta\nGamma\nAlpha Beta\nGamma\nroot');
  expect(wrapped.text).toBe(plain.text);
  const bold = { bold: true },
    italic = { italic: true };
  const nextLine = [['Gamma', undefined]];
  expect(wrapped.styledRows.slice(0, -1).map(spans)).toEqual([
    [['Alpha Beta', bold]],
    nextLine,
    [['Alpha Beta', italic]],
    nextLine,
    [
      ['Alpha ', bold],
      ['Beta', italic],
    ],
    nextLine,
  ]);
  const unwrapped = await api.render('m', source, { format: 'ascii', styled: true });
  expect(spans(unwrapped.styledRows[0]!)).toEqual([
    ['Alpha Beta', bold],
    [' Gamma', undefined],
  ]);
  expect(spans(unwrapped.styledRows[1]!)).toEqual([
    ['Alpha\u00a0\u00a0Beta', italic],
    [' Gamma', undefined],
  ]);
  expect(spans(unwrapped.styledRows[2]!)).toEqual([
    ['Alpha\u2003', bold],
    ['\u00a0Beta', italic],
    [' Gamma', undefined],
  ]);
});
