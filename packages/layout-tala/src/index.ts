// Mermaid's own code, under the MIT License: see the NOTICE file.

/**
 * `@mermaid-js/layout-tala`: the TALA layout for Mermaid (D783), a port of D2's TALA engine.
 * The default export is a `LayoutLoader[]`, as `@mermaid-js/layout-elk`'s is:
 *
 * ```ts
 * import talaLayouts from '@mermaid-js/layout-tala';
 * mermaid.registerLayoutLoaders(talaLayouts);
 * ```
 *
 * The loader imports the engine on first use. Installing the package changes no default: TALA
 * lays out only a diagram that names it (`layout: tala`).
 *
 * The loader carries the package's config fragment (the `tala` section, D153) and its
 * extension, whose `postLayout` turns what the engine noted into warnings. Both are small and
 * do nothing until the engine has laid a diagram out.
 */
import type { ExtensionPlugin } from '@mermaid-js/core';
import type { ConfigFragment } from '@mermaid-js/core/config';
import type { LayoutEngine } from '@mermaid-js/core/layout';
import { takeNotes } from './adapter/notes.ts';
import { configFragment } from './generated/config-fragment.ts';

/** A layout name and its engine, loaded on first use (`mermaid`'s `LayoutLoader`). */
export interface TalaLayoutLoader {
  readonly kind: 'layout';
  readonly name: string;
  loader(): Promise<LayoutEngine>;
  /** The `tala` config section (D153). */
  readonly config: ConfigFragment;
  /** The package's hooks. */
  readonly extension: ExtensionPlugin;
  /** What the engine honours: a pinned node keeps its place (D784, D775). */
  readonly supports: readonly 'pin'[];
}

/**
 * The package's extension (`id: layout-tala`): `mermaid` runs it only on renders laid out with
 * `tala`. It has no `postRender`, so every render keeps the stream writer.
 */
export const talaExtension: ExtensionPlugin = {
  id: 'layout-tala',
  postLayout(laidOut, ctx) {
    for (const n of takeNotes(ctx.config)) ctx.warn(n);
    return laidOut;
  },
};

const talaLayouts: readonly TalaLayoutLoader[] = [
  {
    kind: 'layout',
    name: 'tala',
    config: configFragment,
    extension: talaExtension,
    supports: ['pin'],
    loader: async () => (await import('./adapter/engine.ts')).talaEngine,
  },
];

export default talaLayouts;
