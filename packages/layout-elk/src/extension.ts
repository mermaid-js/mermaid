/**
 * Shared ELK extension and lazy-load handle for `./index.ts` and `./plugin.ts` (D171, D174, D177).
 */
import type { ExtensionPlugin } from '@mermaid-js/core';
import type { LayoutEngine } from '@mermaid-js/core/layout';
import type * as Engine from './adapter.ts';
import type { ElkAlgorithm } from './adapter.ts';

/** The engine module, once a loader has imported it (the hooks below wait for it). */
// Kept module state, lazy-load handle: the engine module once a loader has imported it.
let engine: typeof Engine | undefined;

/** Imports the ELK adapter on first use and returns the layout engine for `algorithm`. */
export async function loadElkEngine(algorithm: ElkAlgorithm): Promise<LayoutEngine> {
  engine = await import('./adapter.ts');
  return engine.elkEngine(algorithm);
}

/**
 * The package's extension (`id: layout-elk`), on every loader: `mermaid` runs it only on renders
 * laid out with one of the ELK layout names. It has no `postRender`, so every render keeps the
 * stream writer.
 */
export const elkExtension: ExtensionPlugin = {
  id: 'layout-elk',
  postLayout(laidOut, ctx) {
    if (engine) for (const n of engine.takeNotes(ctx.config)) ctx.warn(n);
    return laidOut;
  },
};
