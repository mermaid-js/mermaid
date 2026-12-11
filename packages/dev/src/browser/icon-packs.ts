// cspell:words iconify jsdelivr lucide heroicons octicon tabler
/**
 * Icon packs for the Dev Explorer: lazy CDN loaders for common Iconify collections, with the
 * static e2e packs (`../icon-packs.ts`) merged in and used as an offline fallback. `plugins.ts`
 * keeps the offline-only static packs for `e2e.html`, the theme gallery and visual baselines.
 */
import type { IconifyJSON } from '@mermaid-js/core';
import type { IconLoader } from 'mermaid';
import { iconPacks as staticIconPacks } from '../icon-packs.ts';

const ICONIFY_CDN = 'https://cdn.jsdelivr.net/npm/@iconify-json';
const FETCH_TIMEOUT_MS = 8_000;

/** Prefix → `@iconify-json/<pkg>` name on jsDelivr. */
const CDN_PACKS: Readonly<Record<string, string>> = {
  fa: 'fa6-solid',
  fas: 'fa6-solid',
  far: 'fa6-regular',
  fab: 'fa6-brands',
  'fa6-solid': 'fa6-solid',
  'fa6-regular': 'fa6-regular',
  'fa6-brands': 'fa6-brands',
  logos: 'logos',
  mdi: 'mdi',
  lucide: 'lucide',
  'material-icon-theme': 'material-icon-theme',
  'simple-icons': 'simple-icons',
  carbon: 'carbon',
  tabler: 'tabler',
  heroicons: 'heroicons',
  octicon: 'octicon',
  bi: 'bi',
};

export type FetchIconPack = (url: string) => Promise<IconifyJSON>;

async function fetchCdnPack(url: string): Promise<IconifyJSON> {
  const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status} loading ${url}`);
  return (await response.json()) as IconifyJSON;
}

const staticByName = new Map<string, IconLoader>(staticIconPacks.map((pack) => [pack.name, pack]));

async function loadStatic(entry: IconLoader): Promise<IconifyJSON> {
  return 'loader' in entry ? await entry.loader() : entry.icons;
}

/**
 * Builds the Dev Explorer's icon loaders. Each CDN-backed prefix loads lazily on first use; when
 * a static test pack shares the same prefix, its icons are preserved and serve as an offline
 * fallback.
 */
export function createExplorerIconPacks(fetchJson: FetchIconPack = fetchCdnPack): IconLoader[] {
  const packs: IconLoader[] = [];
  for (const [name, pkg] of Object.entries(CDN_PACKS)) {
    const fallback = staticByName.get(name);
    const url = `${ICONIFY_CDN}/${pkg}/icons.json`;
    packs.push({
      name,
      loader: async () => {
        try {
          const remote = await fetchJson(url);
          if (!fallback) return { ...remote, prefix: name };
          const local = await loadStatic(fallback);
          return {
            ...local,
            ...remote,
            prefix: name,
            icons: { ...local.icons, ...remote.icons },
          };
        } catch (error) {
          if (fallback) return { ...(await loadStatic(fallback)), prefix: name };
          throw error;
        }
      },
    });
  }
  for (const entry of staticIconPacks) {
    if (!(entry.name in CDN_PACKS)) packs.push(entry);
  }
  return packs;
}

export const explorerIconPacks: IconLoader[] = createExplorerIconPacks();
