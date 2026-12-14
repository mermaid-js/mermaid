import { describe, expect, it } from 'vitest';
import { formatKb, loadBundleSizes } from './bundleSizesLoader.js';

describe('loadBundleSizes', () => {
  it('measures all optional plugin and layout packages with real gzipped sizes', async () => {
    const sizes = await loadBundleSizes();

    for (const id of [
      'icons',
      'math',
      'hand-drawn',
      'interactions',
      'html-labels',
      'layout-elk',
      'layout-grid',
      'layout-tidy-tree',
    ]) {
      expect(sizes[id], `missing size for ${id}`).toBeDefined();
      expect(sizes[id]!.entryBytes).toBeGreaterThan(0);
      expect(sizes[id]!.sizeHint).toMatch(/^\+\d+(?:\.\d)? kB gz/);
    }

    expect(sizes.math!.lazyBytes).toBeGreaterThan(0);
    expect(sizes.math!.sizeHint).toContain('(lazy)');
    expect(sizes['layout-elk']!.lazyBytes).toBeGreaterThan(0);
    expect(sizes['layout-elk']!.sizeHint).toContain('(lazy)');
  });

  it('formats byte counts cleanly', () => {
    expect(formatKb(5120)).toBe('5.0 kB');
    expect(formatKb(451584)).toBe('441 kB');
  });
});
