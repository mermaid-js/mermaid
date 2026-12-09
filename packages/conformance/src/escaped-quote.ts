/**
 * A deliberate divergence of the flow family's lexers from v12: inside a YAML double-quoted
 * `@{ … }` value, v13 reads `\"` as an escaped quote, where v12's lexer ended the value. The
 * lexer gates check that it is the only difference: v12's tokens for the source with each such
 * quote written `'` are v13's tokens with that quote written `'` in their images.
 */
import type { Range } from '@mermaid-js/core/parser-kit';

const ESCAPED = /(?<=\\)"/g;

/** A shape-data token's image with its escaped quotes written `'`. */
export const escapedQuotesAsApostrophes = (image: string): string =>
  image.length > 1 ? image.replace(ESCAPED, "'") : image;

/**
 * `source` with the escaped quotes of its quoted shape-data runs written `'`: the runs are the
 * ranges of v13's shape-data tokens longer than a quote, and only such a run holds `\"`.
 */
export function escapedQuoteSource(
  source: string,
  tokens: readonly { kind: number; text: string; range: Range }[],
  shapeData: number
): string {
  let out = '';
  let at = 0;
  for (const { kind, text, range } of tokens) {
    if (kind !== shapeData || text.length < 2 || !text.includes('\\"')) continue;
    out +=
      source.slice(at, range.start) +
      escapedQuotesAsApostrophes(source.slice(range.start, range.end));
    at = range.end;
  }
  return out + source.slice(at);
}
