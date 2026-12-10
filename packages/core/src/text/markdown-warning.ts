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

const RE_SPAN = /\$\$[\s\S]*?\$\$|`[^`]*`/g;
const RE_WORD = /\w/;
const RE_SPACE = /\s/;

// Replace math and code spans with a single neutral non-space char (or `\n` if multi-line) so
// links inside them disappear while `[`code`](url)` stays valid and multi-line spans still break.
const stripSpans = (text: string): string =>
  text.includes('`') || text.includes('$$')
    ? text.replace(RE_SPAN, (m) => (m.includes('\n') ? '\n' : '.'))
    : text;

const linkOpener = (text: string, i: number): number => {
  const prev = text[i - 1] === '!' ? text[i - 2] : text[i - 1];
  return prev === undefined || !RE_WORD.test(prev) ? i : -1;
};

const nextLineEnd = (text: string, from: number): number => {
  const nl = text.indexOf('\n', from);
  return nl === -1 ? text.length : nl;
};

const findNextParen = (text: string, from: number, cached: number): number => {
  if (cached >= from) return cached;
  const found = text.indexOf(')', from);
  return found === -1 ? text.length : found;
};

const isLinkClose = (
  text: string,
  close: number,
  open: number,
  lastNonSpace: number,
  lineEnd: number
): boolean => {
  if (open === -1 || lastNonSpace <= open || text[close + 1] !== '(') return false;
  const dest = close + 2;
  const ch = dest < lineEnd ? text[dest] : undefined;
  return ch !== undefined && ch !== ')' && !RE_SPACE.test(ch);
};

const isNonSpace = (ch: string | undefined): boolean => ch !== undefined && !RE_SPACE.test(ch);

// Strictly O(n): skips `$$…$$` math and `` `…` `` code spans, and matches a Markdown link
// `[text](url)` or image `![alt](url)` on one line (non-empty text/alt and destination, not
// after a word character so `arr[0](x)` stays text).
function hasLink(raw: string): boolean {
  if (!raw.includes('](')) return false;
  const text = stripSpans(raw);
  if (!text.includes('](')) return false;
  const opens: number[] = [];
  let lineEnd = nextLineEnd(text, 0);
  let nextParen = -1;
  let lastNonSpace = -1;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\n') {
      opens.length = 0;
      lineEnd = nextLineEnd(text, i + 1);
    } else if (ch === '[') {
      opens.push(linkOpener(text, i));
    } else if (ch === ']' && isLinkClose(text, i, opens.pop() ?? -1, lastNonSpace, lineEnd)) {
      nextParen = findNextParen(text, i + 3, nextParen);
      if (nextParen < lineEnd) return true;
    } else if (isNonSpace(ch)) {
      lastNonSpace = i;
    }
  }
  return false;
}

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
