/**
 * Where a CDN build's first-party chunks load from (D163; spec #218 T6). The CDN builds rewrite
 * each lazy `import('…')` to `import(cdnUrl('chunks/<name>.mjs'))`, so every lazy load goes
 * through this module. Its state belongs to one copy of the build, never to the page: two
 * mermaid copies on a page keep their own bases.
 */
import type { InitializeConfig } from './api.ts';

let fallback: URL | undefined;

/** `value` as a directory URL: no query or hash, a trailing `/`. */
function directory(value: string | URL, against?: string): URL {
  const url = new URL(value, against);
  url.search = '';
  url.hash = '';
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url;
}

/** The default base: the directory of the ESM entry (`cdn.ts` passes its `import.meta.url`). */
export function setDefaultBase(entryUrl: string): void {
  fallback = directory(new URL('./', entryUrl));
}

/** The URL of the chunk at `path` (relative to the build's `dist/`) under the current base. */
export function cdnUrl(path: string): string {
  if (!fallback) throw new Error('mermaid: the CDN base is not set');
  return new URL(path, fallback).href;
}

/**
 * CDN builds supply the static dependencies of this diagram from the same build. Start them
 * together so the browser need not download the diagram before discovering its layout engine.
 */
export function importDiagram(url: string, dependencies: readonly string[]): Promise<unknown> {
  const diagram: Promise<unknown> = import(url);
  // A cached entry may list old hashes after a deploy. Only the diagram's own imports can
  // determine success. A failure to load one of its actual dependencies still rejects it.
  for (const path of dependencies) void import(new URL(path, url).href).catch(() => undefined);
  return diagram;
}

/**
 * Used to wrap `initialize()` so it also accepted `cdnBase`. The option is disabled (D945,
 * replacing D163): `initialize()` is returned as it is, so the base is always the default, and
 * `cdnBase` is an unknown config key like any other. Kept until the feature is deleted.
 */
export function withCdnBase<C extends InitializeConfig = InitializeConfig>(
  init: (config?: C) => void
): (config?: C) => void {
  return init;
}
