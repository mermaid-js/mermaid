// Inline markup scanner for label layout (DESIGN §5.3, D562, D566, D710): turns one source line
// into styled pieces for HTML subset tags, character references, markdown emphasis, inline code,
// backslash escapes and inline-box placeholders.
import type { LabelBoxSpan } from '../svg/writer.ts';
import { entityAt } from './entities.ts';
import { PLACEHOLDER } from './inline.ts';
import type { LabelMarkup } from './label.ts';
import { Style, type StyleBits } from './measurer.ts';

export interface Piece {
  text: string;
  style: StyleBits;
  /** Set on an inline box's piece, whose text is one placeholder character. */
  box?: LabelBoxSpan;
}

/** How many of the drawn tags are open, per style bit. HTML tags stay open across line breaks. */
export type Tags = Record<StyleBits, number>;

// The tags that are drawn (D566, D710), with the `Style` bit each sets: Bold 1, Italic 2,
// Sub 8, Sup 16, Underline 32, Strike 64 (as numbers, which keeps core small).
const TAG_STYLE: Readonly<Record<string, StyleBits>> = {
  b: 1,
  strong: 1,
  i: 2,
  em: 2,
  sub: 8,
  sup: 16,
  u: 32,
  ins: 32,
  s: 64,
  strike: 64,
  del: 64,
};

// A tag read as a tag: one of `TAG_STYLE`, or a `<br>` that `RE_MD_BREAK` has not made a break
// (`</br>`, `<br class="x">`), which draws nothing. Any other text shaped like a tag, `<img>`,
// `<span>` and `<script>…</script>` included, is drawn as written (#1440, #1368).
const RE_TAG = new RegExp(
  `<(\\/?)(br|${Object.keys(TAG_STYLE).join('|')})(?:\\s[^<>]*)?\\/?>`,
  'iy'
);

const RE_ESCAPABLE = /[!-/:-@[-`{-~]/;
const RE_WORD = /\w/;

/** The drawn tag that starts at `i`, or null. */
function tagAt(source: string, i: number): RegExpExecArray | null {
  RE_TAG.lastIndex = i;
  return RE_TAG.exec(source);
}

/**
 * The length (1, or 2 for bold) of the emphasis mark `ch` at `i` when it opens or closes
 * emphasis, given the bits `marked` already open; 0 when it is plain text.
 */
export function emphasisAt(source: string, i: number, ch: string, marked: number): number {
  const double = source[i + 1] === ch;
  const len = double ? 2 : 1;
  const prev = source[i - 1] ?? ' ';
  const next = source[i + len] ?? ' ';
  const opening = (marked & (double ? Style.Bold : Style.Italic)) === 0;
  const can = opening
    ? next.trim() !== '' && source.includes(double ? ch + ch : ch, i + len + 1)
    : prev.trim() !== '';
  const intraWord = ch === '_' && RE_WORD.test(prev) && RE_WORD.test(next);
  return can && !intraWord ? len : 0;
}

interface InlineState {
  readonly source: string;
  readonly base: StyleBits;
  readonly tags: Tags;
  readonly markdown: boolean;
  readonly emphasis: boolean;
  readonly boxes: readonly LabelBoxSpan[] | undefined;
  readonly out: Piece[];
  text: string;
  style: StyleBits;
  marked: number;
}

const boxAt = (boxes: readonly LabelBoxSpan[] | undefined, ch: string): LabelBoxSpan | undefined =>
  boxes?.[ch.charCodeAt(0) - PLACEHOLDER];

function flushInline(s: InlineState): void {
  if (s.text === '') return;
  s.out.push({ text: s.text, style: s.style });
  s.text = '';
}

function restyleInline(s: InlineState): void {
  let next = s.base | s.marked;
  for (const bit in s.tags) if ((s.tags[bit] as number) > 0) next |= +bit;
  if (next === s.style) return;
  flushInline(s);
  s.style = next;
}

// Pushes source text in one style, its box placeholders as box pieces. Only placeholders in
// the source are boxes: a character reference is decoded into `text` and never reaches here.
function pushSource(s: InlineState, src: string, style: StyleBits): void {
  let chunk = '';
  for (const ch of src) {
    const box = boxAt(s.boxes, ch);
    if (box === undefined) {
      chunk += ch;
      continue;
    }
    if (chunk !== '') s.out.push({ text: chunk, style });
    s.out.push({ text: ch, style, box });
    chunk = '';
  }
  if (chunk !== '') s.out.push({ text: chunk, style });
}

function scanTag(s: InlineState, i: number): number {
  const m = tagAt(s.source, i);
  if (!m) return 0;
  const bit = TAG_STYLE[(m[2] as string).toLowerCase()];
  if (bit !== undefined) s.tags[bit] = Math.max(0, (s.tags[bit] ?? 0) + (m[1] === '/' ? -1 : 1));
  restyleInline(s);
  return i + m[0].length;
}

function scanEntity(s: InlineState, i: number): number {
  const entity = entityAt(s.source, i);
  if (!entity) return 0;
  s.text += entity[0];
  return i + entity[1];
}

function scanEscape(s: InlineState, i: number): number {
  if (!s.markdown || !RE_ESCAPABLE.test(s.source[i + 1] ?? '')) return 0;
  s.text += s.source[i + 1];
  return i + 2;
}

function scanCode(s: InlineState, i: number): number {
  if (!s.markdown) return 0;
  const end = s.source.indexOf('`', i + 1);
  if (end <= i + 1) return 0;
  flushInline(s);
  pushSource(s, s.source.slice(i + 1, end), s.style | Style.Mono);
  return end + 1;
}

function scanEmphasis(s: InlineState, i: number, ch: string): number {
  if (!s.emphasis) return 0;
  const len = emphasisAt(s.source, i, ch, s.marked);
  if (len === 0) return 0;
  s.marked ^= len === 2 ? Style.Bold : Style.Italic;
  restyleInline(s);
  return i + len;
}

function scanMarkup(s: InlineState, i: number, ch: string): number {
  if (ch === '<') return scanTag(s, i);
  if (ch === '&') return scanEntity(s, i);
  if (ch === '\\') return scanEscape(s, i);
  if (ch === '`') return scanCode(s, i);
  if (ch === '*' || ch === '_') return scanEmphasis(s, i, ch);
  return 0;
}

function stepInline(s: InlineState, i: number): number {
  const ch = s.source[i] as string;
  const box = boxAt(s.boxes, ch);
  if (box !== undefined) {
    flushInline(s);
    s.out.push({ text: ch, style: s.style, box });
    return i + 1;
  }
  const next = scanMarkup(s, i, ch);
  if (next > 0) return next;
  s.text += ch;
  return i + 1;
}

/**
 * Splits one line of source into styled pieces: HTML subset tags and character references, in
 * the `emphasis` and `markdown` modes emphasis, and in `markdown` inline code and backslash
 * escapes. Emphasis stays in its line.
 */
export function inline(
  source: string,
  base: StyleBits,
  tags: Tags,
  markup: LabelMarkup | undefined,
  boxes?: readonly LabelBoxSpan[]
): Piece[] {
  const markdown = markup === 'markdown';
  const s: InlineState = {
    source,
    base,
    tags,
    markdown,
    emphasis: markdown || markup === 'emphasis',
    boxes,
    out: [],
    text: '',
    style: base,
    marked: 0,
  };
  restyleInline(s);
  for (let i = 0; i < source.length; ) i = stepInline(s, i);
  flushInline(s);
  return s.out;
}
