// Type-checks the published .d.ts files of `@mermaid-js/mermaid-base` without `mermaid`.
import { flowchart } from '@mermaid-js/diagram-flowchart';
import mermaid, {
  createMermaid,
  MermaidError,
  type FirstPartyDiagramLoader,
  type RenderResult,
} from '@mermaid-js/mermaid-base';

const loader: FirstPartyDiagramLoader = {
  id: 'flowchart',
  loader: () => import('@mermaid-js/diagram-flowchart'),
};
export const ready: Promise<void> = mermaid.registerPlugins([flowchart]);
export const lazyReady: Promise<void> = createMermaid().registerPlugins([loader]);
export const rendered: Promise<RenderResult> = mermaid.render('a', 'flowchart LR\n  A --> B');
export const isUnsupported = (e: unknown): boolean =>
  e instanceof MermaidError && e.code === 'UNSUPPORTED_DIAGRAM';
