// Type-checks the published .d.ts files of `@mermaid-js/mermaid-base` without `mermaid`.
import { flowchart } from '@mermaid-js/diagram-flowchart';
import {
  createMermaid,
  MermaidError,
  type RenderResult,
  type SlimOptions,
} from '@mermaid-js/mermaid-base';

const options: SlimOptions = { diagrams: [flowchart] };
export const rendered: Promise<RenderResult> = createMermaid(options).render(
  'a',
  'flowchart LR\n  A --> B'
);
export const isUnsupported = (e: unknown): boolean =>
  e instanceof MermaidError && e.code === 'UNSUPPORTED_DIAGRAM';
