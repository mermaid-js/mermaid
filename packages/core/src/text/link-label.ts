// Linear-time scanners for inline HTML `<a …>` / `</a>` and Markdown `[text](url)` /
// `![alt](url)` in labels. URLs pass through `checkUrl` and targets through `checkLinkTarget`.
import { checkLinkTarget, checkUrl } from '../svg/url.ts';
import type { LabelLink } from '../svg/writer.ts';
import { decodeEntities } from './entities.ts';
import type { InlineSpans, LinkLabelConfig } from './inline.ts';

/** HTML attribute matcher shared with `image-label.ts`. */
export const RE_ATTR = /([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>`]+)))?/g;
const RE_A_OPEN = /<a(?=[\s>])/iy;
const RE_A_CLOSE = /<\/a\s*>/iy;
const RE_ESCAPABLE = /[!-/:-@[-`{-~]/;
const RE_UNESCAPE = /\\([!-/:-@[-`{-~])/g;
const MAX_PARENS = 32;

const ASCII_LINK = {
  code: 'ASCII_DROPPED',
  feature: 'link',
  message: 'Text output has no links (<a>): shown as plain text.',
} as const;

/** Context passed from `layoutLabel` to link scanners. */
export interface LinkLabelContext {
  readonly cfg: LinkLabelConfig;
  readonly warn?: InlineSpans['warn'];
  readonly anchor: { open: boolean; link?: LabelLink };
  used: boolean;
}

/** Lazy per-line index cache keeping `<tag>` and `[text](url)` scanning strictly O(n). */
export interface LineMarks {
  lastGt?: number;
  lastParen?: number;
  brackets?: ReadonlyMap<number, number>;
}

const DEFAULT_LINK_CONFIG: LinkLabelConfig = { securityLevel: 'strict', ascii: false };

/** Builds a per-label link context from `LabelOptions.inline`, or `undefined` when disabled. */
export function linkContext(inline: InlineSpans | undefined): LinkLabelContext | undefined {
  const cfg = inline ? inline.link : DEFAULT_LINK_CONFIG;
  return cfg ? { cfg, warn: inline?.warn, anchor: { open: false }, used: false } : undefined;
}

/** `LabelBox.onNestedLink` callback when a label used inline links and has a warning sink. */
export function nestedLinkWarn(ctx: LinkLabelContext | undefined): (() => void) | undefined {
  const warn = ctx?.used ? ctx.warn : undefined;
  return (
    warn &&
    (() =>
      warn({
        code: 'NESTED_LINK',
        message: 'Inline label link was flattened inside an enclosing node link.',
      }))
  );
}

/** Lazily computed index of the last `>` on `source`. */
export const lastGtOf = (source: string, marks: LineMarks): number =>
  (marks.lastGt ??= source.lastIndexOf('>'));

/** Lazily computed index of the last `)` on `source`. */
export const lastParenOf = (source: string, marks: LineMarks): number =>
  (marks.lastParen ??= source.lastIndexOf(')'));

/** Lazily computed `[` to `]` pair map for `source`. */
export const bracketsOf = (source: string, marks: LineMarks): ReadonlyMap<number, number> =>
  (marks.brackets ??= bracketMap(source));

const isWs = (ch: string): boolean => ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r';

/** Index right after the closing `>` of a tag starting at `at`, or -1 if unclosed. */
export function tagEnd(source: string, at: number, bodyStart: number, lastGt: number): number {
  if (at >= lastGt) return -1;
  let quote = '';
  for (let i = bodyStart; i < source.length; i++) {
    const ch = source[i] as string;
    if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i + 1;
    } else if (ch === '<') {
      return -1;
    }
  }
  return -1;
}

function resolveLink(
  href: string | undefined,
  target: string | undefined,
  title: string | undefined,
  ctx: LinkLabelContext
): LabelLink | undefined {
  if (ctx.cfg.ascii) {
    ctx.warn?.(ASCII_LINK);
    return undefined;
  }
  const raw = href?.trim();
  if (!raw) return undefined;
  const safe = checkUrl(raw, {
    securityLevel: ctx.cfg.securityLevel,
    linkSchemes: ctx.cfg.linkSchemes,
    warn: ctx.warn,
  });
  if (!safe) return undefined;
  const resolvedTarget = checkLinkTarget(target?.trim(), ctx.warn) ?? '_blank';
  ctx.used = true;
  return title
    ? { href: safe, target: resolvedTarget, title }
    : { href: safe, target: resolvedTarget };
}

function parseAnchorAttrs(body: string): { href?: string; target?: string; title?: string } {
  const attrs: { href?: string; target?: string; title?: string } = {};
  for (const m of body.matchAll(RE_ATTR)) {
    const raw = m[2] ?? m[3] ?? m[4];
    if (raw === undefined) continue;
    const k = (m[1] as string).toLowerCase();
    if (k === 'href') attrs.href ??= decodeEntities(raw);
    else if (k === 'target') attrs.target ??= raw;
    else if (k === 'title') attrs.title ??= decodeEntities(raw);
  }
  return attrs;
}

function anchorOpenAt(
  source: string,
  at: number,
  lastGt: number,
  ctx: LinkLabelContext
): { readonly next: number; readonly link?: LabelLink } | undefined {
  RE_A_OPEN.lastIndex = at;
  if (!RE_A_OPEN.test(source)) return undefined;
  const next = tagEnd(source, at, at + 2, lastGt);
  if (next < 0) return undefined;
  const { href, target, title } = parseAnchorAttrs(source.slice(at + 2, next - 1));
  return { next, link: resolveLink(href, target, title, ctx) };
}

function anchorCloseAt(source: string, at: number): number {
  RE_A_CLOSE.lastIndex = at;
  const m = RE_A_CLOSE.exec(source);
  return m ? at + m[0].length : 0;
}

function bracketMap(source: string): ReadonlyMap<number, number> {
  const stack: number[] = [];
  const pairs = new Map<number, number>();
  for (let i = 0; i < source.length; i++) {
    const ch = source[i] as string;
    if (ch === '\\') {
      i++;
    } else if (ch === '`') {
      const end = source.indexOf('`', i + 1);
      if (end > i + 1) i = end;
    } else if (ch === '[') {
      stack.push(i);
    } else if (ch === ']' && stack.length > 0) {
      pairs.set(stack.pop() as number, i);
    }
  }
  return pairs;
}

function skipSpaces(source: string, from: number): number {
  let i = from;
  while (i < source.length && (source[i] === ' ' || source[i] === '\t')) i++;
  return i;
}

const escapedAt = (source: string, i: number): string | undefined =>
  source[i] === '\\' && RE_ESCAPABLE.test(source[i + 1] ?? '') ? source[i + 1] : undefined;

const isLineBreak = (ch: string): boolean => ch === '\n' || ch === '\r';

function scanAngleDest(source: string, from: number): { dest: string; next: number } | undefined {
  let dest = '';
  for (let i = from + 1; i < source.length; i++) {
    const ch = source[i] as string;
    if (ch === '>') return { dest, next: i + 1 };
    if (ch === '<' || isLineBreak(ch)) return undefined;
    const esc = escapedAt(source, i);
    dest += esc ?? ch;
    if (esc !== undefined) i++;
  }
  return undefined;
}

function scanBareDest(source: string, from: number): { dest: string; next: number } | undefined {
  let dest = '';
  let depth = 0;
  let i = from;
  for (; i < source.length; i++) {
    const ch = source[i] as string;
    if (isWs(ch) || (ch === ')' && depth === 0)) break;
    const esc = escapedAt(source, i);
    if (esc !== undefined) {
      dest += esc;
      i++;
      continue;
    }
    depth += Number(ch === '(') - Number(ch === ')');
    if (depth > MAX_PARENS) return undefined;
    dest += ch;
  }
  return depth === 0 ? { dest, next: i } : undefined;
}

function scanTitle(source: string, from: number): { title: string; next: number } | undefined {
  const quote = source[from];
  if (quote !== '"' && quote !== "'") return undefined;
  let title = '';
  for (let i = from + 1; i < source.length; i++) {
    const ch = source[i] as string;
    if (ch === quote) return { title, next: i + 1 };
    if (isLineBreak(ch)) return undefined;
    const esc = escapedAt(source, i);
    title += esc ?? ch;
    if (esc !== undefined) i++;
  }
  return undefined;
}

/** Parses Markdown `[label](dest "title")` starting at `[` (`at`), or `undefined`. */
export function mdLinkAt(
  source: string,
  at: number,
  brackets: ReadonlyMap<number, number>,
  lastParen: number
):
  | {
      readonly label: string;
      readonly dest: string;
      readonly title?: string;
      readonly next: number;
    }
  | undefined {
  if (at >= lastParen) return undefined;
  const close = brackets.get(at);
  if (close === undefined || source[close + 1] !== '(') return undefined;
  const start = skipSpaces(source, close + 2);
  const parsed = source[start] === '<' ? scanAngleDest(source, start) : scanBareDest(source, start);
  if (!parsed || parsed.dest.trim() === '') return undefined;
  let p = skipSpaces(source, parsed.next);
  let title: string | undefined;
  if (p > parsed.next && (source[p] === '"' || source[p] === "'")) {
    const t = scanTitle(source, p);
    if (!t) return undefined;
    title = decodeEntities(t.title);
    p = skipSpaces(source, t.next);
  }
  if (source[p] !== ')') return undefined;
  return {
    label: source.slice(at + 1, close),
    dest: decodeEntities(parsed.dest),
    title,
    next: p + 1,
  };
}

/** Handles Markdown `[label](dest "title")` at `[` (`i`), resolving its link if allowed. */
export function readMdLink(
  source: string,
  i: number,
  marks: LineMarks,
  ctx: LinkLabelContext | undefined,
  mdLink: LabelLink | null | undefined
): { readonly label: string; readonly link?: LabelLink; readonly next: number } | undefined {
  if (!ctx || mdLink !== undefined || ctx.anchor.open) return undefined;
  const found = mdLinkAt(source, i, bracketsOf(source, marks), lastParenOf(source, marks));
  if (!found || found.label === '') return undefined;
  return {
    label: found.label,
    link: resolveLink(found.dest, undefined, found.title, ctx),
    next: found.next,
  };
}
/** Unescapes backslash-escaped punctuation and HTML entities in Markdown image alt text. */
export const unescapeAlt = (alt: string): string | undefined =>
  decodeEntities(alt.replace(RE_UNESCAPE, '$1')) || undefined;

/** Handles `<a …>` and `</a>` at `i`, updating `ctx.anchor` and flushing before transitions. */
export function scanAnchorAt(
  source: string,
  i: number,
  marks: LineMarks,
  ctx: LinkLabelContext | undefined,
  mdLink: LabelLink | null | undefined,
  flush: () => void
): number {
  if (!ctx) return 0;
  const { anchor } = ctx;
  if (anchor.open && mdLink === undefined) {
    const end = anchorCloseAt(source, i);
    if (end > 0) {
      flush();
      anchor.open = false;
      anchor.link = undefined;
      return end;
    }
  }
  if (mdLink !== undefined || anchor.open) return 0;
  const found = anchorOpenAt(source, i, lastGtOf(source, marks), ctx);
  if (!found) return 0;
  flush();
  anchor.open = true;
  anchor.link = found.link;
  return found.next;
}
