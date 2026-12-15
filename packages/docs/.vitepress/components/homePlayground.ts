/**
 * What the homepage playground derives from the text in its editor, kept apart from the
 * component so it can be tested.
 */

import type { SizeTable } from '../v13Demo.js';
import { pageBytes } from '../v13Demo.js';

interface Diagnostic {
  severity: string;
}

/**
 * The diagnostic the editor footer reports as an error. Warnings and notes do not count: a
 * diagram that renders must not be shown as broken because, for example, the language
 * support of its type is not loaded (`LANGUAGE_NOT_LOADED` is a note).
 */
export const firstError = <T extends Diagnostic>(diagnostics: readonly T[]): T | undefined =>
  diagnostics.find((diagnostic) => diagnostic.severity === 'error');

interface FormatApi {
  detectType: (text: string) => string;
  supportsFormat: (type: string, format: 'ascii') => boolean;
}

/**
 * Whether the diagram type of `text` has text output. It is asked of the text in the editor,
 * not of the preset the visitor started from. `undefined` when no type is detected, so the
 * caller can keep what it knew while the text is half typed.
 */
export const supportsAscii = (api: FormatApi, text: string): boolean | undefined => {
  let type: string;
  try {
    type = api.detectType(text);
  } catch {
    return undefined;
  }
  return api.supportsFormat(type, 'ascii');
};

/** The diagram type of `text` for `preload`, or `undefined` when none is detected. */
export const detectedType = (api: Pick<FormatApi, 'detectType'>, text: string) => {
  try {
    return api.detectType(text);
  } catch {
    return undefined;
  }
};

/**
 * The gzip size of what v13's CDN entry loads before any diagram type, from the measured
 * size table, as whole kilobytes (1 kB = 1000 B).
 */
export const coreSizeLabel = (table: SizeTable): string =>
  `${Math.round(pageBytes(table, []) / 1000)} kB`;
