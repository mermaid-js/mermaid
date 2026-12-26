// Linear-time scanners for inline HTML `<a …>` / `</a>` and Markdown `[text](url)` /
// `![alt](url)` in labels. URLs pass through `checkUrl` and targets through `checkLinkTarget`.
import { checkLinkTarget, checkUrl } from '../svg/url.ts';
import type { LabelLink } from '../svg/writer.ts';
import { decodeEntities, decodeXmlEntities } from './entities.ts';
import type { InlineSpans, LinkLabelConfig } from './inline.ts';

/** ASCII punctuation escapable by `\` in Markdown labels (shared with `label.ts` & `image-label.ts`). */
export const RE_ESCAPABLE = /[!-/:-@[-`{-~]/;
/** One HTML attribute: its name, and its value double-quoted, single-quoted or bare. */
export const RE_ATTR =
  /([^ \t\n\f\r/"'>=]+)(?:[ \t\n\f\r]*=[ \t\n\f\r]*(?:"([^"]*)"|'([^']*)'|([^ \t\n\f\r<>]+)))?/g;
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

/** Parsed Markdown `[label](dest "title")` span returned by {@link mdLinkAt}. */
export type MdLink = readonly [
  label: string,
  dest: string,
  title: string | undefined,
  next: number,
];

/** Lazy per-line index cache keeping `<tag>` and `[text](url)` scanning strictly O(n). */
export interface LineMarks {
  lastGt?: number;
  lastParen?: number;
  links?: ReadonlyMap<number, MdLink>;
}

/** Builds a per-label link context from `LabelOptions.inline`, or `undefined` when disabled. */
export function linkContext(inline: InlineSpans | undefined): LinkLabelContext | undefined {
  return inline?.link
    ? { cfg: inline.link, warn: inline.warn, open: false, used: false }
    : undefined;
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

function isHtmlSpace(ch: string): boolean {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f';
}

// state: '' = outside value, '"'/"'" = inside quote, '=' = awaiting value, 'u' = unquoted value
function nextTagState(state: string, ch: string): string {
  if (state === '"' || state === "'") return ch === state ? '' : state;
  if (state === '=') {
    if (ch === '"' || ch === "'") return ch;
    return isHtmlSpace(ch) ? '=' : 'u';
  }
  if (state === 'u') return isHtmlSpace(ch) ? '' : 'u';
  return ch === '=' ? '=' : '';
}

/** Index right after the closing `>` of a tag starting at `at`, or -1 if unclosed. */
export function tagEnd(
  source: string,
  at: number,
  bodyStart: number,
  marks: LineMarks,
  stopAt?: string
): number {
  if (at >= (marks.lastGt ??= source.lastIndexOf('>'))) return -1;
  let state = '';
  for (let i = bodyStart; i < source.length; i++) {
    const ch = source[i] as string;
    if (state !== '"' && state !== "'") {
      if (ch === '>') return i + 1;
      if (ch === '<' || ch === stopAt) return -1;
    }
    state = nextTagState(state, ch);
  }
  return -1;
}

/** Parses HTML tag attributes into a lowercased null-prototype map (first occurrence wins). */
export function parseTagAttrs(body: string): Record<string, string | undefined> {
  const attrs = Object.create(null) as Record<string, string | undefined>;
  for (const m of body.matchAll(RE_ATTR)) {
    attrs[(m[1] as string).toLowerCase()] ??= m[2] ?? m[3] ?? m[4] ?? '';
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
  const safe = checkUrl(raw, { ...ctx.cfg, warn: ctx.warn });
  if (!safe) return undefined;
  const t = checkLinkTarget(target?.trim(), ctx.warn) ?? '_blank';
  ctx.used = true;
  return title ? { href: safe, target: t, title } : { href: safe, target: t };
}

function htmlTagEnd(source: string, i: number, marks: LineMarks): number {
  RE_HTML_TAG.lastIndex = i;
  if (!RE_HTML_TAG.test(source)) return i;
  const end = tagEnd(source, i, RE_HTML_TAG.lastIndex, marks, ']');
  return end > 0 ? end - 1 : i;
}

function skipInBracket(source: string, i: number, ch: string, marks: LineMarks): number {
  if (ch === '\\') return i + 1;
  if (ch === '`') {
    const end = source.indexOf('`', i + 1);
    return end > i + 1 ? end : i;
  }
  return ch === '<' ? htmlTagEnd(source, i, marks) : i;
}

function bracketMap(source: string, marks: LineMarks): ReadonlyMap<number, MdLink> {
  const stack: number[] = [];
  const links = new Map<number, MdLink>();
  const lastParen = (marks.lastParen ??= source.lastIndexOf(')'));
  for (let i = 0; i < source.length; i++) {
    const ch = source[i] as string;
    if (ch === '[') {
      stack.push(i);
    } else if (ch === ']' && stack.length > 0) {
      const open = stack.pop() as number;
      const tail = i < lastParen && source[i + 1] === '(' ? mdLinkTail(source, i + 2) : undefined;
      if (tail) {
        links.set(open, [source.slice(open + 1, i), tail[0], tail[1], tail[2]]);
        i = tail[2] - 1;
      }
    } else {
      i = skipInBracket(source, i, ch, marks);
    }
  }
  return links;
}

function skipSpaces(source: string, from: number): number {
  let i = from;
  while (source[i] === ' ' || source[i] === '\t') i++;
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
    if (/\s/.test(ch) || (ch === ')' && depth === 0)) break;
    const esc = escapedAt(source, i);
    if (esc !== undefined) {
      dest += esc;
      i++;
      continue;
    }
    depth += +(ch === '(') - +(ch === ')');
    if (depth > MAX_PARENS) return undefined;
    dest += ch;
  }
  return depth === 0 ? [dest, i] : undefined;
}

function mdLinkTail(
  source: string,
  from: number
): readonly [dest: string, title: string | undefined, next: number] | undefined {
  const s = skipSpaces(source, from);
  const dest = source[s] === '<' ? scanDelimited(source, s, '>', '<') : scanBareDest(source, s);
  if (!dest || dest[0].trim() === '') return undefined;
  const p = skipSpaces(source, dest[1]);
  const q = source[p];
  let title: string | undefined;
  let end = p;
  if (p > dest[1] && (q === '"' || q === "'")) {
    const t = scanDelimited(source, p, q);
    if (!t) return undefined;
    title = decodeEntities(t[0]);
    end = skipSpaces(source, t[1]);
  }
  return source[end] === ')' ? [decodeXmlEntities(dest[0]), title, end + 1] : undefined;
}

/** Parses Markdown `[label](dest "title")` starting at `[` (`at`), or `undefined`. */
export const mdLinkAt = (source: string, at: number, marks: LineMarks): MdLink | undefined =>
  at < (marks.lastParen ??= source.lastIndexOf(')'))
    ? (marks.links ??= bracketMap(source, marks)).get(at)
    : undefined;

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
    if (!RE_A_CLOSE.test(source)) return 0;
    flush();
    ctx.open = false;
    ctx.link = undefined;
    return RE_A_CLOSE.lastIndex;
  }
  RE_A_OPEN.lastIndex = i;
  const next = RE_A_OPEN.test(source) ? tagEnd(source, i, i + 2, marks) : -1;
  if (next < 0) return 0;
  const a = parseTagAttrs(source.slice(i + 2, next - 1));
  flush();
  ctx.open = true;
  ctx.link = resolveLink(
    a.href && decodeXmlEntities(a.href),
    a.target,
    a.title && decodeEntities(a.title),
    ctx
  );
  return next;
}
