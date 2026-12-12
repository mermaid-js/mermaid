// cspell:ignore Atze Ploeg
/**
 * `@mermaid-js/layout-tidy-tree`: the Tidy Tree layout for Mermaid v13 (`layout: tidy-tree`),
 * a pure TypeScript port of Atze van der Ploeg's (2014) non-layered tidy-tree algorithm.
 *
 * ```ts
 * import tidyTreeLayouts from '@mermaid-js/layout-tidy-tree';
 * mermaid.registerLayoutLoaders(tidyTreeLayouts);
 * ```
 *
 * The loader imports the layout engine lazily on first use. Installing or registering the package
 * changes no default layout: only diagrams that name `layout: tidy-tree` use it.
 */
import type { ExtensionPlugin } from '@mermaid-js/core';
import type { ConfigFragment } from '@mermaid-js/core/config';
import type { LayoutEngine } from '@mermaid-js/core/layout';
import { configFragment } from './generated/config-fragment.ts';
import { takeNotes } from './notes.ts';

/** A layout name and its engine, loaded on first use (`mermaid`'s `LayoutLoader`). */
export interface TidyTreeLayoutLoader {
  readonly kind: 'layout';
  readonly name: string;
  loader(): Promise<LayoutEngine>;
  /** The `tidyTree` config section (D153). */
  readonly config: ConfigFragment;
  /** The package's extension hooks. */
  readonly extension: ExtensionPlugin;
}

/**
 * The package's extension (`id: layout-tidy-tree`): `mermaid` runs it only on renders laid out
 * with `tidy-tree`. It has no `postRender`, so every render keeps the stream writer.
 */
export const tidyTreeExtension: ExtensionPlugin = {
  id: 'layout-tidy-tree',
  postLayout(laidOut, ctx) {
    for (const n of takeNotes(ctx.config)) ctx.warn(n);
    return laidOut;
  },
};

const tidyTreeLayouts: readonly TidyTreeLayoutLoader[] = [
  {
    kind: 'layout',
    name: 'tidy-tree',
    config: configFragment,
    extension: tidyTreeExtension,
    loader: async () => (await import('./engine.ts')).tidyTreeEngine,
  },
];

export default tidyTreeLayouts;
