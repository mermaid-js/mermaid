/**
 * `@mermaid-js/layout-grid`: the Grid layout for Mermaid v13 (`layout: grid`),
 * deterministic row and column placement with orthogonal edge routing.
 *
 * ```ts
 * import gridLayouts from '@mermaid-js/layout-grid';
 * mermaid.registerLayoutLoaders(gridLayouts);
 * ```
 *
 * The loader imports the layout engine lazily on first use. Installing or registering the package
 * changes no default layout: only diagrams that name `layout: grid` use it.
 */
import type { ConfigFragment } from '@mermaid-js/core/config';
import type { LayoutEngine } from '@mermaid-js/core/layout';
import { configFragment } from './generated/config-fragment.ts';

/** A layout name and its engine, loaded on first use (`mermaid`'s `LayoutLoader`). */
export interface GridLayoutLoader {
  readonly name: string;
  loader(): Promise<LayoutEngine>;
  /** The `grid` config section (D153). */
  readonly config: ConfigFragment;
}

const gridLayouts: readonly GridLayoutLoader[] = [
  {
    name: 'grid',
    config: configFragment,
    loader: async () => (await import('./engine.ts')).grid,
  },
];

export default gridLayouts;
