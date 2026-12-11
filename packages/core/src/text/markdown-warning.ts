// A subpath of its own (D557): core's index does not re-export it, so it stays outside the core
// closure (R-PERF-8) and only the diagrams load it.
//
// D800: in the default mode, markdown outside a markdown string is drawn as written. A label
// that holds some says so, once per render, and names both ways back.
import type { RenderContext } from '../pipeline/types.ts';
import { labelSource } from './label-source.ts';
import type { LabelConfig, LabelSource, LabelSourceOptions } from './label-source.ts';
import { RE_ESCAPABLE, mdLinkAt, type LineMarks } from './link-label.ts';

/** The warning a render gives, once, for markdown in a label that is no markdown string. */
export const MARKDOWN_NOT_READ = {
  code: 'MARKDOWN_NOT_READ',
  message: 'Markdown is read only in "`…`" or with markdownAlwaysOn: true.',
} as const;

/**
 * The warning a render gives, once, when a label holds an HTML tag core's SVG text does not
 * render (or `<img>` while `imageLabels` is off) and no whole-label HTML provider is registered.
 */
export const HTML_NOT_RENDERED = {
  code: 'HTML_NOT_RENDERED',
  message:
    'HTML in labels is not rendered without an HTML labels extension (for <img>, set imageLabels: true): tags are shown as written.',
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

const RE_BR = /<br\s*\/?>/iy;
const RE_BR_OR_NL = /<br\s*\/?>|[\r\n]/i;
const RE_NL = /[\r\n]/;
const RE_WORD = /\w/;
// Destinations that look like a URL, path, filename or anchor, keeping prose such as `see [1](2)`
// and `[TODO](later)` quiet while warning on `https://…`, `mailto:a@b`, `/docs`, `./a`, `a.md`, `#sec`.
const RE_LINK_DEST = /^(?:mailto:\S|[^:/?#\s]+:\/\/)|[./#]/i;

function mathEnd(text: string, i: number, ch: string): number {
  if (ch !== '$' || text[i + 1] !== '$') return -1;
  const end = text.indexOf('$$', i + 2);
  return end >= 0 ? end + 2 : -1;
}

function codeEnd(text: string, i: number, ch: string): number {
  if (ch !== '`') return -1;
  const end = text.indexOf('`', i + 1);
  return end > i + 1 && !RE_BR_OR_NL.test(text.slice(i + 1, end)) ? end + 1 : -1;
}

function breakEnd(text: string, i: number, ch: string): number {
  if (ch === '\r') return i + (text[i + 1] === '\n' ? 2 : 1);
  if (ch !== '<') return -1;
  RE_BR.lastIndex = i;
  return RE_BR.test(text) ? RE_BR.lastIndex : -1;
}

// Replace `$$...$$` math spans with a neutral char (or `\n` if multi-line) and normalize `<br>` /
// `\r` to `\n`, so links inside math vanish and `<br>` breaks lines. Respects backslash escapes
// and keeps inline code spans intact so `$$` inside backticks cannot open math.
function prepareForLinks(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; ) {
    const ch = text[i] as string;
    if (ch === '\\' && RE_ESCAPABLE.test(text[i + 1] ?? '')) {
      out += ch + (text[i + 1] as string);
      i += 2;
      continue;
    }
    const code = codeEnd(text, i, ch);
    if (code > 0) {
      out += text.slice(i, code);
      i = code;
      continue;
    }
    const end = mathEnd(text, i, ch);
    if (end > 0) {
      out += RE_NL.test(text.slice(i, end)) ? '\n' : '.';
      i = end;
      continue;
    }
    const br = breakEnd(text, i, ch);
    if (br > 0) {
      out += '\n';
      i = br;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

function linkCheckAt(
  line: string,
  i: number,
  marks: LineMarks,
  escapedBang: boolean,
  images: boolean
): number {
  const found = mdLinkAt(line, i, marks);
  if (!found) return i;
  const isImg = line[i - 1] === '!' && !escapedBang;
  const prev = isImg ? line[i - 2] : line[i - 1];
  const wordPrefix = prev !== undefined && RE_WORD.test(prev);
  const active = isImg ? images : found[0].trim() !== '';
  return !wordPrefix && active && RE_LINK_DEST.test(found[1]) ? -1 : found[3] - 1;
}

const skipCodeSpan = (line: string, i: number): number => {
  const end = line.indexOf('`', i + 1);
  return end > i + 1 ? end : i;
};

// Strictly O(n): reuses core's `mdLinkAt` to detect a Markdown link `[text](url)` or (when
// `imageLabels` is on) image `![alt](url)` on one line with a URL/path/anchor destination.
function hasLinkInLine(line: string, images: boolean): boolean {
  if (!line.includes('](')) return false;
  const marks: LineMarks = {};
  let escaped = -1;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i] as string;
    if (ch === '\\' && RE_ESCAPABLE.test(line[i + 1] ?? '')) escaped = ++i;
    else if (ch === '`') i = skipCodeSpan(line, i);
    else if (ch === '[') {
      const next = linkCheckAt(line, i, marks, escaped === i - 1, images);
      if (next < 0) return true;
      i = next;
    }
  }
  return false;
}

const hasLink = (raw: string, images: boolean): boolean =>
  raw.includes('](') &&
  prepareForLinks(raw)
    .split('\n')
    .some((line) => hasLinkInLine(line, images));

const hasMarkdown = (text: string, images: boolean): boolean =>
  hasPair(text) || hasLink(text, images);

const RE_HTML_OPEN = /<(\/?)([a-z][a-z0-9]*)(?=[\s/>])/iy;
// Known HTML elements outside core's SVG subset (`br`, `b`/`strong`, `i`/`em`, `u`/`ins`,
// `s`/`strike`/`del`, `sub`, `sup`, `a`); `img` is checked separately against `imageLabels`.
// cspell:disable-next-line
const HTML_ONLY_TAGS = new Set(
  'abbr article aside audio big blockquote button canvas caption center cite code col colgroup dd details dialog div dl dt embed figcaption figure font footer form h1 h2 h3 h4 h5 h6 header hr iframe input kbd label li main mark meter nav object ol option p picture pre progress q rp rt ruby samp script section select small source span style summary svg table tbody td textarea tfoot th thead tr ul var video wbr'.split(
    ' '
  )
);

function isHtmlOnlyTag(
  i: number,
  end: number,
  close: string,
  name: string,
  images: boolean
): boolean {
  const tag = name.toLowerCase();
  if (tag === 'img' ? images : !HTML_ONLY_TAGS.has(tag)) return false;
  // Bare mixed-case `<Style>` / `<Script>` / `<Table>` is a generic type, not HTML (D619, D801).
  const bare = !close && end === i + name.length + 2;
  return !(bare && name !== tag && name !== name.toUpperCase());
}

function htmlTagEnd(text: string, from: number, lastGt: number): number {
  if (from > lastGt) return -1;
  let quote = '';
  for (let i = from; i <= lastGt; i++) {
    const ch = text[i] as string;
    if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '>') return i + 1;
    else if (ch === '<') return -1;
  }
  return -1;
}

function htmlTagMatch(text: string, i: number, lastGt: number, images: boolean): number {
  if (text[i - 1] === '<') return 0;
  RE_HTML_OPEN.lastIndex = i;
  const m = RE_HTML_OPEN.exec(text);
  const end = m ? htmlTagEnd(text, RE_HTML_OPEN.lastIndex, lastGt) : -1;
  if (end < 0) return 0;
  return isHtmlOnlyTag(i, end, m![1] as string, m![2] as string, images) ? -1 : end;
}

/** End index past a markdown escape, backtick code span, or `$$…$$` math span, or -1. */
function skipNonHtmlSpan(text: string, i: number, ch: string, markdown: boolean): number {
  if (markdown && ch === '\\' && RE_ESCAPABLE.test(text[i + 1] ?? '')) return i + 2;
  const code = codeEnd(text, i, ch);
  return code > 0 ? code : mathEnd(text, i, ch);
}

/** Whether `text` contains an HTML tag outside core's SVG subset (or `<img>` while `!images`). */
function hasHtmlOnlyTag(text: string, markdown: boolean, images: boolean): boolean {
  const lastGt = text.includes('<') ? text.lastIndexOf('>') : -1;
  if (lastGt < 0) return false;
  for (let i = 0; i < text.length; ) {
    const ch = text[i] as string;
    const skip = skipNonHtmlSpan(text, i, ch, markdown);
    if (skip > 0) {
      i = skip;
      continue;
    }
    const tag = ch === '<' ? htmlTagMatch(text, i, lastGt, images) : 0;
    if (tag < 0) return true;
    i = tag > 0 ? tag : i + 1;
  }
  return false;
}

/**
 * Whether `label`, read by {@link labelSource} with `options` and `config`, is plain and holds
 * emphasis marks, a Markdown link, or (when `config?.imageLabels` is true) a Markdown image:
 * markdown the render draws as written (D800). A markdown string, quoted or marked by the parser,
 * and every label under `markdownAlwaysOn` are read as markdown, so they never count.
 */
export const markdownOutside = (
  label: string,
  options?: LabelSourceOptions,
  config?: LabelConfig
): boolean => {
  const source = labelSource(label, options, config);
  return source.markup === 'plain' && hasMarkdown(source.text, config?.imageLabels === true);
};

/** The part of a render's context {@link readLabel} reads. */
export type MarkdownWarningContext = Pick<RenderContext, 'config' | 'warn' | 'inline'>;

/** Contexts without `inline` that already emitted `HTML_NOT_RENDERED` during this render. */
const htmlWarned = new WeakSet<MarkdownWarningContext>();

/**
 * {@link labelSource} of `label` with `options` and `ctx.config`, giving the render its
 * {@link MARKDOWN_NOT_READ} warning when the label is plain and holds emphasis marks, a Markdown
 * link, or (when `ctx.config.imageLabels` is true) a Markdown image, and its
 * {@link HTML_NOT_RENDERED} warning when the label holds an HTML-only tag (or `<img>` while
 * `imageLabels` is off) in SVG output without a whole-label HTML provider. Call it for every
 * label, in place of `labelSource`. The render gets `HTML_NOT_RENDERED` once per context even
 * when `ctx.inline` is absent (direct core callers); `MARKDOWN_NOT_READ` deduplicates through
 * `ctx.inline.warn`, which the API always sets.
 */
export function readLabel(
  label: string,
  options: LabelSourceOptions | undefined,
  ctx: MarkdownWarningContext
): LabelSource {
  const source = labelSource(label, options, ctx.config);
  const images = ctx.config.imageLabels === true;
  const warn = ctx.inline?.warn ?? ctx.warn;
  if (source.markup === 'plain' && hasMarkdown(source.text, images)) warn(MARKDOWN_NOT_READ);
  if (
    !ctx.inline?.boxer &&
    !ctx.inline?.link?.ascii &&
    (ctx.inline !== undefined || !htmlWarned.has(ctx)) &&
    hasHtmlOnlyTag(source.text, source.markup === 'markdown', images)
  ) {
    if (ctx.inline === undefined) htmlWarned.add(ctx);
    warn(HTML_NOT_RENDERED);
  }
  return source;
}

/** {@link readLabel} for a caller that has its `labelSource` already: warns, returns nothing. */
export const warnMarkdownOutside = (
  label: string,
  options: LabelSourceOptions | undefined,
  ctx: MarkdownWarningContext
): void => void readLabel(label, options, ctx);
