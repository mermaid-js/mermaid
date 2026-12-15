import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import type { ZenumlLayout } from '@mermaid-js/diagram-zenuml';
import { createMermaid } from 'mermaid';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';
import { REPO_ROOT } from '../index.ts';

const fixture = (name: string) =>
  readFileSync(join(REPO_ROOT, 'e2e/diagrams/zenuml', name + '.mmd'), 'utf8');
const api = createMermaid();

it.each(['ascii', 'unicode'] as const)(
  'connects each exception branch to its recipient in %s (D931)',
  async (charset) => {
    const result = await api.render('z', fixture('baseline/control-flow'), {
      format: 'ascii',
      ascii: { charset },
    });
    const rows = result.text.split('\n');
    const headers = rows.find((row) => row.includes('Payment') && row.includes('Session'))!;
    let previous = -1;
    for (const [section, call, recipient] of [
      ['try', 'charge(order)', 'Payment'],
      ['catch', 'logFailure()', 'Audit'],
      ['finally', 'close()', 'Session'],
    ] as const) {
      const start = rows.findIndex((row) => row.includes(section));
      const label = rows.findIndex((row) => row.includes(call));
      expect(start).toBeGreaterThan(previous);
      expect(label).toBeGreaterThan(start);
      const arrow = rows[label + 2]!;
      const head = arrow.search(/[>►▶→]/u);
      const x = headers.indexOf(recipient);
      expect(head).toBeGreaterThanOrEqual(x - 1);
      expect(head).toBeLessThan(x + recipient.length);
      previous = label;
    }
  }
);

textFixtureProperties('zenuml', (_source, result, _charset, capture) => {
  const layout = capture.layout as ZenumlLayout;
  const labels = [
    ...layout.messages,
    ...layout.participants,
    ...layout.comments,
    ...layout.refs,
    ...layout.dividers,
    ...layout.groups,
  ];
  for (const item of labels) {
    for (const line of item.labelBox?.lines ?? []) {
      const text = line.map((r) => r.text).join('');
      expect(result.text).toContain(text);
    }
  }
});

it.each(['ascii', 'unicode'] as const)(
  'numbers nested calls by default and preserves the unnumbered drawing in %s',
  async (charset) => {
    const source = fixture('pr-check/basic-zen-uml-diagram');
    const options = { format: 'ascii', ascii: { charset } } as const;
    const numbered = await api.render('z', source, options);
    for (const label of ['1. method()', '2. method()', '3. selfCall()', '4. X']) {
      expect(numbered.text).toContain(label);
    }
    const { text } = await api.render('z', source, {
      ...options,
      config: { zenuml: { showSequenceNumbers: false } },
    });
    await expect(text + '\n').toMatchFileSnapshot(
      './__snapshots__/ascii/nested.' + charset + '.txt'
    );
  }
);

it('carries group and participant colors and warns for the remaining markup', async () => {
  const source = readFileSync(new URL('./fixtures/colored.mmd', import.meta.url), 'utf8');
  const plain = await api.render('z', source, { format: 'ascii' });
  const out = await api.render('z', source, { format: 'ascii', styled: true });
  expect(out.styledRows.map((r) => r.map((s) => s.text).join('')).join('\n')).toBe(plain.text);
  for (const result of [plain, out]) {
    expect(result.warnings.filter((w) => w.feature === 'accessibility')).toMatchObject([
      { code: 'ASCII_DROPPED', astIds: ['st:1', 'st:2'] },
    ]);
  }
  const runs = out.styledRows.flat();
  expect(runs).toContainEqual(
    expect.objectContaining({ role: 'label', text: '👩‍🔬界', style: { background: '#ffccaa' } })
  );
  expect(runs.some((r) => r.role === 'fill' && r.style?.background === '#ffeecc')).toBe(true);
  expect(runs.some((r) => r.role === 'label' && r.text === 'depart' && r.style?.bold)).toBe(true);
  expect(runs.some((r) => r.role === 'connector' && r.text.includes(')'))).toBe(true);
  expect(plain.warnings.some((w) => w.feature === 'style')).toBe(true);
  expect(out.warnings.filter((w) => w.feature === 'style')).toEqual([]);
  expect(out.warnings.filter((w) => w.feature === 'emphasis').map((w) => w.astIds)).toEqual([
    ['m:B>A'],
  ]);
});

it('compacts the participant columns before reporting a narrow width, preserving caller labels', async () => {
  const source = fixture('baseline/participants-and-messages');
  const plain = await api.render('z', source, { format: 'ascii' });
  const narrow = await api.render('z', source, { format: 'ascii', ascii: { maxWidth: 12 } });
  expect(narrow.columns).toBeLessThan(plain.columns);
  expect(narrow.warnings).toContainEqual(expect.objectContaining({ code: 'ASCII_TOO_WIDE' }));
  for (const label of [
    'Web User',
    'API Gateway',
    'OrderService',
    'Orders DB',
    'POST /orders',
    'Backend',
  ])
    expect(narrow.text).toContain(label);
});

it('keeps an empty ZenUML diagram empty in prepared sync renders', async () => {
  const limited = createMermaid();
  limited.initialize({ limits: { maxLayoutWork: 1 } });
  const source = 'zenuml\n';
  const options = { format: 'ascii', styled: true } as const;
  expect(limited.supportsFormat('zenuml', 'ascii')).toBe(true);
  await limited.prepare(source, options);
  expect(limited.renderSync(source, options)).toMatchObject({
    text: '',
    styledRows: [],
    columns: 0,
    rows: 0,
  });
});
