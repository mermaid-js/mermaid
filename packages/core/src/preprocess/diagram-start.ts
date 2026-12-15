/**
 * Where the diagram text starts, as v12's detectors saw it: after the front matter, with
 * directives and `%%` comments removed. v12's `detectType` then strips one more front-matter
 * block (`matchFrontMatter`). A second block, once those are skipped, is not part of the text
 * the detectors see (#8985). Parsers still start at `bodyStart`: the Langium types hide that
 * block as YAML, which is how v12 parsed it, and its keys are not read.
 */
import { isSpace } from '../parser-kit/word-space.ts';
import { closedFrontMatterEnd } from './frontmatter.ts';
import type { PreprocessResult } from './preprocess.ts';

/**
 * Skip whitespace and `%%` comments. A `%%{` stops the skip only where a directive starts;
 * one without a name is skipped like a comment (v12 `anyCommentRegex` removed it).
 */
function skipTrivia(src: string, from: number, directiveAt: ReadonlySet<number>): number {
  let i = from;
  for (;;) {
    while (isSpace(src.charCodeAt(i))) i++;
    if (!src.startsWith('%%', i) || (src[i + 2] === '{' && directiveAt.has(i))) return i;
    const eol = src.indexOf('\n', i);
    if (eol === -1) return src.length;
    i = eol;
  }
}

/** Past leading whitespace, `%%` comments and whole directives, as v12's detectors saw it. */
function lead(src: string, from: number, pre: PreprocessResult): number {
  const starts = new Set(pre.directives.map((d) => d.range.start));
  let i = skipTrivia(src, from, starts);
  for (const { range } of pre.directives) {
    if (range.end <= i) continue;
    if (range.start > i) break;
    i = skipTrivia(src, range.end, starts);
  }
  return i;
}

/**
 * Offset of the diagram keyword: after front matter, one further front-matter block (#8985),
 * directives, `%%` comments and whitespace.
 */
export function diagramStart(src: string, pre: PreprocessResult): number {
  let i = lead(src, pre.bodyStart, pre);
  // One block only. A third `---` is still rejected, as v12's single `matchFrontMatter` left it.
  const after = closedFrontMatterEnd(src, i);
  if (after !== -1) i = lead(src, after, pre);
  return i;
}
