import { describe, expect, it } from 'vitest';
import elkLayouts from '@mermaid-js/layout-elk';
import talaLayouts from '@mermaid-js/layout-tala';
import { devLayoutLoaders, devLayouts } from './mermaid.ts';

describe('dev build layouts', () => {
  it('lists the grid engine, and registers the ELK and TALA layouts, in the explorer', () => {
    const elkNames = elkLayouts.map(({ name }) => name);

    expect(devLayoutLoaders).toEqual([...elkLayouts, ...talaLayouts]);
    // `grid` is core's, a lazy peer `mermaid` loads itself (D871): nothing to register.
    expect(devLayouts).toEqual(['layered', 'grid', ...elkNames, 'tala']);
    expect(devLayouts).toContain('elk.stress');
    expect(devLayouts).toContain('elk.radial');
  });
});
