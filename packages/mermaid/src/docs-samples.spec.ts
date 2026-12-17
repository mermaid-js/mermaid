/**
 * Verifies the distribution-tier docs and executes every documented code sample for
 * `mermaid` and `@mermaid-js/mermaid-base` against the workspace packages
 * (mermaid-js/mermaid-v13#1723, D910–D915).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { flowchart } from '@mermaid-js/diagram-flowchart';
import { createMermaid as createBaseMermaid, MermaidError } from '@mermaid-js/mermaid-base';
import { createMermaid } from './index.ts';

const REPO_ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const readDoc = (relPath: string): string => readFileSync(join(REPO_ROOT, relPath), 'utf8');

describe('distribution tier documentation pages (#1723)', () => {
  it('documents the packages page with the three tiers, compose-from-base recipe and CDN entries', () => {
    const packagesDoc = readDoc('packages/docs/config/packages.md');
    expect(packagesDoc).toContain('@mermaid-js/mermaid-base');
    expect(packagesDoc).toContain('@mermaid-js/mermaid-max');
    expect(packagesDoc).toContain("import mermaid from '@mermaid-js/mermaid-base'");
    expect(packagesDoc).toContain('mermaid.registerPlugins(');
    expect(packagesDoc).toContain('mermaid.esm.min.mjs');
    expect(packagesDoc).toContain('mermaid-max.esm.min.mjs');
    expect(packagesDoc).toContain('mermaid.min.js');
    expect(packagesDoc).toContain('startOnLoad');
  });

  it('updates usage.md, intro/index.md and plugins.md for the three tiers', () => {
    const usageDoc = readDoc('packages/docs/config/usage.md');
    expect(usageDoc).toContain('@mermaid-js/mermaid-base');
    expect(usageDoc).toContain('@mermaid-js/mermaid-max');
    expect(usageDoc).toContain('mermaid.render(');
    expect(usageDoc).toContain('mermaid.prepare(');
    expect(usageDoc).toContain('mermaid.preload(');
    expect(usageDoc).toContain('mermaid.renderSync(');
    expect(usageDoc).toContain('mermaid-max.esm.min.mjs');
    expect(usageDoc).not.toContain('mermaid.tiny.js');

    const introDoc = readDoc('packages/docs/intro/index.md');
    expect(introDoc).toContain('npm install mermaid');
    expect(introDoc).toContain('@mermaid-js/mermaid-base');
    expect(introDoc).toContain('@mermaid-js/mermaid-max');
    expect(introDoc).toContain('mermaid-max.esm.min.mjs');

    const pluginsDoc = readDoc('packages/docs/config/plugins.md');
    expect(pluginsDoc).toContain('@mermaid-js/layout-elk');
    expect(pluginsDoc).toContain('@mermaid-js/layout-grid');
    expect(pluginsDoc).toContain('@mermaid-js/layout-tidy-tree');
    expect(pluginsDoc).toContain('@mermaid-js/mermaid-max');
    expect(pluginsDoc).not.toContain('elk-and-the-tiny-build');
  });

  it('updates DESIGN.md §2 and §12 for the three tiers, layout-grid and five standard CDN files', () => {
    const designDoc = readDoc('v13/docs/DESIGN.md');
    expect(designDoc).toContain('@mermaid-js/mermaid-base');
    expect(designDoc).toContain('@mermaid-js/mermaid-max');
    expect(designDoc).toContain('@mermaid-js/layout-grid');
    expect(designDoc).toContain('mermaid.core.mjs');
    expect(designDoc).toContain('mermaid-max.esm.min.mjs');
    expect(designDoc).toContain('D910');
    expect(designDoc).toContain('D912');
    expect(designDoc).toContain('D913');
    expect(designDoc).toContain('D914');
    expect(designDoc).toContain('D915');
  });
});

describe('documented code samples: mermaid and @mermaid-js/mermaid-base (#1723)', () => {
  it('runs sample 1: async render()', async () => {
    const mermaid = createMermaid();
    expect(mermaid.startOnLoad).toBe(false);

    const { svg, warnings } = await mermaid.render(
      'diagram-1',
      'flowchart LR\n  A[Start] --> B[End]'
    );
    expect(svg).toContain('<svg');
    expect(svg).toContain('Start');
    expect(svg).toContain('End');
    expect(warnings).toEqual([]);
  });

  it('runs sample 2: prepare() then renderSync()', async () => {
    const mermaid = createMermaid();
    const text = 'flowchart LR\n  A[Start] --> B[End]';

    await mermaid.prepare(text);
    const { svg, warnings } = mermaid.renderSync(text, { id: 'diagram-1' });
    expect(svg).toContain('<svg');
    expect(svg).toContain('Start');
    expect(warnings).toEqual([]);
  });

  it('runs sample 3: preload() then renderSync()', async () => {
    const mermaid = createMermaid();

    await mermaid.preload({ types: ['flowchart', 'sequence'] });
    const { svg, warnings } = mermaid.renderSync('flowchart LR\n  A[Start] --> B[End]', {
      id: 'diagram-1',
    });
    expect(svg).toContain('<svg');
    expect(svg).toContain('End');
    expect(warnings).toEqual([]);

    const seq = mermaid.renderSync('sequenceDiagram\n  Alice->>Bob: Hi', { id: 'diagram-2' });
    expect(seq.svg).toContain('<svg');
    expect(seq.svg).toContain('Alice');
    expect(seq.warnings).toEqual([]);
  });

  it('runs the compose-from-base recipe with plugin object and lazy loader (D925)', async () => {
    const mermaid = createBaseMermaid();
    await mermaid.registerPlugins([
      flowchart,
      { id: 'sequence', loader: () => import('@mermaid-js/diagram-sequence') },
    ]);
    expect(mermaid.startOnLoad).toBe(false);

    const flowRes = await mermaid.render('diagram-1', 'flowchart LR\n  A --> B');
    expect(flowRes.svg).toContain('<svg');
    expect(flowRes.warnings).toEqual([]);

    const seqRes = await mermaid.render('diagram-2', 'sequenceDiagram\n  Alice->>Bob: Hi');
    expect(seqRes.svg).toContain('<svg');
    expect(seqRes.svg).toContain('Alice');
    expect(seqRes.warnings).toEqual([]);

    await expect(mermaid.render('diagram-3', 'pie\n  "A": 1\n')).rejects.toSatisfy(
      (err: unknown) => err instanceof MermaidError && err.code === 'UNSUPPORTED_DIAGRAM'
    );
  });
});
