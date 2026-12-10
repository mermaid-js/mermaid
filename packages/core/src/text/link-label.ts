// Linear-time scanners for inline HTML `<a …>` / `</a>` and Markdown `[text](url)` /
// `![alt](url)` in labels. URLs pass through `checkUrl` and targets through `checkLinkTarget`.
import { checkLinkTarget, checkUrl } from '../svg/url.ts';
import type { LabelLink } from '../svg/writer.ts';
import { decodeEntities } from './entities.ts';
import type { InlineSpans, LinkLabelConfig } from './inline.ts';

/** ASCII punctuation escapable by `\` in Markdown labels (shared with `label.ts` & `image-label.ts`). */
export const RE_ESCAPABLE = /[!-/:-@[-`{-~]/;
const RE_ATTR = /([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>`]+)))?/g;
const RE_A_OPEN = /<a(?=[\s>])/iy;
const RE_A_CLOSE = /<\/a\s*>/iy;
const RE_HTML_TAG = /<[a-zA-Z][\w:-]*(?=[\s/>])/y;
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
  open: boolean;
  link?: LabelLink;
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
  return cfg ? { cfg, warn: inline?.warn, open: false, used: false } : undefined;
}

/** `LabelBox.onNestedLink` callback when a label used inline links or provider boxes. */
export function nestedLinkWarn(
  ctx: LinkLabelContext | undefined,
  hasProviderBoxes = false
): (() => void) | undefined {
  const warn = ctx?.used || hasProviderBoxes ? ctx?.warn : undefined;
  return (
    warn &&
    (() =>
      warn({
        code: 'NESTED_LINK',
        message: 'Inline label link was flattened inside an enclosing node link.',
      }))
  );
}

const isWs = (ch: string): boolean => ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r';

