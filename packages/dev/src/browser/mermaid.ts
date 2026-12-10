/**
 * The dev build of mermaid, served at `/mermaid.esm.mjs`: the public `mermaid` package plus
 * every first-party browser plugin (`@mermaid-js/plugin-interactions`,
 * `@mermaid-js/plugin-html-labels`, and `plugins.ts`'s math, icons, hand-drawn, ELK, TALA,
 * tidy-tree) and lazy CDN Iconify packs (`./icon-packs.ts`), bundled from workspace TypeScript
 * sources as ESM and rebuilt on every source change. It splits as production does: diagram types
 * and the ELK engine (elkjs) are chunks, loaded when a render first needs them. Set an instance up
 * with `setUpDevMermaid(createMermaid())`.
 *
 * It also tells the Dev Explorer what this build supports, so its selectors offer nothing
 * else: `devThemes` (the shipped themes plus `auto`) and `devLayouts` (the built-in engine, the
 * `grid` engine, plus every loader in `devLayoutLoaders`). Register a new layout engine here.
 *
 * The server builds it with `__MERMAID_BENCH__` = true, so `@mermaid-js/core/timing` is on: the
 * Profile tab installs a clock with `installStageClock` and reads per-stage times. One bundle
 * holds one copy of core, so that clock is the one the pipeline reads.
 */
import { THEME_NAMES } from '@mermaid-js/core/theme';
import { htmlLabels } from '@mermaid-js/plugin-html-labels';
import { interactions } from '@mermaid-js/plugin-interactions';
import type { Mermaid } from 'mermaid';
import { devLayoutLoaders, registerDevPlugins } from '../plugins.ts';
import { explorerIconPacks } from './icon-packs.ts';

export * from 'mermaid';
export { default } from 'mermaid';
export { htmlLabels, interactions };
export { devLayoutLoaders };
export { installStageClock, STAGE_TIMING } from '@mermaid-js/core/timing';
export type { Stage, StageClock } from '@mermaid-js/core/timing';

/**
 * Registers what every explorer instance renders with: interactions, HTML labels, the e2e
 * page's layouts and extensions (`plugins.ts`), and the explorer's lazy CDN icon packs (with
 * static fallbacks). Resolves when the extensions are active.
 */
export async function setUpDevMermaid(instance: Mermaid): Promise<void> {
  await registerDevPlugins(instance, [interactions, htmlLabels]);
  instance.registerIconPacks(explorerIconPacks);
}

/** The `theme` values this build ships, plus `auto`. */
export const devThemes: readonly string[] = [...THEME_NAMES, 'auto'];

/**
 * The `layout` values this build renders with: `layered` and `grid` (core's; `mermaid` loads
 * `grid` itself, D879) and the registered ones.
 */
export const devLayouts: readonly string[] = [
  'layered',
  'grid',
  ...devLayoutLoaders.map((l) => l.name),
];
