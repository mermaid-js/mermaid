/**
 * Where a CDN build's first-party chunks load from (D163; spec #218 T6). The CDN builds rewrite
 * each lazy `import('…')` to `import(cdnUrl('chunks/<name>.mjs'))`, so every lazy load goes
 * through this module. Its state belongs to one copy of the build, never to the page: two
 * mermaid copies on a page keep their own bases.
 */
import type { InitializeConfig } from './api.ts';
import { isPlain } from './config-snapshot.ts';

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
 * CDN builds supply the static dependencies of this diagram from the same build. Start them
 * together so the browser need not download the diagram before discovering its layout engine.
 * A mirror has its own copy of core and thus a different engine symbol (D163). Start the
 * registry's stable fallback entry with a graph, leaving hashed imports to the mirror.
 */
export function importDiagram(
  url: string,
  dependencies: readonly string[],
  mirrorDependencies: readonly string[] = []
): Promise<unknown> {
  const diagram: Promise<unknown> = import(url);
  const hints = chosen && chosen.href !== fallback?.href ? mirrorDependencies : dependencies;
  // A cached entry may list old hashes after a deploy. Only the diagram's own imports can
  // determine success. A failure to load one of its actual dependencies still rejects it.
  for (const path of hints) void import(new URL(path, url).href).catch(() => undefined);
  return diagram;
}

/**
 * Wraps `initialize()` so it also accepts `cdnBase` (D163). Unlike the other keys, the base
 * changes only when `cdnBase` is present: `{ cdnBase: undefined }` returns to the default, and
 * a value that is not a URL string is ignored with a console warning. A missing or non-object
 * config initializes with the defaults, as v12 did.
 */
export function withCdnBase<C extends InitializeConfig = InitializeConfig>(
  init: (config?: C) => void
): (config?: C) => void {
  return (config?: C): void => {
    if (isPlain(config) && 'cdnBase' in config) {
      try {
        setCdnBase(config.cdnBase);
      } catch (e) {
        console.warn(`mermaid: cdnBase ignored: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    init(config);
  };
}
