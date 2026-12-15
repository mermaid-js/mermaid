import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { fixture } from '../edge-label-centre.ts';

it.each([
  ['agentflow/baseline/palette/style-beats-the-palette.mmd', 'think', '#bbf7d0', '#15803d'],
  ['er-diagram/baseline/styles.mmd', 'CUSTOMER', '#ffd6d6', '#cc0000'],
  ['requirement/baseline/styles/classes-and-title.mmd', 'fast', '#ffcccc', '#cc0000'],
])(
  'preserves author fill, stroke and styled graph labels for %s',
  async (path, label, fill, stroke) => {
    const source = fixture(path),
      m = createMermaid();
    const plain = await m.render('graph', source, { format: 'ascii' });
    const rich = await m.render('graph', source, { format: 'ascii', styled: true });
    expect(rich.text).toBe(plain.text);
    const runs = rich.styledRows.flat();
    expect(runs.find((r) => r.role === 'label' && r.text.includes(label))?.style?.background).toBe(
      fill
    );
    expect(runs.some((r) => r.role === 'border' && r.style?.foreground === stroke)).toBe(true);
    expect(runs.some((r) => r.role === 'connector')).toBe(true);
    const styleWarning = (w: { code: string }) =>
      w.code === 'ASCII_DROPPED' && 'feature' in w && w.feature === 'style';
    expect(rich.warnings.find(styleWarning)).toBeDefined();
    const supported = source.replace(/,stroke-width:\d+px/g, '').replace(/font-size:\d+px,/g, '');
    const fully = await m.render('graph', supported, { format: 'ascii', styled: true });
    expect(fully.warnings.find(styleWarning)).toBeUndefined();
  }
);

it('keeps independently styled repeated labels on their own boxes', async () => {
  const text = fixture('agentflow/baseline/palette/style-beats-the-palette.mmd')
    .replace('think["think"]', 'think["Repeated"]')
    .replace('run["run"]', 'run["Repeated"]');
  const r = await createMermaid().render('repeat', text, { format: 'ascii', styled: true });
  const repeats = r.styledRows.flat().filter((run) => run.text.includes('Repeated'));
  expect(repeats).toHaveLength(2);
  expect(repeats.map((run) => run.style?.background).sort()).toEqual(['#bbf7d0', '#fde68a']);
});

it('clears connector ownership beside group titles and edge labels', async () => {
  const source = readFileSync(
    new URL('./fixtures/flowchart-label-gaps.mmd', import.meta.url),
    'utf8'
  );
  const result = await createMermaid().render('gap', source, { format: 'ascii', styled: true });
  const red = result.styledRows.flat().filter((r) => r.style?.foreground === '#ff0000');
  expect(red.some((r) => r.text.includes('►'))).toBe(true);
  expect(red.filter((r) => r.text.includes(' '))).toEqual([]);
});

it('sets the fill background and keeps the outline stroke off interior spaces', async () => {
  const source = fixture('agentflow/baseline/palette/style-beats-the-palette.mmd');
  const { styledRows } = await createMermaid().render('d', source, {
    format: 'ascii',
    styled: true,
  });
  const fill = styledRows
    .flat()
    .filter((r) => r.role === 'fill' && r.style?.background === '#bbf7d0');
  expect(fill.length).toBeGreaterThan(0);
  expect(fill.every((r) => r.style?.foreground === undefined)).toBe(true);
  expect(
    styledRows.flat().some((r) => r.role === 'border' && r.style?.foreground === '#15803d')
  ).toBe(true);
});
