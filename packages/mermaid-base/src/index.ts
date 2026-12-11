/**
 * `@mermaid-js/mermaid-base` (D909, D587): the `mermaid` API without first-party diagram loaders.
 * Only the diagrams passed to `createMermaid`, as plugin objects or as loaders, can render, so a
 * bundle holds only those. Every v12 type is still detected, in v12 order (ADR-6); a type that
 * was not passed rejects with `UNSUPPORTED_DIAGRAM`. There is no default instance and nothing
 * runs on page load: call `run()` on your instance.
 */
import type { Mermaid } from './api.ts';
import type { FirstPartyDiagramId } from './generated/detectors.gen.ts';
import { createSlim, type DiagramLoader, type DiagramsById, type SlimOptions } from './slim.ts';
import { VERSION } from './version.ts';

export * from './exports.ts';
export type { DiagramLoader, DiagramsById, FirstPartyDiagramId, SlimOptions };

/** A new `mermaid` API object that renders only `options.diagrams`. */
export function createMermaid(options?: SlimOptions): Mermaid {
  return createSlim(options, VERSION);
}
