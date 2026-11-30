/**
 * The start the hand-written parsers share (JSON, ER, XY chart): the preprocess result, with
 * its diagnostics kept when the parser ran it itself (D677), and the probe for an editor's
 * offset (R-LANG-7, D95), marked outside the code when the offset is in the front matter.
 */
import { Probe } from '@mermaid-js/core/parser-kit';
import type { KindSet, ParseState } from '@mermaid-js/core/parser-kit';
import { preprocess } from '@mermaid-js/core/preprocess';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';

/** What a parse starts from. */
export interface ParsePreamble {
  readonly pre: PreprocessResult;
  readonly probe: Probe | undefined;
}

/**
 * The preprocess result for `src` (`options.preprocessed`, or a run whose diagnostics go to
 * `st`) and, when `options.probe` is set, its probe, which follows the kinds of `follows`.
 */
export function parsePreamble(
  src: string,
  options: { readonly preprocessed?: PreprocessResult; readonly probe?: number },
  st: ParseState,
  follows: KindSet
): ParsePreamble {
  const pre = options.preprocessed ?? preprocess(src);
  if (!options.preprocessed) st.diagnostics.list.push(...pre.diagnostics);
  const probe = options.probe === undefined ? undefined : new Probe(src, options.probe, follows);
  if (probe && pre.frontMatter && probe.offset < pre.bodyStart) probe.outside('frontMatter');
  return { pre, probe };
}
