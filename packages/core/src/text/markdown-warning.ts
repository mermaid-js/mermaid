// A subpath of its own (D557): core's index does not re-export it, so it stays outside the core
// closure (R-PERF-8) and only the diagrams load it.
//
// D800: in the default mode, markdown outside a markdown string is drawn as written. A label
// that holds some says so, once per render, and names both ways back.
import type { RenderContext } from '../pipeline/types.ts';
import { labelSource } from './label-source.ts';
import type { LabelConfig, LabelSource, LabelSourceOptions } from './label-source.ts';

/** The warning a render gives, once, for markdown in a label that is no markdown string. */
export const MARKDOWN_NOT_READ = {
  code: 'MARKDOWN_NOT_READ',
  message: 'Markdown is read only in "`…`" or with markdownAlwaysOn: true.',
} as const;

// Read on the handler's text, where a written `\n` is already `<br>`. Math and code spans, over
// any line breaks, are passed over; or a pair of `**`, `__`, `*` or `_` around text in one line
// (group 1): the opening mark not after a letter, digit or `_`, the closing one not before them
// or a file extension, and neither next to a blank or another mark. So `snake_case`,
// `my_file_name.ts`, `__init__.py`, `2*3*4`, `a * b * c`, `[*]` and a lone `*` are text.
const RE_PAIR = /\$\$[\s\S]*?\$\$|`[^`]*`|(?<!\w)(\*\*?|__?)[^\s*_][^\n]*?(?<![\s*_])\1(?!\.?\w)/g;

// A pair's match starts with its mark, `*` or `_`, which sort between math's `$` and a code
// span's backtick. Plain labels without `*` or `_` skip the regex altogether.
const hasPair = (text: string): boolean =>
  (text.includes('*') || text.includes('_')) &&
  (text.match(RE_PAIR)?.some((m) => m > '%' && m < '`') ?? false);

const RE_STRIP = /\$\$[\s\S]*?\$\$|`[^`]*`|<br\s*\/?>|\r\n?/gi;
const RE_WORD = /\w/;

// Replace math and code spans with a single neutral char (or `\n` if multi-line) and normalize
// `<br>` / `\r` to `\n`, so links inside spans vanish and `<br>` breaks lines.
const prepareForLinks = (text: string): string =>
  text.replace(RE_STRIP, (m) =>
    m.startsWith('<') || m.startsWith('\r') || m.includes('\n') ? '\n' : '.'
  );

const isSpace = (ch: string | undefined): boolean => ch === ' ' || ch === '\t';

const skipSpaces = (s: string, from: number): number => {
  let i = from;
  while (isSpace(s[i])) i++;
  return i;
};

const linkOpener = (line: string, i: number): number => {
  const prev = line[i - 1] === '!' ? line[i - 2] : line[i - 1];
  return prev === undefined || !RE_WORD.test(prev) ? i : -1;
};

function scanAngleEnd(line: string, from: number, lastGt: number): number {
  if (from >= lastGt) return -1;
  for (let i = from + 1; i < line.length; i++) {
    if (line[i] === '>') return i > from + 1 ? i + 1 : -1;
    if (line[i] === '<') return -1;
  }
  return -1;
}

function scanBareEnd(line: string, from: number): number {
  let depth = 0;
  for (let i = from; i < line.length; i++) {
    const ch = line[i];
    if (isSpace(ch) || (ch === ')' && depth === 0)) return depth === 0 ? i : -1;
    depth += Number(ch === '(') - Number(ch === ')');
    if (depth > 32) return -1;
  }
  return -1;
}

function validLinkDest(line: string, from: number, lastParen: number, lastGt: number): boolean {
  if (from >= lastParen) return false;
  const start = skipSpaces(line, from);
  const end = line[start] === '<' ? scanAngleEnd(line, start, lastGt) : scanBareEnd(line, start);
  if (end <= start) return false;
  const p = skipSpaces(line, end);
  if (line[p] === ')') return true;
  const q = line[p];
  if (p === end || (q !== '"' && q !== "'")) return false;
  const closeQuote = line.indexOf(q, p + 1);
  return closeQuote > p && line[skipSpaces(line, closeQuote + 1)] === ')';
}

const isLinkAt = (
  line: string,
  close: number,
  open: number,
  lastNonSpace: number,
  lastParen: number,
  lastGt: number
): boolean =>
  open !== -1 &&
  lastNonSpace > open &&
  line[close + 1] === '(' &&
  validLinkDest(line, close + 2, lastParen, lastGt);

// Strictly O(n): matches a Markdown link `[text](url)` or image `![alt](url)` on one line
// (non-empty label and destination, optional spaces/quoted title, not after `\w`).
function hasLinkInLine(line: string): boolean {
  if (!line.includes('](')) return false;
  const lastParen = line.lastIndexOf(')');
  const lastGt = line.lastIndexOf('>');
  const opens: number[] = [];
  let lastNonSpace = -1;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '[') opens.push(linkOpener(line, i));
    else if (ch === ']') {
      if (isLinkAt(line, i, opens.pop() ?? -1, lastNonSpace, lastParen, lastGt)) return true;
    } else if (!isSpace(ch)) lastNonSpace = i;
  }
  return false;
}

const hasLink = (raw: string): boolean =>
  raw.includes('](') && prepareForLinks(raw).split('\n').some(hasLinkInLine);

const hasMarkdown = (text: string): boolean => hasPair(text) || hasLink(text);

/**
 * Whether `label`, read by {@link labelSource} with `options` and `config`, is plain and holds
 * emphasis marks, a Markdown link, or a Markdown image: markdown the render draws as written
 * (D800). A markdown string, quoted or marked by the parser, and every label under
 * `markdownAlwaysOn` are read as markdown, so they never count.
 */
export const markdownOutside = (
  label: string,
  options?: LabelSourceOptions,
  config?: LabelConfig
): boolean => {
  const source = labelSource(label, options, config);
  return source.markup === 'plain' && hasMarkdown(source.text);
};

/** The part of a render's context {@link readLabel} reads. */
export type MarkdownWarningContext = Pick<RenderContext, 'config' | 'warn' | 'inline'>;

/**
 * {@link labelSource} of `label` with `options` and `ctx.config`, giving the render its
 * {@link MARKDOWN_NOT_READ} warning when the label is plain and holds emphasis marks, a Markdown
 * link, or a Markdown image. Call it for every label, in place of `labelSource`. The render gets
 * the warning once however many labels hold markdown: it goes through `ctx.inline.warn`, which
 * the API always sets and which gives a code and message once per render. A context without
 * `inline` (a diagram called without `mermaid`) gets it from every such label.
 */
export function readLabel(
  label: string,
  options: LabelSourceOptions | undefined,
  ctx: MarkdownWarningContext
): LabelSource {
  const source = labelSource(label, options, ctx.config);
  if (source.markup === 'plain' && hasMarkdown(source.text))
    (ctx.inline?.warn ?? ctx.warn)(MARKDOWN_NOT_READ);
  return source;
}

/** {@link readLabel} for a caller that has its `labelSource` already: warns, returns nothing. */
export const warnMarkdownOutside = (
  label: string,
  options: LabelSourceOptions | undefined,
  ctx: MarkdownWarningContext
): void => void readLabel(label, options, ctx);
