import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';

const source = readFileSync(new URL('./fixtures/parallel.mmd', import.meta.url), 'utf8');

it('owns the node label, connector and exact link quantity through both public paths', async () => {
  const api = createMermaid();
  const options = {
    format: 'ascii',
    styled: true,
    config: { sankey: { linkColor: '#123456' } },
  } as const;
  const result = await api.render('style', source, options);
  const runs = result.styledRows.flat();
  expect(runs).toContainEqual(
    expect.objectContaining({
      text: 'Incoming stock',
      role: 'label',
      series: 0,
      style: { background: 'red' },
    })
  );
  for (const series of [0, 1]) {
    expect(runs).toContainEqual(
      expect.objectContaining({ text: '📦0.000125箱', role: 'label', series })
    );
    expect(
      runs.some(
        (r) => r.role === 'connector' && r.series === series && r.style?.foreground === '#123456'
      )
    ).toBe(true);
  }
  expect(result.warnings).not.toContainEqual(expect.objectContaining({ code: 'ASCII_DROPPED' }));
  const sync = api.renderSync(source, options);
  expect(sync.styledRows).toEqual(result.styledRows);
  expect(result.styledRows.map((row) => row.map((run) => run.text).join('')).join('\n')).toBe(
    result.text
  );
});

it('retains the declared link color and node fill in the narrow-width legend and reports outlines', async () => {
  const result = await createMermaid().render('key', source, {
    format: 'ascii',
    styled: true,
    ascii: { maxWidth: 10 },
    config: { sankey: { linkColor: '#123456', labelStyle: 'outlined' } },
  });
  const runs = result.styledRows.flat();
  expect(
    runs
      .filter((r) => r.role === 'label' && r.series === 1 && r.style?.foreground === '#123456')
      .map((r) => r.text)
  ).toContain('📦0.000125箱');
  expect(runs).toContainEqual(
    expect.objectContaining({
      text: 'Incoming stock',
      role: 'label',
      series: 0,
      style: { background: 'red' },
    })
  );
  expect(result.warnings.filter((w) => w.code === 'ASCII_DROPPED')).toEqual([
    expect.objectContaining({
      feature: 'style',
      astIds: ['node:Incoming stock', 'node:Warehouse balance', 'node:Stock sold'],
    }),
  ]);
});
