/**
 * Grid placement copying (D879), kept in its own leaf module with no runtime imports so both
 * `@mermaid-js/shared/layout` and `@mermaid-js/shared/layout/pin` can use it without pulling
 * graph spacing helpers into `@mermaid-js/shared/layout/pin`.
 */
import type { LayoutPlacement } from '@mermaid-js/core/layout';

const PLACEMENT_KEYS = ['row', 'column', 'horizontalAlign', 'verticalAlign'] as const;

/**
 * Copies the grid placement keys of `data` (a flowchart or agentflow `@{ … }`) onto `item`, as
 * written: the `grid` engine checks them, and every other engine ignores them (D879).
 */
export function copyPlacement(
  item: { placement?: LayoutPlacement },
  data: Readonly<Record<string, unknown>> | undefined
): void {
  if (!data) return;
  for (const key of PLACEMENT_KEYS) if (key in data) (item.placement ??= {})[key] = data[key];
}
