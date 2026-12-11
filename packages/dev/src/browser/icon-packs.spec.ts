import { describe, expect, it, vi } from 'vitest';
import type { IconifyJSON } from '@mermaid-js/core';
import { createExplorerIconPacks, type FetchIconPack } from './icon-packs.ts';

function loaderOf(packs: ReturnType<typeof createExplorerIconPacks>, name: string) {
  const found = packs.find((p) => p.name === name);
  if (!found || !('loader' in found)) throw new Error(`No async loader for ${name}`);
  return found.loader;
}

describe('createExplorerIconPacks', () => {
  it('merges CDN Iconify packs with static test icons when online', async () => {
    const fetchJson = vi.fn<FetchIconPack>(
      async (): Promise<IconifyJSON> => ({
        prefix: 'fa6-solid',
        icons: { user: { body: '<path d="M0 0"/>' } },
        width: 512,
        height: 512,
      })
    );
    const packs = createExplorerIconPacks(fetchJson);
    const fa = await loaderOf(packs, 'fa')();

    expect(fetchJson).toHaveBeenCalledWith(
      'https://cdn.jsdelivr.net/npm/@iconify-json/fa6-solid/icons.json'
    );
    expect(fa.prefix).toBe('fa');
    // Remote CDN icon resolves…
    expect(fa.icons.user).toBeDefined();
    // …and static e2e test icons still resolve too.
    expect(fa.icons.bell).toBeDefined();
    expect(fa.icons.book).toBeDefined();
  });

  it('falls back to the static pack when the CDN is unreachable', async () => {
    const fetchJson = vi.fn<FetchIconPack>(async (): Promise<IconifyJSON> => {
      throw new Error('offline');
    });
    const packs = createExplorerIconPacks(fetchJson);
    const fa = await loaderOf(packs, 'fa')();

    expect(fa.prefix).toBe('fa');
    expect(fa.icons.bell).toBeDefined();
  });

  it('propagates the error when a CDN-only pack is unreachable', async () => {
    const fetchJson = vi.fn<FetchIconPack>(async (): Promise<IconifyJSON> => {
      throw new Error('offline');
    });
    const packs = createExplorerIconPacks(fetchJson);

    await expect(loaderOf(packs, 'logos')()).rejects.toThrow('offline');
  });

  it('registers common Iconify prefixes alongside the static packs', () => {
    const packs = createExplorerIconPacks(async () => {
      throw new Error('unused');
    });
    const names = packs.map((p) => p.name);
    for (const expected of ['fa', 'fas', 'far', 'fab', 'logos', 'mdi', 'lucide', 'aws', 'fal']) {
      expect(names).toContain(expected);
    }
  });
});
