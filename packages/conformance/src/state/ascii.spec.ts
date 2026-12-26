import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import type { CompleteStateLayout } from '@mermaid-js/diagram-state/testing';
import { cellRect } from '@mermaid-js/shared/ascii';
import { createMermaid } from 'mermaid';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';
import { REPO_ROOT } from '../corpus.ts';
const api = createMermaid();
const concurrent = readFileSync(new URL('./fixtures/concurrent-exit.mmd', import.meta.url), 'utf8');

const fixture = (name: string) =>
  readFileSync(join(REPO_ROOT, 'e2e/diagrams/state-diagram-v2', name + '.mmd'), 'utf8');

it.each(['ascii', 'unicode'] as const)(
  'pins the three concurrent regions in %s',
  async (charset) => {
    const result = await api.render('s', fixture('nightly-check/should-align-dividers-correctly'), {
      format: 'ascii',
      ascii: { charset },
    });
    await expect(result.text + '\n').toMatchFileSnapshot(
      './__snapshots__/ascii/concurrent-regions.' + charset + '.txt'
    );
  }
);

it('places both starts in their regions and draws the labelled exit out of Active', async () => {
  for (const src of [concurrent, concurrent.replace('stateDiagram-v2', 'stateDiagram')]) {
    const { text, styledRows } = await api.render('s', src, { format: 'ascii', styled: true });
    expect(
      styledRows
        .flat()
        .filter((r) => r.text.includes('●'))
        .map((r) => r.role)
    ).toEqual(['label', 'label']);
    const rows = text.split('\n');
    expect(rows[0]).toContain('Active');
    const start = rows.find((row) => row.includes('●'))!.split('┆');
    expect(start.map((region) => region.includes('●'))).toEqual([true, true]);
    const states = rows.find((row) => row.includes('Watch'))!.split('┆');
    expect(states[0]).toContain('Watch');
    expect(states[1]).toContain('Listen');
    const bottom = rows.findIndex((row) => row.startsWith('└'));
    const exit = rows[bottom]!.indexOf('┬');
    expect(exit).toBeGreaterThan(0);
    expect(rows.slice(bottom + 1, bottom + 6).map((row) => row[exit])).toEqual([
      '│',
      '│',
      't',
      '│',
      '▼',
    ]);
    expect(rows[bottom + 3]).toContain('stop');
    expect(rows[bottom + 7]!.trim()).toBe('│ Idle │');
  }
});

it('keeps the composite transition separate from the route that crosses both frames', async () => {
  const { text } = await api.render(
    's',
    fixture(
      'pr-check/v2-handle-transition-from-one-state-in-a-composite-state-to-a-composite-state'
    ),
    { format: 'ascii' }
  );
  const rows = text.split('\n');
  const endS1 = rows.findIndex((row) => row.startsWith('└'));
  const composite = rows[endS1]!.indexOf('┬');
  const cross = rows[endS1]!.indexOf('┼');
  expect(cross).toBeGreaterThan(composite);
  expect(rows[endS1 + 1]![cross]).toBe('│');
  const startS2 = rows.findIndex((row) => row.includes(' S2 '));
  expect(rows[startS2 - 1]![composite]).toBe('▼');
  const child = rows[startS2]!.indexOf('┼');
  expect(rows[startS2 + 3]![child]).toBe('▼');
  expect(rows[startS2 + 5]!.slice(child - 2, child + 2)).toBe('sub4');
});

it('distinguishes fork, join, notes and returning transitions', async () => {
  const draw = async (path: string) =>
    (await api.render('s', fixture(path), { format: 'ascii' })).text;
  const fork = await draw('baseline/states/fork-join');
  expect(fork).toContain('fork split');
  expect(fork).toContain('join merge');
  expect(await draw('baseline/states/choice')).toMatch(/choice \w+/u);
  const loops = await draw('baseline/transitions/two-self-loops');
  for (const label of ['poll', 'resume']) {
    const rows = loops.split('\n');
    expect(rows[rows.findIndex((row) => row.endsWith(label)) + 1]).toContain('◄─┘');
  }
  expect(await draw('baseline/notes/sides')).toContain('A one-line note');
});

it('preserves wide labels with a narrow width warning', async () => {
  const out = await api.render('s', fixture('baseline/text/unicode'), {
    format: 'ascii',
    ascii: { charset: 'ascii', maxWidth: 6 },
  });
  for (const label of ['待機', '処理中', '開始', 'Café ☕']) expect(out.text).toContain(label);
  expect(out.warnings.map((w) => w.code)).toContain('ASCII_TOO_WIDE');
});

it('translates nested child runs into the parent frame', async () => {
  const src = fixture('baseline/embedded/flowchart-nested');
  const out = await api.render('s', src, { format: 'ascii', styled: true });
  expect(out.styledRows.map((r) => r.map((s) => s.text).join('')).join('\n')).toBe(out.text);
  for (const label of ['Submit', 'Queued', 'Live'])
    expect(out.styledRows.flat().some((r) => r.role === 'label' && r.text.includes(label))).toBe(
      true
    );
});

for (const directory of ['state-diagram', 'state-diagram-v2']) {
  textFixtureProperties(directory, (_source, result, charset, capture) => {
    // The state-v2 corpus includes an info diagram as a front-matter smoke fixture.
    if (result.diagramType === 'info') {
      expect(result.text).toMatch(/\d+\.\d+\.\d+/u);
      return;
    }
    const l = capture.layout as CompleteStateLayout;
    const { state } = l;
    const labels = [
      ...state.groups.map((g) => g.label),
      ...state.edges.map((e) => e.label),
      ...state.nodes.flatMap((n) => [n.label, n.rows, n.fold?.label]),
    ];
    for (const label of labels) {
      for (const runs of label?.lines ?? []) {
        const raw = runs
          .map((r) => r.text)
          .join('')
          .trimEnd();
        const text = charset === 'ascii' && label?.left ? raw.replace(/^(\s*)[•◦]/u, '$1-') : raw;
        expect(result.text).toContain(text);
      }
    }
    for (const node of state.nodes) {
      const box = cellRect(l.nodes.get(node.id)!);
      expect(box.width).toBeGreaterThanOrEqual(node.label.width);
      if (!node.parent) continue;
      const frame = cellRect(l.groups.get(node.parent)!);
      expect(box.x).toBeGreaterThanOrEqual(frame.x);
      expect(box.y).toBeGreaterThanOrEqual(frame.y);
      expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width);
      expect(box.y + box.height).toBeLessThanOrEqual(frame.y + frame.height);
    }
    for (const edge of state.edges) {
      const placed = l.edges.get(edge.id)!;
      expect(placed.ports.source).toBeDefined();
      expect(placed.ports.target).toBeDefined();
    }
  });
}

it('retains a supported fill and reports just the state with an unsupported declaration', async () => {
  const src = readFileSync(new URL('./fixtures/styled-state.mmd', import.meta.url), 'utf8');
  const result = await api.render('s', src, { format: 'ascii', styled: true });
  expect(result.styledRows.flat().find((r) => r.text === 'Ready')?.style).toMatchObject({
    background: '#abc',
    foreground: '#123',
  });
  expect(result.styledRows.flat().find((r) => r.text === 'Working')?.style).toMatchObject({
    background: '#def',
  });
  const ids = result.warnings.filter((w) => w.feature === 'style').flatMap((w) => w.astIds);
  expect(ids).toContain('n:Working');
  expect(ids).not.toContain('n:Ready');
});
