// cspell:words betax radarx
/**
 * Radar detection (`/^\s*radar(?:-beta|(?![\w-]))/` after the front matter, with directives and
 * `%%` comments removed, case-sensitive, D946). Both `radar` and `radar-beta` (with or without
 * `:`) are detected; bare `radar` requires a word/hyphen boundary so `radarx` is not detected,
 * while `radar-beta` keeps v12's unguarded prefix match (`radar-betax` is detected and rejected
 * by the parser).
 */
import { diagramStart, preprocess } from '@mermaid-js/core/preprocess';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';

const WORD_OR_DASH = /[\w-]/;

export function detectRadar(src: string, pre: PreprocessResult = preprocess(src)): boolean {
  const start = diagramStart(src, pre);
  if (src.startsWith('radar-beta', start)) return true;
  return src.startsWith('radar', start) && !WORD_OR_DASH.test(src.charAt(start + 5));
}
