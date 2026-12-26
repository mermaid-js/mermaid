// cspell:words betax treeviews
/**
 * TreeView detection (`/^\s*treeView(?:-beta|(?![\w-]))/` after the front matter, with
 * directives and `%%` comments removed, case-sensitive, D946). Bare `treeView` requires a
 * word/hyphen boundary so `treeViews` is not detected; `treeView-beta` keeps v12's prefix match
 * so `treeView-betaX` is detected and rejected by the parser.
 */
import { diagramStart, preprocess } from '@mermaid-js/core/preprocess';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';
import { HEADER, HEADER_BETA } from './tokens.ts';

const WORD_OR_DASH = /[\w-]/;

export function detectTreeView(src: string, pre: PreprocessResult = preprocess(src)): boolean {
  const start = diagramStart(src, pre);
  if (src.startsWith(HEADER_BETA, start)) return true;
  return src.startsWith(HEADER, start) && !WORD_OR_DASH.test(src.charAt(start + HEADER.length));
}
