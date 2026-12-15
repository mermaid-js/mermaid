import { expect, it } from 'vitest';
import { importDiagram } from './cdn-base.ts';

it('lets the diagram resolve its own dependencies when an entry has stale chunk names', async () => {
  const url = new URL('./layered.ts', import.meta.url).href;
  await expect(importDiagram(url, ['missing-chunk.mjs'])).resolves.toHaveProperty('layered');
});

it('still rejects when the diagram itself fails to load', async () => {
  const url = new URL('missing-diagram.mjs', new URL('./layered.ts', import.meta.url)).href;
  await expect(importDiagram(url, ['layered.ts'])).rejects.toThrow();
});
