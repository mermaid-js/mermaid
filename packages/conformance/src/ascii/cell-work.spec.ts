import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { REPO_ROOT } from '../corpus.ts';

const fixtures = [
  'architecture/nightly-check/layout-group-edge-beside-junction',
  'class-diagram/pr-check/dagre-1-should-render-a-simple-class-diagram',
  'cynefin/pr-check/should-render-a-cynefin-diagram-with-transitions',
  'eventmodeling/pr-check/with-multiple-source-relations',
  'git/baseline/config/geometry-override',
  'journey/pr-check/simple-test',
  'json/pr-check/person-tb',
  'pie/baseline/data/show-data-and-tiny-slices',
  'quadrant-chart/pr-check/should-render-without-points',
  'radar/pr-check/should-render-a-simple-radar-diagram',
  'sankey/pr-check/should-render-a-simple-example',
  'state-diagram-v2/baseline/states/simple',
  'timeline/pr-check/1-should-render-a-simple-timeline-with-no-specific-sections',
  'treemap/pr-check/1-should-render-a-basic-treemap',
  'wardley/nightly-check/render-simple',
  'usecase/pr-check/complete-hand-drawn-rendering-contract',
  'venn/pr-check/16-should-render-a-venn-diagram-with-a-3-set-union-without-explicit-pairwise-subsets',
  'xychart/nightly-check/should-render-the-simplest-possible-xy-chart',
  'zenuml/pr-check/basic-zen-uml-diagram',
];

it.each(fixtures)('applies the cell-work limit to %s', async (fixture) => {
  const source = readFileSync(join(REPO_ROOT, 'e2e/diagrams', fixture + '.mmd'), 'utf8');
  const api = createMermaid();
  const options = { format: 'ascii', styled: true } as const;
  expect((await api.render('cells', source, options)).text.length).toBeGreaterThan(1);
  api.initialize({ limits: { maxLayoutWork: 1 } });
  for (const styled of [false, true]) {
    await expect(api.render('cells', source, { ...options, styled })).rejects.toMatchObject({
      code: 'LIMIT',
      limit: 'maxLayoutWork',
    });
  }
});

it('charges the Wardley legend to the same budget as its plot', async () => {
  const src = readFileSync(
    join(REPO_ROOT, 'e2e/diagrams/wardley/nightly-check/render-simple.mmd'),
    'utf8'
  );
  const api = createMermaid();
  const opts = { format: 'ascii', ascii: { charset: 'ascii', maxWidth: 16 } } as const;
  const { text } = await api.render('reference', src, opts);
  const rows = text.split('\n');
  const plot = rows.slice(0, rows.findIndex((line) => line.startsWith('+-')) + 1);
  expect(plot.length).toBeGreaterThan(1);
  const maxLayoutWork = Math.max(...plot.map((row) => row.length)) * plot.length;
  expect(rows.slice(plot.length).every((row) => row.length < maxLayoutWork)).toBe(true);
  api.initialize({ limits: { maxLayoutWork } });
  for (const styled of [false, true]) {
    await expect(api.render('plot', src, { ...opts, styled })).rejects.toMatchObject({
      code: 'LIMIT',
      limit: 'maxLayoutWork',
    });
  }
});
