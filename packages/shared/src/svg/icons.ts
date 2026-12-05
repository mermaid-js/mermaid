// cspell:words bdklrs
/**
 * Shared icon reference normalisation (D297) and missing-icon warning emission (D291) used by
 * diagrams that draw icons through `RenderContext.icon` (kanban, mindmap, treeView).
 */
import type { Warning } from '@mermaid-js/core';

/** `<pack>:<name>`: one word with one colon, neither side empty. */
const PACK_NAME = /^[^\s:]+:[^\s:]+$/;
/** `<pack> <x>-<name>`: two words on one line. */
const PACK_AND_CLASS = /^(\S+)[ \t]+([^\s-]+)-(\S+)$/;
/** Font Awesome's pack names, whose icon classes are `fa-<name>` (core's D296 prefixes). */
const FONT_AWESOME = /^fa[bdklrs]?$/;

/** How many icon references a missing-icon warning lists, and how long each entry may be. */
const LISTED = 8;
const LONGEST = 60;

/**
 * Normalises a D297 icon reference to `<pack>:<name>`, or `undefined` when it is in neither form
 * D297 accepts: `<pack>:<name>` as written; `<pack> <x>-<name>` as `<pack>:<name>` when `<x>` is
 * the pack (`mdi mdi-fire`) or `fa` after a Font Awesome pack (`fa fa-book`, `fab fa-github`).
 * Any other reference (`fa-book`, `star`, `mdi fa-book`) returns `undefined`.
 */
export function normalizeIconName(raw: string): string | undefined {
  const text = raw.trim();
  if (PACK_NAME.test(text)) return text;
  const m = PACK_AND_CLASS.exec(text);
  if (!m) return undefined;
  const [, pack = '', prefix, name = ''] = m;
  return prefix === pack || (prefix === 'fa' && FONT_AWESOME.test(pack))
    ? `${pack}:${name}`
    : undefined;
}

/** Warning sink accepted by {@link warnIconsNotRendered} (a diagram render context). */
export interface IconWarningSink {
  readonly warn: (warning: Warning) => void;
  readonly inline?: { readonly warn: (warning: Warning) => void };
}

/** Formats up to `LISTED` trimmed references (each capped at `LONGEST` chars) plus an overflow count. */
function formatMissingIcons(missing: readonly string[]): string {
  const quoted = missing
    .slice(0, LISTED)
    .map((r) => JSON.stringify(r.trim().slice(0, LONGEST)))
    .join(', ');
  const more = missing.length > LISTED ? ` and ${String(missing.length - LISTED)} more` : '';
  return `${quoted}${more}`;
}

/**
 * Emits one `code` warning for `missing` icon references, routed through `diag.inline.warn` when
 * present so label and diagram icons deduplicate to one warning per render.
 */
export function warnIconsNotRendered(
  missing: readonly string[],
  code: string,
  diag: IconWarningSink,
  message: (list: string) => string
): void {
  const warning: Warning = { code, message: message(formatMissingIcons(missing)) };
  if (diag.inline) diag.inline.warn(warning);
  else diag.warn(warning);
}
