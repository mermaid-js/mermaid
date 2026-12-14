// Type-checks the published .d.ts files of `@mermaid-js/mermaid-max` and `@mermaid-js/layout-grid`.
import gridLayouts, { type GridLayoutLoader } from '@mermaid-js/layout-grid';
import max, { createMermaid, type RenderResult } from '@mermaid-js/mermaid-max';

export const rendered: Promise<RenderResult> = max.render('a', 'flowchart LR\n  A --> B');
export const loaders: readonly GridLayoutLoader[] = gridLayouts;
export const instance = createMermaid();
