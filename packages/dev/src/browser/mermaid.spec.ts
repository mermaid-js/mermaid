import { describe, expect, it } from 'vitest';
import elkLayouts from '@mermaid-js/layout-elk';
import talaLayouts from '@mermaid-js/layout-tala';
import tidyTreeLayouts from '@mermaid-js/layout-tidy-tree';
import { devLayoutLoaders, devLayouts } from './mermaid.ts';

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
});
