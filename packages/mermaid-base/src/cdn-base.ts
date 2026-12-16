/**
 * Where a CDN build's first-party chunks load from (D163; spec #218 T6). The CDN builds rewrite
 * each lazy `import('…')` to `import(cdnUrl('chunks/<name>.mjs'))`, so every lazy load goes
 * through this module. Its state belongs to one copy of the build, never to the page: two
 * mermaid copies on a page keep their own bases.
 */
import type { InitializeConfig } from './api.ts';

let fallback: URL | undefined;
let chosen: URL | undefined;
let warned = false;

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

/**
 * Sets the base from `initialize({ cdnBase })`. A relative value resolves against
 * `document.baseURI` (the page). `undefined` returns to the default. Throws `TypeError` on
 * anything but a non-empty string or `undefined`. A base other than the entry's own directory
 * still applies, with one console warning per build copy: the lazy chunks' static imports of
 * the shared core chunks resolve against the mirror, so core loads a second time (D163 as
 * amended; load the ESM entry itself from the mirror instead).
 */
export function setCdnBase(value: unknown): void {
  if (value === undefined) {
    chosen = undefined;
    return;
  }
  if (typeof value !== 'string' || value.trim() === '')
    throw new TypeError('cdnBase must be a non-empty URL string');
  chosen = directory(value, typeof document === 'undefined' ? undefined : document.baseURI);
  if (!warned && fallback && chosen.href !== fallback.href) {
    warned = true;
    console.warn(
      `mermaid: cdnBase ${chosen.href} is not the directory mermaid was loaded from ` +
        `(${fallback.href}): the shared core chunks will load a second copy from there. ` +
        'Load mermaid itself from that mirror instead.'
    );
  }
}

/** The URL of the chunk at `path` (relative to the build's `dist/`) under the current base. */
export function cdnUrl(path: string): string {
  const base = chosen ?? fallback;
  if (!base) throw new Error('mermaid: the CDN base is not set');
  return new URL(path, base).href;
}

/**
 * Used to wrap `initialize()` so it also accepted `cdnBase`. The option is disabled (D945,
 * replacing D163): `initialize()` is returned as it is, so the base is always the default, and
 * `cdnBase` is an unknown config key like any other. Kept, with `setCdnBase`, until the
 * feature is deleted.
 */
export function withCdnBase<C extends InitializeConfig = InitializeConfig>(
  init: (config?: C) => void
): (config?: C) => void {
  return init;
}
