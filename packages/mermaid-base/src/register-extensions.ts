/**
 * Synchronous extension pre-registration (D909), for tier packages (`@mermaid-js/mermaid-max`)
 * built on `@mermaid-js/mermaid-base`: registers eager or lazy extensions and their config
 * fragments synchronously during `createMermaid()`, avoiding any microtask race before the caller
 * invokes `initialize()` or `renderSync()`.
 */
import type { Mermaid } from './api.ts';
import * as lazyBackend from './lazy.ts';
import type { RegisteredExtension } from './registry.ts';
import { sessionOf } from './seam.ts';
import { rebuildHooks } from './session.ts';

/** Synchronously registers eager or lazy extensions (and their config fragments) on `api`. */
export function registerExtensionsSync(
  api: Mermaid,
  extensions: readonly RegisteredExtension[]
): void {
  const k = sessionOf(api);
  for (const ext of extensions) k.registry.registerExtension(ext);
  const list = k.registry.extensions();
  if (!k.lazy && list.some(lazyBackend.isLazyExtension)) k.lazy = lazyBackend;
  if (k.lazy) k.lazy.rebuild(k);
  else rebuildHooks(k, list);
  k.analyser.invalidate();
}
