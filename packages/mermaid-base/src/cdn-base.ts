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
 * Used to wrap `initialize()` so it also accepted `cdnBase`. The option is disabled (D945,
 * replacing D163): `initialize()` is returned as it is, so the base is always the default, and
 * `cdnBase` is an unknown config key like any other. Kept until the feature is deleted.
 */
export function withCdnBase<C extends InitializeConfig = InitializeConfig>(
  init: (config?: C) => void
): (config?: C) => void {
  return init;
}
