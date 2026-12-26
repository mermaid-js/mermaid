import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { fixture } from '../edge-label-centre.ts';

const source = fixture('block/baseline/palette/style-beats-the-palette.mmd');
const feature = (w: { code: string }, kind: string) =>
  w.code === 'ASCII_DROPPED' && 'feature' in w && w.feature === kind;

it('paints repeated labels with each block’s own declarations and measured emphasis', async () => {
  const text =
    source
      .replace('a["Fetch"]', 'a["`**同** team`"]')
      .replace('b["Validate"]', 'b["`**同** team`"]') +
    '\nstyle a fill:#eefabc,color:#3300ff\nstyle b fill:#123456,color:#00ff33\n';
  const m = createMermaid();
  const options = { format: 'ascii' } as const;
  const plain = await m.render('block', text, options);
  const rich = await m.render('block', text, { ...options, styled: true });
  expect(rich.text).toBe(plain.text);
  const marks = rich.styledRows.flat().filter((r) => r.text.includes('同'));
  expect(marks.map((r) => r.style?.foreground)).toEqual(['#3300ff', '#00ff33']);
  expect(marks.map((r) => r.style?.background)).toEqual(['#eefabc', '#123456']);
  expect(marks.every((r) => r.style?.bold)).toBe(true);
  expect(rich.styledRows.flat().find((r) => r.text.includes('Transform'))?.style?.background).toBe(
    '#ffe66d'
  );
  expect(rich.warnings.filter((w) => feature(w, 'style') || feature(w, 'emphasis'))).toEqual([]);
  expect(plain.warnings.some((w) => feature(w, 'style'))).toBe(true);
});

it('limits a partial style warning to the block and its statement', async () => {
  const text = source.replace(
    'style inner fill:#a8e6cf',
    'style inner fill:#a8e6cf,stroke-width:4px'
  );
  const result = await createMermaid().render('block', text, { format: 'ascii', styled: true });
  const warning = result.warnings.find((w) => feature(w, 'style'));
  expect(warning).toBeDefined();
  expect(warning?.astIds).toContain('style:2');
  expect(warning?.astIds).not.toContain('style:1');
});

it('keeps multiline edge emphasis on its own runs after the lines are joined', async () => {
  const text = fixture('block/baseline/edge-labels/tags.mmd').replace(
    'first line<br/>second line',
    '<b>first</b> line<br/><i>second</i> line'
  );
  const r = await createMermaid().render('edges', text, { format: 'ascii', styled: true });
  const runs = r.styledRows.flat();
  expect(runs.find((run) => run.text.includes('first'))?.style?.bold).toBe(true);
  expect(runs.find((run) => run.text.includes('second'))?.style?.italic).toBe(true);
  expect(runs.some((run) => run.role === 'connector')).toBe(true);
  expect(r.warnings.some((w) => feature(w, 'emphasis'))).toBe(false);
});

it('reports unsupported subscript formatting on each block and edge that uses it', async () => {
  const text = fixture('block/nightly-check/label-syntax.mmd');
  const r = await createMermaid().render('labels', text, { format: 'ascii', styled: true });
  expect(r.warnings.filter((w) => feature(w, 'emphasis')).map((w) => w.astIds)).toEqual([
    ['block:s4', 'block:r4', 'block:g4', 'edge:e4->f4'],
  ]);
});
