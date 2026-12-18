// A subpath of its own (D557): core's index does not re-export it, so it stays outside the core
// closure (R-PERF-8) and only the diagrams load it.
//
// D800: in the default mode, markdown outside a markdown string is drawn as written. A label
// that holds some says so, once per render, and names both ways back.
import type { RenderContext } from '../pipeline/types.ts';
import { layoutLabel, type LabelOptions, type MeasuredLabel } from './label.ts';
import { labelSource, plainAsWritten } from './label-source.ts';
import type { LabelConfig, LabelSource, LabelSourceOptions } from './label-source.ts';
import { RE_ESCAPABLE, mdLinkAt, type LineMarks } from './link-label.ts';
import type { FontKey, Measurer } from './measurer.ts';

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

const RE_BR = /<br\s*\/?>/iy;
const RE_BR_OR_NL = /<br\s*\/?>|[\r\n]/i;
const RE_NL = /[\r\n]/;
const RE_WORD = /\w/;
// Destinations that look like a URL, path, filename or anchor, keeping prose such as `see [1](2)`
// and `[TODO](later)` quiet while warning on `https://…`, `mailto:a@b`, `/docs`, `./a`, `a.md`, `#sec`.
const RE_LINK_DEST = /^(?:mailto:\S|[^:/?#\s]+:\/\/)|[./#]/i;

const isEsc = (s: string, i: number): boolean => s[i] === '\\' && RE_ESCAPABLE.test(s[i + 1] ?? '');

function mathEnd(text: string, i: number): number {
  if (text[i] !== '$' || text[i + 1] !== '$') return -1;
  const end = text.indexOf('$$', i + 2);
  return end >= 0 ? end + 2 : -1;
}

function codeEnd(text: string, i: number): number {
  if (text[i] !== '`') return -1;
  const end = text.indexOf('`', i + 1);
  return end > i + 1 && !RE_BR_OR_NL.test(text.slice(i + 1, end)) ? end + 1 : -1;
}

function breakEnd(text: string, i: number): number {
  if (text[i] === '\r') return i + (text[i + 1] === '\n' ? 2 : 1);
  if (text[i] !== '<') return -1;
  RE_BR.lastIndex = i;
  return RE_BR.test(text) ? RE_BR.lastIndex : -1;
}

// Replace `$$...$$` math spans with a neutral char (or `\n` if multi-line) and normalize `<br>` /
// `\r` to `\n`, so links inside math vanish and `<br>` breaks lines. Respects backslash escapes
// and keeps inline code spans intact so `$$` inside backticks cannot open math.
function prepareForLinks(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; ) {
    if (isEsc(text, i)) {
      out += text.slice(i, i + 2);
      i += 2;
      continue;
    }
    const code = codeEnd(text, i);
    if (code > 0) {
      out += text.slice(i, code);
      i = code;
      continue;
    }
    const end = mathEnd(text, i);
    if (end > 0) {
      out += RE_NL.test(text.slice(i, end)) ? '\n' : '.';
      i = end;
      continue;
    }
    const br = breakEnd(text, i);
    if (br > 0) {
      out += '\n';
      i = br;
      continue;
    }
    out += text[i++];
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
  const prev = line[i - (isImg ? 2 : 1)];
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
    if (isEsc(line, i)) escaped = ++i;
    else if (ch === '`') i = skipCodeSpan(line, i);
    else if (ch === '[') {
      const next = linkCheckAt(line, i, marks, escaped === i - 1, images);
      if (next < 0) return true;
      i = next;
    }
  }
  return false;
}

const hasMarkdown = (text: string, images: boolean): boolean =>
  ((text.includes('*') || text.includes('_')) &&
    (text.match(RE_PAIR)?.some((m) => m > '%' && m < '`') ?? false)) ||
  (text.includes('](') &&
    prepareForLinks(text)
      .split('\n')
      .some((line) => hasLinkInLine(line, images)));

// Known HTML elements outside core's SVG subset (`br`, `b`/`strong`, `i`/`em`, `u`/`ins`,
// `s`/`strike`/`del`, `sub`, `sup`, `a`); `img` is checked separately against `imageLabels`.
// cspell:disable-next-line
const HTML_ONLY_TAGS = new Set(
  'blockquote button code dd div dl dt font form h1 h2 h3 h4 h5 h6 header hr iframe input kbd label li main mark nav ol p pre script section small span style svg table tbody td th thead tr ul'.split(
    ' '
  )
);
const RE_HTML = /\$\$[\s\S]*?\$\$|`[^`\r\n]*`|(?<!<)<(\/?)([a-z][a-z0-9]*)(?=[\s/>])([^<>]*)>/gi;
const RE_HTML_MD =
  /\\[!-/:-@[-`{-~]|\$\$[\s\S]*?\$\$|`[^`\r\n]*`|(?<!<)<(\/?)([a-z][a-z0-9]*)(?=[\s/>])([^<>]*)>/gi;

function stripMdLinkMetaLine(line: string): string {
  if (!line.includes('](')) return line;
  const marks: LineMarks = {};
  let out = '';
  for (let i = 0; i < line.length; ) {
    const ch = line[i] as string;
    let end = -1;
    if (isEsc(line, i)) end = i + 2;
    else if (ch === '`') end = skipCodeSpan(line, i) + 1;
    else if (ch === '$') end = mathEnd(line, i);
    else if (ch === '[') {
      const found = mdLinkAt(line, i, marks);
      if (found) {
        out += found[0];
        i = found[3];
        continue;
      }
    }
    if (end > 0) {
      out += line.slice(i, end);
      i = end;
    } else out += line[i++];
  }
  return out;
}

