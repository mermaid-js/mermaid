import { expect, it } from 'vitest';
import { cdnUrl, importDiagram, setCdnBase, setDefaultBase } from './cdn-base.ts';

it('lets a mirror supply its own dependency names (D163)', async () => {
  setDefaultBase(import.meta.url);
  const local = cdnUrl('layered.ts');
  // A list from a different build would fail if applied to this directory.
  await expect(importDiagram(local, ['missing-chunk.mjs'])).rejects.toThrow();
  try {
    setCdnBase(new URL('../', import.meta.url).href);
    const mirrored = cdnUrl('src/layered.ts');
    expect(mirrored).toBe(local);
    await expect(importDiagram(mirrored, ['missing-chunk.mjs'])).resolves.toHaveProperty('layered');
  } finally {
    setCdnBase(undefined);
  }
});
