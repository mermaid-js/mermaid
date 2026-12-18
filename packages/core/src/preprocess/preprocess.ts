/**
 * Preprocess (DESIGN §4.1, D67, R-COMPAT-6): find the front matter and the `%%{…}%%`
 * directives and read them, without rewriting the source. There is no SourceMap: the body,
 * the front matter, the directives and every diagnostic are ranges into the original text.
 * `%%` comments, CRLF and entities are left to the lexers and label parsers.
 */
import { AT, LBRACE } from '../parser-kit/char-codes.ts';
import { Diagnostics } from '../parser-kit/diagnostics.ts';
import type { Diagnostic } from '../parser-kit/diagnostics.ts';
import { scanDirectives } from './directives.ts';
import type { Directive } from './directives.ts';
import { scanFrontMatter } from './frontmatter.ts';
import type { FrontMatter } from './frontmatter.ts';

export interface PreprocessResult {
  /** Offset where the diagram text starts; detection and the diagram parser start here. */
  bodyStart: number;
  frontMatter?: FrontMatter;
  /** Every `%%{…}%%` above the front matter and in the body, in source order; they stay as trivia. */
  directives: Directive[];
  /** Errors and warnings from the front matter and the directives. */
  diagnostics: Diagnostic[];
}

/** Preprocess one diagram source. Linear in its length; never throws on any input. */
export function preprocess(src: string): PreprocessResult {
  const c = src.charCodeAt(0);
  if (c > AT && c < LBRACE && !src.includes('%%{')) {
    return { bodyStart: 0, directives: [], diagnostics: [] };
  }
  const diagnostics = new Diagnostics();
  const { bodyStart, fenceStart, frontMatter } = scanFrontMatter(src, diagnostics);
  // Directives above the fence still apply (D705); the YAML between the fences is never read
  // for them. Only whole directive lines are: a `%%{` in a `%%` comment line is comment text
  // (D704). Each line is cut off at its end, so its ranges are offsets into `src` as well.
  // `replace` visits the lines in order as `matchAll` would, without a copy of the pattern.
  const directives: Directive[] = [];
  if (fenceStart > 0) {
    src.slice(0, fenceStart).replace(/^\s*%%\{.*/gm, (line, at: number) => {
      scanDirectives(src.slice(0, at + line.length), at, diagnostics, directives);
      return line;
    });
  }
  scanDirectives(src, bodyStart, diagnostics, directives);
  const result: PreprocessResult = { bodyStart, directives, diagnostics: diagnostics.list };
  if (frontMatter) result.frontMatter = frontMatter;
  return result;
}
