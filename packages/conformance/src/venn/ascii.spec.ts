import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import type { VennModel, VennLayout } from '@mermaid-js/diagram-venn/testing';
import { cells, sourceLabel } from '../ascii/chart-checks.ts';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';
const fixture = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
textFixtureProperties('venn', (_source, result, charset, laid, prepared) => {
  const model = prepared.parse.model as VennModel,
    layout = laid.layout as VennLayout;
  const lines = result.text.split('\n');
  const header = lines.findIndex((s) => s.startsWith('Region'));
  if (!model.subsets.length && !model.textNodes.length) return;
  expect(header).toBeGreaterThanOrEqual(0);
  const declared = [
    ...new Set(model.subsets.filter((s) => s.sets.length === 1).map((s) => s.sets[0]!)),
  ];
  const withSize = lines
    .slice(header + 1)
    .filter((s) => / {2}[-+\d.]+(?:e[+-]?\d+)?(?: \(default\))?(?: {2}|$)/i.test(s));
  const observed: { members: readonly string[]; row: string; label: string }[] = [];
  let next = header + 1;
  for (const entry of model.subsets) {
    const raw = entry.label ?? entry.sets.join(' + ');
    const label =
      sourceLabel(entry.markdown ? raw.slice(1, -1) : raw, entry.markdown, prepared)[0] ?? '';
    const row = lines.findIndex((s, i) => i >= next && s.startsWith(label) && withSize.includes(s));
    expect(row).toBeGreaterThanOrEqual(next);
    const area = layout.areas.find((a) => a.ast === entry.ast);
    const amount =
      area?.size ?? (Number.isFinite(entry.size * entry.size) ? Math.max(0, entry.size) : 0);
    expect(lines[row]).toContain(
      entry.defaultSize ? Number(amount.toPrecision(4)) + ' (default)' : String(amount)
    );
    observed.push({ members: entry.sets, row: lines[row]!, label });
    next = row + 1;
  }
  const mark = charset === 'ascii' ? 'x' : '●';
  const columns = new Map<string, number>();
  for (const id of declared) {
    const only = observed.find((o) => o.members.length === 1 && o.members[0] === id)!;
    const cell = cells(only.row).findIndex((c, i) => i >= cells(only.label).length && c === mark);
    expect(cell, id).toBeGreaterThanOrEqual(0);
    columns.set(id, cell);
  }
  expect(new Set(columns.values()).size).toBe(declared.length);
  for (const o of observed) {
    const content = cells(o.row);
    for (const [id, col] of columns) expect(content[col] === mark, id).toBe(o.members.includes(id));
  }
  for (const n of model.textNodes) {
    const raw = n.label ?? n.id;
    for (const text of sourceLabel(n.markdown ? raw.slice(1, -1) : raw, n.markdown, prepared))
      expect(result.text).toContain(text);
  }
});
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
  expect(r.styledRows[1]?.find((run) => run.series === 0 && run.text === 'x')?.style).toEqual({
    background: '#cc5700',
  });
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

it('reports just the union stroke and retains its fill and the singleton stroke', async () => {
  const { warnings, styledRows } = await createMermaid().render(
    'v',
    fixture('./fixtures/union-stroke.mmd'),
    { format: 'ascii', styled: true }
  );
  expect(warnings).toContainEqual(
    expect.objectContaining({ code: 'ASCII_DROPPED', feature: 'style', astIds: ['style:2'] })
  );
  expect(styledRows.flat().some((r) => r.style?.background === '#abcdef')).toBe(true);
  expect(styledRows.flat().some((r) => r.style?.foreground === '#176abc')).toBe(true);
});

it('reports author palette and style sources together in plain text', async () => {
  const { warnings } = await createMermaid().render('v', fixture('./fixtures/three.mmd'), {
    format: 'ascii',
    config: { themeVariables: { venn1: '#abcdef' } },
  });
  expect(warnings).toContainEqual(
    expect.objectContaining({
      code: 'ASCII_DROPPED',
      feature: 'style',
      astIds: ['style:1', 'set:A'],
    })
  );
});
