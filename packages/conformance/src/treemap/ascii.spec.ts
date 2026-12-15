import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { treemapValueFormat, type TreemapLayout } from '@mermaid-js/diagram-treemap/testing';
import { sourceLabel, tileBox } from '../ascii/chart-checks.ts';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';
const fixture = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
textFixtureProperties('treemap', (_source, result, charset, laid, prepared) => {
  const layout = laid.layout as TreemapLayout;
  const format = treemapValueFormat(prepared.config.treemap?.valueFormat);
  const rows = result.text.split('\n'),
    wall = charset === 'ascii' ? '|' : '│';
  const frames = new Map<string, NonNullable<ReturnType<typeof tileBox>>>();
  for (const item of [...layout.sections, ...layout.leaves]) {
    const n = item.node;
    const name =
      sourceLabel(n.markdown ? n.name.slice(1, -1) : n.name, n.markdown, prepared).join(' ') +
      (/@\d+$/.exec(n.astId)?.[0] ?? '');
    const value =
      prepared.config.treemap?.showValues !== false && item.value && Number.isFinite(item.value)
        ? '  ' + format(item.value)
        : '';
    const label = name + value;
    expect(result.text).toContain(label);
    const row = result.text.split('\n').find((s) => label && s.includes(label));
    const frame = label && tileBox(rows, label, wall);
    if (frame) {
      expect(frame.right).toBeGreaterThan(frame.x);
      frames.set(n.astId, frame);
    }
    if (!row || !label.trim()) continue;
    if (/^\d+ {2}/.test(row)) expect(row).toMatch(n.depth > 0 ? /^\d+ {2}.+ \/ / : /^\d+ {2}/);
    else expect(row).toContain(charset === 'ascii' ? '|' : '│');
  }

  for (const section of layout.sections) {
    const parent = frames.get(section.node.astId);
    if (!parent) continue;
    for (const node of section.node.children) {
      const child = frames.get(node.astId);
      if (!child) continue;
      // Different parents may use identical labels. Their precise path remains in the tile key.
      if (layout.leaves.filter((l) => l.node.name === node.name).length > 1) continue;
      expect(child.x).toBeGreaterThan(parent.x);
      expect(child.right).toBeLessThan(parent.right);
      expect(child.y).toBeGreaterThan(parent.y);
      expect(child.bottom).toBeLessThanOrEqual(parent.bottom);
    }
  }
});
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

it('keeps a combining mark across the tile and legend label style boundary', async () => {
  const api = createMermaid();
  for (const maxWidth of [48, 4]) {
    const src = fixture('./fixtures/joined-label.mmd');
    const opts = { format: 'ascii', ascii: { maxWidth } } as const;
    const plain = await api.render('joined', src, opts);
    const rich = api.renderSync(src, { ...opts, styled: true });
    expect(plain.text).toContain('e\u0301B');
    expect(rich.styledRows.flat().find((r) => r.text === 'B')?.style?.bold).toBe(true);
    expect(rich.text).toBe(plain.text);
  }
});

it('reports a keyed tile without a drawable outline and an unused plain class definition', async () => {
  const src = fixture('./fixtures/tiny-stroke.mmd');
  const local = createMermaid();
  for (const styled of [false, true]) {
    const result = await local.render('tiny', src, { format: 'ascii', styled });
    expect(result.text).toContain('Budget / Tools');
    expect(
      result.warnings.filter((w) => w.code === 'ASCII_DROPPED' && w.feature === 'style')
    ).toEqual([
      expect.objectContaining({
        astIds: ['classDef:spare', 'node:Budget/Tools'],
      }),
    ]);
  }
});

it('budgets expanded legend paths alongside their displayed cells', async () => {
  const local = createMermaid();
  const src = fixture('./fixtures/twins.mmd');
  const opts = { format: 'ascii', ascii: { maxWidth: 4 } } as const;
  const reference = await local.render('keys', src, opts);
  expect(reference.text).toContain('Partner / 東京');
  local.initialize({ limits: { maxLayoutWork: reference.columns * reference.rows } });
  await expect(local.render('tight', src, opts)).rejects.toMatchObject({
    code: 'LIMIT',
    limit: 'maxLayoutWork',
  });
});

it('starts the tile key immediately when every tile has zero area', async () => {
  const { text } = await createMermaid().render('empty', fixture('./fixtures/all-zero.mmd'), {
    format: 'ascii',
  });
  expect(text).toBe('1  A\n2  B');
});
