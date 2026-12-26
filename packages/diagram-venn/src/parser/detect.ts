// cspell:words betax vennx
/**
 * Venn detection on a raw source (`/^\s*venn(?:-beta|(?![\w-]))/` after the front matter, with
 * directives and `%%` comments removed, case-sensitive, D946): `diagramStart` finds where that
 * text starts. Bare `venn` requires a word/hyphen boundary so `vennx` is not detected;
 * `venn-beta` keeps v12's prefix match so `venn-betax` is detected and rejected by the parser.
 */
import { diagramStart, preprocess } from '@mermaid-js/core/preprocess';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';

const WORD_OR_DASH = /[\w-]/;

export function detectVenn(src: string, pre: PreprocessResult = preprocess(src)): boolean {
  const start = diagramStart(src, pre);
  if (src.startsWith('venn-beta', start)) return true;
  return src.startsWith('venn', start) && !WORD_OR_DASH.test(src.charAt(start + 4));
}
