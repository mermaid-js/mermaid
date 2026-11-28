import { describe, expect, it } from 'vitest';
import elkLayouts from '@mermaid-js/layout-elk';
import talaLayouts from '@mermaid-js/layout-tala';
import { devLayoutLoaders, devLayouts } from './mermaid.ts';

describe('dev build layouts', () => {
  it('registers the ELK and TALA layouts and lists them in the explorer', () => {
    const elkNames = elkLayouts.map(({ name }) => name);

    expect(devLayoutLoaders).toEqual([...elkLayouts, ...talaLayouts]);
    expect(devLayouts).toEqual(['layered', ...elkNames, 'tala']);
    expect(devLayouts).toContain('elk.stress');
    expect(devLayouts).toContain('elk.radial');
  });
});
