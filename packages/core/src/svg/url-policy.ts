/**
 * The URL rules shared by the SVG safety check and diagram links (D854). The pipeline checks
 * SVG after extension hooks, so it needs these even before any diagram has loaded. Keep the
 * author URL sanitizers in url.ts so they travel with the diagram chunks (R-PERF-8).
 */
import type { Warn } from './types.ts';

/** The three v13 security levels (D854). */
export type SecurityLevel = 'loose' | 'strict' | 'stricter';

export const DEFAULT_SCHEMES: readonly string[] = ['http', 'https', 'mailto'];
const RETIRED_LEVELS: ReadonlySet<string> = new Set(['antiscript', 'sandbox', 'default']);

/**
 * Maps a configured `securityLevel` to one of the three v13 levels (D854). `strict` is the
 * default; `loose` and `stricter` resolve as themselves with no warning. Legacy `antiscript`,
 * `sandbox`, retired `default`, and unknown values resolve to `strict` with a warning.
 */
export function resolveSecurityLevel(value: unknown, warn?: Warn): SecurityLevel {
  if (value === undefined || value === 'strict') return 'strict';
  if (value === 'loose' || value === 'stricter') return value;
  warn?.({ code: 'SECURITY_LEVEL', message: levelWarning(value) });
  return 'strict';
}

function levelWarning(value: unknown): string {
  return RETIRED_LEVELS.has(String(value))
    ? `securityLevel "${String(value)}" is no longer supported and is treated as "strict".`
    : `Unknown securityLevel ${JSON.stringify(value)}; using "strict".`;
}

export const RE_SCHEME = /^([a-zA-Z][a-zA-Z0-9+.-]*):/;
export const RE_NETWORK_PATH = /^[\\/]{2}/;

export function decodePercent(uri: string): string {
  try {
    return decodeURIComponent(uri);
  } catch {
    return uri;
  }
}

// Never part of a real URL; refusing them keeps markup-looking text out of links.
export const RE_MARKUP = /[<>]/;

// Raster images as data URLs (R-SEC-2's allow-listed image types). Never SVG: it can script.
const RE_DATA_IMAGE = /^data:image\/(?:png|jpeg|gif|webp)(?:;base64)?,/i;

/** Whether `url` is a data URL of an allowed raster image type. */
export function isImageDataUrl(url: string): boolean {
  return RE_DATA_IMAGE.test(url) && !RE_MARKUP.test(url);
}