const RE_MAY_WARN = /[*_<\]]/;

function hasCandidateHtmlTag(text: string): boolean {
  for (let pos = 0; (pos = text.indexOf('<', pos)) >= 0; pos += 4)
    if (!text.startsWith('<br>', pos))
      return text.includes('>', pos + 1) && /<(?!br\s*\/?>)/i.test(text);
  return false;
}

/** Whether `text` contains an HTML tag outside core's SVG subset (or `<img>` while `!images`). */
function hasHtmlOnlyTag(text: string, markdown: boolean, images: boolean): boolean {
  if (!hasCandidateHtmlTag(text)) return false;
  const scan =
    markdown && text.includes('](') ? text.split('\n').map(stripMdLinkMetaLine).join('\n') : text;
  const re = markdown ? RE_HTML_MD : RE_HTML;
  re.lastIndex = 0;
  for (let m = re.exec(scan); m; m = re.exec(scan)) {
    const name = m[2];
    if (name === undefined) continue;
    const tag = name.toLowerCase();
    if (tag === 'img' ? images : !HTML_ONLY_TAGS.has(tag)) continue;
    // Bare mixed-case `<Style>` / `<Script>` / `<Table>` is a generic type, not HTML (D619, D801).
    if (!m[1] && m[3] === '' && name !== tag && name !== name.toUpperCase()) continue;
    return true;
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

/**
 * {@link labelSource} of `label` with `options` and `ctx.config`, giving the render its
 * {@link MARKDOWN_NOT_READ} warning when the label is plain and holds emphasis marks, a Markdown
 * link, or (when `ctx.config.imageLabels` is true) a Markdown image, and its
 * {@link HTML_NOT_RENDERED} warning when the label holds an HTML-only tag (or `<img>` while
 * `imageLabels` is off) in SVG output without a whole-label HTML provider. Call it for every
 * label, in place of `labelSource`. Both warnings deduplicate once per render through
 * `ctx.inline.warn`, which the API always sets.
 */
export function readLabel(
  label: string,
  options: LabelSourceOptions | undefined,
  ctx: MarkdownWarningContext
): LabelSource {
  if (plainAsWritten(label, options, ctx.config)) return { text: label, markup: 'plain' };
  const source = labelSource(label, options, ctx.config);
  if (source.markup === 'plain' && !RE_MAY_WARN.test(source.text)) return source;
  const images = ctx.config.imageLabels === true;
  const warn = ctx.inline?.warn ?? ctx.warn;
  if (source.markup === 'plain' && hasMarkdown(source.text, images)) warn(MARKDOWN_NOT_READ);
  if (
    !ctx.inline?.boxer &&
    !ctx.inline?.link?.ascii &&
    hasHtmlOnlyTag(source.text, source.markup === 'markdown', images)
  ) {
    warn(HTML_NOT_RENDERED);
  }
  return source;
}

/** Context fields read by {@link layoutReadLabel}. */
export type ReadLayoutContext = MarkdownWarningContext & {
  readonly measurer: Measurer;
};

/** Base layout options accepted by {@link layoutReadLabel} (`markup` and `style` come from the reader). */
export type ReadLayoutBase = Omit<LabelOptions, 'markup' | 'style'>;

/**
 * Reads `text` through the D797 label handler ({@link readLabel}) and lays it out with
 * {@link layoutLabel}, taking the plain-label fast path when `text` needs no preprocessing or
 * warnings and has no extra style bits (D797, D799).
 */
export function layoutReadLabel(
  text: string,
  font: FontKey,
  maxWidth: number,
  ctx: ReadLayoutContext,
  base: ReadLayoutBase,
  options?: LabelSourceOptions & { readonly style?: number }
): MeasuredLabel {
  const style = options?.style ?? 0;
  const raw = base as LabelOptions;
  const cleanBase = raw.markup === undefined && raw.style === undefined;
  if (style === 0 && cleanBase && plainAsWritten(text, options, ctx.config)) {
    return layoutLabel(text, font, maxWidth, ctx.measurer, base);
  }
  const source = readLabel(text, options, ctx);
  const unwrapped = source.markup === 'markdown' && ctx.config.markdownAutoWrap === false;
  const opts =
    style === 0 && cleanBase && source.markup === 'plain'
      ? base
      : { ...base, markup: source.markup, style };
  return layoutLabel(source.text, font, unwrapped ? Infinity : maxWidth, ctx.measurer, opts);
}

/** {@link readLabel} for a caller that has its `labelSource` already: warns, returns nothing. */
export const warnMarkdownOutside = (
  label: string,
  options: LabelSourceOptions | undefined,
  ctx: MarkdownWarningContext
): void => void readLabel(label, options, ctx);
