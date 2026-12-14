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

it('preserves joined label clusters and reports an explicit gradient on its link', async () => {
  const src = readFileSync(new URL('./fixtures/joined-label.mmd', import.meta.url), 'utf8');
  const api = createMermaid();
  const opts = {
    format: 'ascii',
    styled: true,
    config: { sankey: { showValues: false, linkColor: 'gradient' } },
  } as const;
  const result = await api.render('joined', src, opts);
  expect(result.styledRows.flat().find((r) => r.text === 'Z')?.style?.italic).toBe(true);
  const warning = result.warnings.find((w) => 'feature' in w && w.feature === 'style');
  expect(warning?.code).toBe('ASCII_DROPPED');
  expect(warning?.astIds).toHaveLength(1);
  expect(warning?.astIds?.[0]).toMatch(/^link:.*->target$/u);
  for (const linkColor of ['source', 'target', '#112233']) {
    const painted = api.renderSync(src, {
      ...opts,
      config: { sankey: { showValues: false, linkColor } },
    });
    expect(painted.warnings).not.toContainEqual(expect.objectContaining({ feature: 'style' }));
  }
});

it('keeps an arrow cell beside a blank station in normal and compact networks', async () => {
  const src = readFileSync(new URL('./fixtures/blank-node.mmd', import.meta.url), 'utf8');
  const api = createMermaid();
  for (const ascii of [{}, { maxWidth: 6 }]) {
    const result = await api.render('blank', src, {
      format: 'ascii',
      ascii,
      config: { sankey: { showValues: false } },
    });
    expect(result.text).toContain('to');
    expect(result.text.split('►').length - 1).toBe(3);
  }
});
