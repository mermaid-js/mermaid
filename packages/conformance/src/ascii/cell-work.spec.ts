import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { REPO_ROOT } from '../corpus.ts';

const fixtures = [
  'architecture/nightly-check/layout-group-edge-beside-junction',
  'cynefin/pr-check/should-render-a-cynefin-diagram-with-transitions',
  'eventmodeling/pr-check/with-multiple-source-relations',
  'git/baseline/config/geometry-override',
  'json/pr-check/person-tb',
  'pie/baseline/data/show-data-and-tiny-slices',
  'quadrant-chart/pr-check/should-render-without-points',
  'radar/pr-check/should-render-a-simple-radar-diagram',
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
  await expect(api.render('cells', source, options)).rejects.toMatchObject({
    code: 'LIMIT',
    limit: 'maxLayoutWork',
  });
});
