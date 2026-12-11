import { describe, expect, it } from 'vitest';
import elkLayouts from '@mermaid-js/layout-elk';
import talaLayouts from '@mermaid-js/layout-tala';
import tidyTreeLayouts from '@mermaid-js/layout-tidy-tree';
import { createMermaid, devLayoutLoaders, devLayouts, setUpDevMermaid } from './mermaid.ts';

describe('dev build layouts', () => {
  it('lists the grid engine, and registers the ELK, TALA and tidy-tree layouts, in the explorer', () => {
    const elkNames = elkLayouts.map(({ name }) => name);

    expect(devLayoutLoaders).toEqual([...elkLayouts, ...talaLayouts, ...tidyTreeLayouts]);
    // `grid` is core's, a lazy peer `mermaid` loads itself (D879): nothing to register.
    expect(devLayouts).toEqual(['layered', 'grid', ...elkNames, 'tala', 'tidy-tree']);
    expect(devLayouts).toContain('elk.stress');
    expect(devLayouts).toContain('elk.radial');
    expect(devLayouts).toContain('tidy-tree');
  });

  it('registers @mermaid-js/plugin-html-labels in setUpDevMermaid without warnings', async () => {
    const instance = createMermaid();
    await setUpDevMermaid(instance);
    instance.initialize({ html: { labels: true } } as Parameters<typeof instance.initialize>[0]);
    const result = await instance.render(
      'dev-html-check',
      'flowchart LR\n  A[Alpha] --> B[Beta]\n'
    );
    expect(result.warnings).toEqual([]);
  });
});
