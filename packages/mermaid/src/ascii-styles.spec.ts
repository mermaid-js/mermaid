import { expect, it } from 'vitest';
import { createMermaid } from './index.ts';

it('maps resolved flowchart declarations to the cells they paint (D931)', async () => {
  const m = createMermaid();
  const source = 'flowchart LR\n A[漢字] --> B[End]\n style A fill:#abc,stroke:blue,color:red';
  const options = { format: 'ascii', styled: true } as const;
  const r = await m.render('drawing', source, options);
  expect(r.styledRows.map((row) => row.map((run) => run.text).join('')).join('\n')).toBe(r.text);
  const runs = r.styledRows.flat();
  expect(
    runs
      .filter((run) => run.role === 'label' && run.style?.foreground === 'red')
      .map((run) => run.text)
      .join('')
  ).toBe('漢字');
  expect(runs.some((run) => run.role === 'fill' && run.style?.background === '#abc')).toBe(true);
  expect(runs.some((run) => run.role === 'border' && run.style?.foreground === 'blue')).toBe(true);
  expect(runs.some((run) => run.role === 'connector')).toBe(true);
  expect(r.warnings.filter((w) => w.feature === 'style')).toEqual([]);
  const partial = m.render('drawing', source + ',stroke-width:3px', options);
  expect((await partial).warnings.filter((w) => w.feature === 'style')).toHaveLength(1);
});

it('translates child runs across the embedded frame and title', async () => {
  const source = `---
title: Outer
---
flowchart TB
  mermaid inner["Block"] {
    flowchart LR
      a[漢字]
      style a color:blue
  }`;
  const m = createMermaid();
  const result = await m.render('host', source, { format: 'ascii', styled: true });
  const row = result.styledRows.find((line) => line.some((run) => run.text.includes('漢')));
  expect(row?.find((run) => run.text === '漢字')).toMatchObject({
    role: 'label',
    style: { foreground: 'blue' },
  });
  expect(result.styledRows.map((line) => line.map((run) => run.text).join('')).join('\n')).toBe(
    result.text
  );
});
