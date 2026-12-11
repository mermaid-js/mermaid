/**
 * `mermaid/slim`: re-exports `@mermaid-js/mermaid-base`, the `mermaid` API without first-party
 * diagram loaders. Prefer installing `@mermaid-js/mermaid-base` directly to avoid installing
 * every first-party diagram package.
 */
import type { Mermaid, SlimOptions } from '@mermaid-js/mermaid-base';
import { createSlim } from '@mermaid-js/mermaid-base/internal';
import { LAYOUT_PARTS } from './layout-parts.ts';
import { VERSION } from './version.ts';

export * from '@mermaid-js/mermaid-base';

/** A new `mermaid` API object that renders only `options.diagrams`. */
export function createMermaid(options?: SlimOptions): Mermaid {
  return createSlim(options, VERSION, LAYOUT_PARTS);
}