/** Index right after the closing `>` of a tag starting at `at`, or -1 if unclosed. */
export function tagEnd(source: string, at: number, bodyStart: number, marks: LineMarks): number {
  if (at >= (marks.lastGt ??= source.lastIndexOf('>'))) return -1;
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

/** Parses HTML tag attributes into a lowercased null-prototype map (first occurrence wins). */
export function parseTagAttrs(body: string): Record<string, string | undefined> {
  const attrs = Object.create(null) as Record<string, string | undefined>;
  for (const m of body.matchAll(RE_ATTR)) {
    const raw = m[2] ?? m[3] ?? m[4];
    if (raw !== undefined) attrs[(m[1] as string).toLowerCase()] ??= raw;
  }
  return attrs;
}

function resolveLink(
  href: string | undefined,
  target: string | undefined,
  title: string | undefined,
  ctx: LinkLabelContext
): LabelLink | undefined {
  const raw = href?.trim();
  if (!raw) return undefined;
  if (ctx.cfg.ascii) {
    ctx.warn?.(ASCII_LINK);
    return undefined;
  }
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

function anchorOpenAt(
  source: string,
  at: number,
  marks: LineMarks,
  ctx: LinkLabelContext
): readonly [link: LabelLink | undefined, next: number] | undefined {
  RE_A_OPEN.lastIndex = at;
  if (!RE_A_OPEN.test(source)) return undefined;
  const next = tagEnd(source, at, at + 2, marks);
  if (next < 0) return undefined;
  const attrs = parseTagAttrs(source.slice(at + 2, next - 1));
  return [
    resolveLink(
      attrs.href && decodeEntities(attrs.href, true),
      attrs.target,
      attrs.title && decodeEntities(attrs.title),
      ctx
    ),
    next,
  ];
}

function skipInBracket(source: string, i: number, ch: string, marks: LineMarks): number {
  if (ch === '\\') return i + 1;
  if (ch === '`') {
    const end = source.indexOf('`', i + 1);
    return end > i + 1 ? end : i;
  }
  if (ch === '<') {
    RE_HTML_TAG.lastIndex = i;
    const m = RE_HTML_TAG.exec(source);
    const end = m ? tagEnd(source, i, i + m[0].length, marks) : -1;
    return end > 0 ? end - 1 : i;
  }
  return i;
}

function bracketMap(source: string, marks: LineMarks): ReadonlyMap<number, number> {
  const stack: number[] = [];
  const pairs = new Map<number, number>();
  const lastParen = (marks.lastParen ??= source.lastIndexOf(')'));
  for (let i = 0; i < source.length; i++) {
    const ch = source[i] as string;
    if (ch === '[') {
      stack.push(i);
    } else if (ch === ']' && stack.length > 0) {
      pairs.set(stack.pop() as number, i);
      const tail = i < lastParen && source[i + 1] === '(' ? mdLinkTail(source, i + 2) : undefined;
      if (tail) i = tail[2] - 1;
    } else {
      i = skipInBracket(source, i, ch, marks);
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

function scanDelimited(
  source: string,
  from: number,
  end: string,
  forbid?: string
): readonly [text: string, next: number] | undefined {
  let out = '';
  for (let i = from + 1; i < source.length; i++) {
    const ch = source[i] as string;
    if (ch === end) return [out, i + 1];
    if (ch === forbid || ch === '\n' || ch === '\r') return undefined;
    const esc = escapedAt(source, i);
    out += esc ?? ch;
    if (esc !== undefined) i++;
  }
  return undefined;
}

function scanBareDest(
  source: string,
  from: number
): readonly [dest: string, next: number] | undefined {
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
  return depth === 0 ? [dest, i] : undefined;
}

function scanDest(source: string, from: number): readonly [dest: string, next: number] | undefined {
  const start = skipSpaces(source, from);
  const res =
    source[start] === '<' ? scanDelimited(source, start, '>', '<') : scanBareDest(source, start);
  return res && res[0].trim() !== '' ? res : undefined;
}

function scanOptTitle(
  source: string,
  afterDest: number
): readonly [title: string | undefined, end: number] | undefined {
  const p = skipSpaces(source, afterDest);
  const q = source[p];
  if (p === afterDest || (q !== '"' && q !== "'")) return [undefined, p];
  const t = scanDelimited(source, p, q);
  return t && [decodeEntities(t[0]), skipSpaces(source, t[1])];
}

function mdLinkTail(
  source: string,
  from: number
): readonly [dest: string, title: string | undefined, next: number] | undefined {
  const dest = scanDest(source, from);
  if (!dest) return undefined;
  const tail = scanOptTitle(source, dest[1]);
  if (!tail || source[tail[1]] !== ')') return undefined;
  return [decodeEntities(dest[0], true), tail[0], tail[1] + 1];
}

/** Parses Markdown `[label](dest "title")` starting at `[` (`at`), or `undefined`. */
export function mdLinkAt(
  source: string,
  at: number,
  marks: LineMarks
): readonly [label: string, dest: string, title: string | undefined, next: number] | undefined {
  if (at >= (marks.lastParen ??= source.lastIndexOf(')'))) return undefined;
  const close = (marks.brackets ??= bracketMap(source, marks)).get(at);
  if (close === undefined || source[close + 1] !== '(') return undefined;
  const tail = mdLinkTail(source, close + 2);
  if (!tail) return undefined;
  return [source.slice(at + 1, close), tail[0], tail[1], tail[2]];
}

/** Handles Markdown `[label](dest "title")` at `[` (`i`), resolving its link if allowed. */
export function readMdLink(
  source: string,
  i: number,
  marks: LineMarks,
  ctx: LinkLabelContext | undefined
): readonly [label: string, link: LabelLink | undefined, next: number] | undefined {
  if (!ctx || ctx.open) return undefined;
  const found = mdLinkAt(source, i, marks);
  if (!found || found[0] === '') return undefined;
  return [found[0], resolveLink(found[1], undefined, found[2], ctx), found[3]];
}

/** Handles `<a …>` and `</a>` at `i`, updating `ctx` and flushing before transitions. */
export function scanAnchorAt(
  source: string,
  i: number,
  marks: LineMarks,
  ctx: LinkLabelContext | undefined,
  flush: () => void
): number {
  if (!ctx) return 0;
  if (ctx.open) {
    RE_A_CLOSE.lastIndex = i;
    const m = RE_A_CLOSE.exec(source);
    if (!m) return 0;
    flush();
    ctx.open = false;
    ctx.link = undefined;
    return i + m[0].length;
  }
  const found = anchorOpenAt(source, i, marks, ctx);
  if (!found) return 0;
  flush();
  ctx.open = true;
  ctx.link = found[0];
  return found[1];
}
