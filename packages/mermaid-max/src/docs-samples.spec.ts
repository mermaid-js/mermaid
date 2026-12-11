/**
 * Executes the documented `@mermaid-js/mermaid-max` code samples against the live package
 * (mermaid-js/mermaid-v13#1723, D909–D913).
 */
import { describe, expect, it } from 'vitest';
import elkLayouts from '@mermaid-js/layout-elk';
import gridLayouts from '@mermaid-js/layout-grid';
import tidyTreeLayouts from '@mermaid-js/layout-tidy-tree';
import { createMermaid as createPlainMermaid } from 'mermaid';
import { createMermaid } from './index.ts';

describe('documented code samples: @mermaid-js/mermaid-max (#1723)', () => {
  it('runs the mermaid-max async render() samples for math, handDrawn, elk, grid and tidy-tree', async () => {
    const mermaid = createMermaid();
    expect(mermaid.startOnLoad).toBe(false);

    const mathRes = await mermaid.render('max-math', 'flowchart LR\n  A[$$E=mc^2$$] --> B');
    expect(mathRes.svg).toContain('<svg');
    expect(mathRes.warnings).toEqual([]);

    const handRes = await mermaid.render(
      'max-hand',
      '---\nconfig:\n  look: handDrawn\n---\nflowchart LR\n  A --> B'
    );
    expect(handRes.svg).toContain('<svg');
    expect(handRes.warnings).toEqual([]);

    const gridRes = await mermaid.render(
      'max-grid',
      '---\nconfig:\n  layout: grid\n---\nflowchart TB\n  A@{ row: 1, column: 1 } --> B@{ row: 1, column: 2 }'
    );
    expect(gridRes.svg).toContain('<svg');
    expect(gridRes.warnings).toEqual([]);

    const elkRes = await mermaid.render(
      'max-elk',
      '---\nconfig:\n  layout: elk\n---\nflowchart TD\n  A --> B'
    );
    expect(elkRes.svg).toContain('<svg');
    expect(elkRes.warnings).toEqual([]);

    const tidyRes = await mermaid.render(
      'max-tidy',
      '---\nconfig:\n  layout: tidy-tree\n---\nmindmap\n  root((Root))\n    A\n    B'
    );
    expect(tidyRes.svg).toContain('<svg');
    expect(tidyRes.warnings).toEqual([]);
  });

  it('runs prepare() + renderSync() and preload() + renderSync() on @mermaid-js/mermaid-max', async () => {
    const mermaid = createMermaid();

    const gridText =
      '---\nconfig:\n  layout: grid\n---\nflowchart TB\n  A@{ row: 1, column: 1 } --> B@{ row: 1, column: 2 }';
    await mermaid.prepare(gridText);
    const prepared = mermaid.renderSync(gridText, { id: 'max-prepared' });
    expect(prepared.svg).toContain('<svg');
    expect(prepared.warnings).toEqual([]);

    await mermaid.preload({ types: ['flowchart'], layouts: ['grid'], math: true });
    const preloaded = mermaid.renderSync('flowchart LR\n  A[$$x^2$$] --> B', {
      id: 'max-preloaded',
    });
    expect(preloaded.svg).toContain('<svg');
    expect(preloaded.warnings).toEqual([]);
  });

  it('runs the HTML labels opt-in sample on @mermaid-js/mermaid-max (D910)', async () => {
    const mermaid = createMermaid();
    const htmlDiagram = 'flowchart LR\n  A["<span style=\'color:red\'>Styled</span>"] --> B';

    // Default: HTML labels are off, so labels draw as SVG text and non-SVG tags warn.
    const defaultPrepared = await mermaid.prepare(htmlDiagram);
    expect((defaultPrepared.config as { html?: { labels?: boolean } }).html?.labels).toBe(false);
    const defaultRes = mermaid.renderSync(htmlDiagram, { id: 'max-html-off' });
    expect(defaultRes.svg).not.toContain('<foreignObject');
    expect(defaultRes.warnings.map((w) => w.code)).toContain('HTML_NOT_RENDERED');

    // Opt in via initialize({ htmlLabels: true }).
    mermaid.initialize({ htmlLabels: true } as never);
    const enabledPrepared = await mermaid.prepare(htmlDiagram);
    expect((enabledPrepared.config as { html?: { labels?: boolean } }).html?.labels).toBe(true);
    const enabledRes = mermaid.renderSync(htmlDiagram, { id: 'max-html-on' });
    expect(enabledRes.svg).toContain('<svg');
  });

  it('runs the explicit layout registration samples from usage.md and layouts.md', async () => {
    const mermaid = createPlainMermaid();
    mermaid.registerLayoutLoaders([...elkLayouts, ...gridLayouts, ...tidyTreeLayouts]);

    const elkRes = await mermaid.render(
      'diagram-elk',
      '---\nconfig:\n  layout: elk\n---\nflowchart TD\n  A --> B'
    );
    expect(elkRes.svg).toContain('<svg');
    expect(elkRes.warnings).toEqual([]);

    const gridRes = await mermaid.render(
      'diagram-grid',
      '---\nconfig:\n  layout: grid\n---\nflowchart TB\n  A@{ row: 1, column: 1 } --> B@{ row: 1, column: 2 }'
    );
    expect(gridRes.svg).toContain('<svg');
    expect(gridRes.warnings).toEqual([]);

    const tidyRes = await mermaid.render(
      'diagram-tidy',
      '---\nconfig:\n  layout: tidy-tree\n---\nmindmap\n  root((Root))\n    A\n    B'
    );
    expect(tidyRes.svg).toContain('<svg');
    expect(tidyRes.warnings).toEqual([]);
  });
});
