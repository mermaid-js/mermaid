import type { LayoutLoader } from '@mermaid-js/mermaid-base';

/** First-party drawing parts loaded with a layout (spec #528, #651). */
export const LAYOUT_PARTS: Readonly<Record<string, LayoutLoader['loader']>> = {
  // Flowchart's lane drawing, loaded with `swimlane` so a plain flowchart never loads it (R-PERF-1).
  flowchartLanes: () => import('@mermaid-js/diagram-flowchart/lanes') as never,
};
