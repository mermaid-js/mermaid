// cspell:words kinsoku
// Label layout (DESIGN §5.3, R-TEXT-1…3, R-TEXT-8, R-TEXT-11). Turns label source into lines of
// styled runs, measured through the injected Measurer, ready to emit as <text>/<tspan>.
import type { LabelBox, LabelBoxSpan, LabelLink, LabelSpan } from '../svg/writer.ts';
import type { Attrs, SafeValue } from '../svg/types.ts';
import { entityAt } from './entities.ts';
import { formattingTagAt, TAG_STYLE } from './formatting-tag.ts';
import {
  imageContext,
  imgTagAt,
  mdImageAt,
  type ImageLabelContext,
  type ImgTagResult,
} from './image-label.ts';
import { PLACEHOLDER, type InlineSpans, type LabelBoxes, type LabelHow } from './inline.ts';
import {
  RE_ESCAPABLE,
  linkContext,
  nestedLinkWarn,
  readMdLink,
  scanAnchorAt,
  type LineMarks,
  type LinkLabelContext,
} from './link-label.ts';
import { SPACE } from '../parser-kit/char-codes.ts';
import {
  SMALLER,
  Style,
  type FontKey,
  type Measurer,
  type StyleBits,
  type VerticalMetrics,
} from './measurer.ts';
import { SLICE, UNITS, glyphEnd, unitsWidth, type SliceMeasurer, type Units } from './table.ts';

/**
 * A run of text drawn in one style, or an inline box (`kind: 'box'`, D177) whose `text` is its
 * source as written. `width` is its advance in px.
 */
export interface Run extends LabelSpan {
  readonly style: StyleBits;
  readonly width: number;
}

/** An inline box in a line: a measured box an extension drew for a delimited span. */
export type BoxRun = Run & LabelBoxSpan;

/**
 * A laid-out label: the `LabelBox` that `SvgWriter.label()` draws, with the measurements
 * layout needs.
 */
export interface MeasuredLabel extends LabelBox {
  /** Lines top to bottom; an empty line is an empty array. */
  readonly lines: Run[][];
  /** Offset of each line from the left edge of the box (bullet nesting and hanging indent). */
  readonly indents: number[];
  /** Width of each line, its indent included. */
  readonly widths: number[];
  /** The widest line. */
  readonly width: number;
  /** Set when the label has bullet items: the writer then draws it left-aligned. */
  readonly left?: boolean;
}

/**
 * What a label's source may hold besides text (D562). `plain`: character references, `<br>` and
 * the drawn HTML tags (`<b>`, `<i>`, `<u>`, `<s>`, `<sub>`, `<sup>` and their aliases, D710).
 * `emphasis`: plain, plus `**`, `*`, `__` and `_`. `markdown`: emphasis, plus inline code, bullet
 * items and backslash escapes.
 */
export type LabelMarkup = 'plain' | 'emphasis' | 'markdown';

/**
 * What a label names in its diagram (D699): a node, an edge (a relation between nodes) or a group
 * (a container of nodes). A whole-label provider gets it as `LabelRequest.role`.
 */
export type LabelRole = 'node' | 'edge' | 'group';

/** The side a label's lines are aligned to, where they are not centred. */
export type LabelAlign = 'left' | 'right';

/**
 * How `layoutLabel` lays a label out. A label as written is read by the label handler
 * (`labelSource`, D797), whose result gives the text and the `markup`. `minWidth` (D930) is the
 * width the diagram widens the label's shape to when the label is narrower, in px: only a
 * whole-label provider reads it (`LabelRequest.minWidth`), as core's label is as wide as its text.
 * So are `align` and `breakWords`, which tell the provider what the diagram does with core's
 * label: the side it draws the lines to, and that it leaves `keepWords` off on purpose.
 */
export interface LabelOptions extends Pick<LabelHow, 'minWidth' | 'align' | 'breakWords'> {
  /** The label's mode. Default `plain`. A markdown string (`"`…`"`) is `markdown`. */
  readonly markup?: LabelMarkup;
  /** Style bits every run starts from. Default 0. */
  readonly style?: StyleBits;
  /**
   * The render's inline-box providers (`RenderContext.inline`, D177). Without it, or with no
   * provider for a label's spans, the label is laid out as written.
   */
  readonly inline?: InlineSpans;
  /**
   * Keep a word wider than `maxWidth` whole on a line of its own, so the label is as wide as the
   * word, instead of splitting it between characters. Default false.
   */
  readonly keepWords?: boolean;
  /**
   * What the label names (D699). Only a whole-label provider reads it (`LabelRequest.role`): core
   * lays every role out the same way. Leave it out for text that is none of the three.
   */
  readonly role?: LabelRole;
}

interface Piece {
  text: string;
  style: StyleBits;
  /** Set on an inline box's piece, whose text is one placeholder character. */
  box?: LabelBoxSpan;
  /** Set on pieces inside an inline link (`<a>` or Markdown `[text](url)`). */
  link?: LabelLink;
}

interface InlineEnv {
  readonly markup: LabelMarkup | undefined;
  readonly boxes?: readonly LabelBoxSpan[];
  readonly img?: ImageLabelContext;
  readonly link?: LinkLabelContext;
}

// Anything that needs more than measuring once: markup, entities, escapes, explicit breaks,
// runs of white space and break hints.
const RE_SLOW = /[<&*_`\\\n\r\t\u00ad\u200b]| {2}/;
// White space other than the space: a plain label with any wraps on the general path.
const RE_OTHER_SPACE = /[^\S ]/;
const RE_SPACES = /[ \t]+/g;
const SHY = '\u00ad';
const ZWJ = '\u200d';
// The soft hyphen is dropped unless a line breaks at it. A zero-width space is a break hint too,
// but stays in the drawn text, as in v12 (D646).
const RE_SHY = /\u00ad/g;

// Break between any two Chinese or Japanese characters (Hangul is left out: Korean puts spaces
// between words). Kinsoku: closing punctuation sticks to the character before it and opening
// punctuation to the character after it, so neither starts or ends a line on its own.
const CJK = '\\u2e80-\\u9fff\\uf900-\\ufaff\\uff00-\\uff60';
const CLOSE =
  '、。，．：；！？）］｝」』】〕〉》〙〗ー…‥・ゝゞぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ,.:;!?)\\]}';
const OPEN = '（［｛「『【〔〈《〘〖([{';
const HINT = '\\u200b\\u00ad';
// The zero-width combining marks and variation selectors, which stay with the character before
// them, so a CJK-block emoji (〽️, ㊗️) keeps its U+FE0F and a piece ends where `glyphEnd` ends a
// glyph (D901). Marks with a width of their own (U+20D0–20FF) are glyphs of their own.
const MARKS = '\\ufe00-\\ufe0f\\u0300-\\u036f';
const RE_PIECE = new RegExp(
  `\\s*(?:[${OPEN}]*[${CJK}][${MARKS}]*(?:[${CLOSE}][${MARKS}]*)*|[^\\s${CJK}${HINT}]+[${HINT}]*[${CLOSE}]*|[${HINT}]+)\\s*|\\s+`,
  'g'
);

/**
 * The label's boxes: a whole-label provider's (D695), which is asked first, with the label's role
 * (D699), and whose box is then the label's only span, or else those of its inline spans (D177).
 */
const boxesOf = (
  raw: string,
  font: FontKey,
  maxWidth: number,
  measurer: Measurer,
  markup: LabelMarkup,
  options: LabelOptions
): LabelBoxes | undefined =>
  options.inline?.label?.(raw, font, measurer, { ...options, maxWidth, markup }) ??
  options.inline?.extract(raw, font, measurer);

const { Bold, Italic, Mono, Sub, Sup, Underline, Strike } = Style;

type LaidLines = [lines: Run[][], indents: number[], widths: number[]];

/**
 * Builds the `MeasuredLabel` box from laid-out lines, indents and widths; a label with inline
 * `boxes` may have lines grown around them.
 */
function measuredBox(
  [lines, indents, widths]: LaidLines,
  { ascent, lineHeight }: VerticalMetrics,
  hasBoxes?: boolean,
  left?: boolean,
  onNestedLink?: () => void
): MeasuredLabel {
  let width = 0;
  for (const w of widths) if (w > width) width = w;
  const baselines = hasBoxes ? grownBaselines(lines, ascent, lineHeight) : undefined;
  const res: Writable<MeasuredLabel> = {
    lines,
    indents,
    widths,
    width,
    height: baselines ? baselines.height : lines.length * lineHeight,
    lineHeight,
    baseline: ascent,
  };
  if (left) res.left = true;
  if (baselines) res.baselines = baselines.at;
  if (onNestedLink) res.onNestedLink = onNestedLink;
  return res;
}

/** Wrap one preformatted line without reading markup or collapsing interior spaces. */
export function layoutLiteralLine(
  text: string,
  font: FontKey,
  maxWidth: number,
  measurer: Measurer,
  style: StyleBits
): MeasuredLabel {
  const wrapped = wrap([mkPiece(text, style)], font, measurer, maxWidth);
  const runs = wrapped.map((line, i) => finish(line, i < wrapped.length - 1, font, measurer));
  return measuredBox([runs, runs.map(() => 0), runs.map(lineWidth)], measurer.metrics(font));
}

/**
 * Lays out a label: splits it into lines, applies the markdown and HTML subsets, and wraps
 * greedily at `maxWidth` (pass `Infinity` to wrap only at explicit breaks).
 */
export function layoutLabel(
  raw: string,
  font: FontKey,
  maxWidth: number,
  measurer: Measurer,
  options: LabelOptions = {}
): MeasuredLabel {
  const metrics = measurer.metrics(font);
  const markup = options.markup ?? 'plain';
  const spans = boxesOf(raw, font, maxWidth, measurer, markup, options);
  const src = spans?.source ?? raw;
  const text = src.trim();
  if (text === '') return measuredBox([[], [], []], metrics, Boolean(spans));
  const plain = spans ? undefined : plainLabel(src, text, font, maxWidth, measurer, options);
  if (plain) return measuredBox(plain, metrics);

  const base = options.style ?? 0;
  const lines: Run[][] = [];
  const indents: number[] = [];
  const widths: number[] = [];
  const tags: Tags = {};
  let left = false;
  const img = imageContext(options.inline, font, metrics, spans?.boxes.length ?? 0);
  const link = linkContext(options.inline);
  const env: InlineEnv = { markup, boxes: spans?.boxes, img, link };
  const addLine = ({ source, bullet }: SourceLine): void => {
    const pieces = tidy(inline(source, base, tags, env));
    // Nested bullets start where the text of a top-level item starts.
    const indent = bullet ? measurer.width(BULLETS[0], font, base) : 0;
    const hang =
      bullet === undefined ? 0 : ((left = true), measurer.width(BULLETS[bullet], font, base));
    const wrapped = wrap(pieces, font, measurer, maxWidth - indent - hang, options.keepWords);
    if (bullet !== undefined)
      (wrapped[0] as Piece[]).unshift({ text: BULLETS[bullet], style: base });
    for (let i = 0; i < wrapped.length; i++) {
      const runs = finish(wrapped[i] as Piece[], i < wrapped.length - 1, font, measurer);
      const x = i ? indent + hang : indent;
      lines.push(runs);
      indents.push(x);
      widths.push(x + lineWidth(runs));
    }
  };
  for (const l of markup === 'markdown' ? markdownLines(src) : plainLines(text)) addLine(l);
  const hasBoxes = Boolean(spans ?? img?.boxes);
  const warn = nestedLinkWarn(link, Boolean(spans));
  return measuredBox([lines, indents, widths], metrics, hasBoxes, left, warn);
}

// What else `RE_SLOW` finds in a line that `inline` reads as more than text.
const RE_MARKED_EMPHASIS = /[<&*_\u00ad\u200b]/;
const RE_MARKED_PLAIN = /[<&\u00ad\u200b]/;

/** Cleans a non-markdown label's source lines for `wrapPlain`, or returns undefined if marked. */
function cleanPlain(text: string, markup: LabelMarkup | undefined): string[] | undefined {
  if (markup === 'markdown') return undefined;
  const marked = markup === 'emphasis' ? RE_MARKED_EMPHASIS : RE_MARKED_PLAIN;
  const out: string[] = [];
  for (const raw of sourceLines(text)) {
    let line = collapsed(raw);
    if (RE_OTHER_SPACE.test(line) || marked.test((line = line.trim()))) return undefined;
    out.push(line);
  }
  return out;
}

/** Wraps already-cleaned plain lines through `wrapPlain`. */
function wrapPlainLines(
  lines: readonly string[] | undefined,
  font: FontKey,
  maxWidth: number,
  measurer: Measurer,
  options: LabelOptions
): LaidLines | undefined {
  if (!lines) return undefined;
  const base = options.style ?? 0;
  const out: LaidLines = [[], [], []];
  const emit = (t: string, w: number): void => {
    out[0].push(t === '' ? [] : [run(t, base, w, font.size)]);
    out[1].push(0);
    out[2].push(w);
  };
  for (const line of lines) {
    if (line === '') emit('', 0);
    else if (!wrapPlain(line, font, maxWidth, measurer, options, emit)) return undefined;
  }
  return out;
}

/**
 * Lays out a label without inline boxes as the general path does, or returns undefined for it:
 * a plain label, or a label not markdown whose source lines (`sourceLines`) are plain once `tidy`
 * has collapsed and trimmed their spaces. In such a line a backtick and a backslash are text, and
 * so are `*` and `_` in the `plain` mode. Each line is laid out by `wrapPlain`. A plain label that
 * fits is measured once instead; a line between breaks is not, as `wrap` adds up the widths of
 * its words and a measurer need not be additive.
 */
const hasMdSyntax = (text: string): boolean => RE_BULLET.test(text) || text.includes('](');

function plainLabel(
  src: string,
  text: string,
  font: FontKey,
  maxWidth: number,
  measurer: Measurer,
  options: LabelOptions
): LaidLines | undefined {
  if (RE_SLOW.test(text)) {
    return wrapPlainLines(cleanPlain(text, options.markup), font, maxWidth, measurer, options);
  }
  const md = options.markup === 'markdown';
  if (md && hasMdSyntax(text)) return undefined;
  const base = options.style ?? 0;
  const width = measurer.width(text, font, base);
  if (width <= maxWidth) return [[[run(text, base, width, font.size)]], [0], [width]];
  // A markdown label's lines come from the untrimmed source; keep that to the general path.
  if ((md && src !== text) || RE_OTHER_SPACE.test(text)) return undefined;
  return wrapPlainLines([text], font, maxWidth, measurer, options);
}

/** `line` with its runs of spaces and tabs collapsed: only a tab or two spaces in a row change. */
function collapsed(line: string): string {
  return line.includes('\t') || line.includes('  ') ? line.replace(RE_SPACES, ' ') : line;
}

/**
 * Baselines of lines grown around boxes taller than the font, with the label's height, or
 * undefined when every line keeps the font's height.
 */
function grownBaselines(
  lines: readonly Run[][],
  ascent: number,
  lineHeight: number
): { at: number[]; height: number } | undefined {
  const descent = lineHeight - ascent;
  const at: number[] = [];
  let y = 0;
  let grown = false;
  for (const line of lines) {
    let above = ascent;
    let below = descent;
    for (const r of line) {
      if (r.kind !== 'box') continue;
      const box = r as BoxRun;
      above = Math.max(above, box.baseline);
      below = Math.max(below, box.height - box.baseline);
    }
    if (above > ascent || below > descent) grown = true;
    at.push(y + above);
    y += above + below;
  }
  return grown ? { at, height: y } : undefined;
}

/** One source line of a label; `bullet` is the list nesting level of a bullet item. */
export interface SourceLine {
  source: string;
  bullet?: 0 | 1;
}

const BULLETS = ['\u2022 ', '\u25e6 '] as const;
const RE_BULLET = /^([ \t]*)[-*] +(?=\S)/;
const RE_MD_BREAK = /<br\s*\/?>|\r\n?/gi;
/**
 * Source lines of a plain or emphasis label: `<br>` and line ends break. A written `\n` is text
 * here: the label handler (`labelSource`, D797) has already made it a break where it is one.
 */
function sourceLines(text: string): string[] {
  return text.replace(RE_MD_BREAK, '\n').split('\n');
}

/** Lines of a plain or emphasis label, as `sourceLines`. */
function plainLines(text: string): SourceLine[] {
  return sourceLines(text).map((source) => ({ source }));
}

/**
 * Markdown lines: `<br>` and newlines break, blank lines are dropped, and a line starting with
 * `- ` or `* ` is a bullet item, nested one level when indented more than the item before.
 */
export function markdownLines(text: string): SourceLine[] {
  const out: SourceLine[] = [];
  let top: number | undefined;
  const source = text.replace(RE_MD_BREAK, '\n').split('\n');
  let common = Infinity;
  for (const line of source) {
    if (line.trim() !== '') common = Math.min(common, line.length - line.trimStart().length);
  }
  for (const raw of source) {
    if (raw.trim() === '') continue;
    const line = raw.slice(common);
    const m = RE_BULLET.exec(line);
    if (!m) {
      out.push({ source: line });
      continue;
    }
    const indent = (m[1] as string).length;
    const nested = top !== undefined && indent > top;
    if (!nested) top = indent;
    out.push({ source: line.slice(m[0].length), bullet: nested ? 1 : 0 });
  }
  return out;
}

type Tags = Record<StyleBits, number>;
const RE_WORD = /\w/;

/**
 * The length (1, or 2 for bold) of the emphasis mark `ch` at `i` when it opens or closes
 * emphasis, given the bits `marked` already open; 0 when it is plain text.
 */
export function emphasisAt(source: string, i: number, ch: string, marked: number): number {
  const double = source[i + 1] === ch;
  const len = double ? 2 : 1;
  const prev = source[i - 1] ?? ' ';
  const next = source[i + len] ?? ' ';
  const opening = (marked & (double ? Bold : Italic)) === 0;
  const can = opening
    ? next.trim() !== '' && source.includes(double ? ch + ch : ch, i + len + 1)
    : prev.trim() !== '';
  const intraWord = ch === '_' && RE_WORD.test(prev) && RE_WORD.test(next);
  return can && !intraWord ? len : 0;
}

const mkPiece = (text: string, style: StyleBits, link?: LabelLink, box?: LabelBoxSpan): Piece => {
  const p: Piece = { text, style };
  if (box) p.box = box;
  if (link) p.link = link;
  return p;
};

/**
 * Splits one line of source into styled pieces: HTML subset tags, inline links, images and
 * character references, in the `emphasis` and `markdown` modes emphasis, and in `markdown`
 * inline code, Markdown links/images and backslash escapes. Emphasis stays in its line.
 */
function inline(
  source: string,
  base: StyleBits,
  tags: Tags,
  env: InlineEnv,
  mdLink?: LabelLink
): Piece[] {
  const { markup, boxes, img, link } = env;
  const markdown = markup === 'markdown';
  const emphasis = markdown || markup === 'emphasis';
  const out: Piece[] = [];
  const marks: LineMarks = {};
  let text = '';
  let style = base;
  let marked = 0;
  // A `data:` payload drawn as `…`, and the end of its `<img>` tag (#9282, D934).
  let cut: readonly [number, number, number] = [0, 0, 0];
  const curLink = (): LabelLink | undefined => mdLink ?? link?.link;
  const boxAt = (ch: string): LabelBoxSpan | undefined => boxes?.[ch.charCodeAt(0) - PLACEHOLDER];
  const flush = (): void => {
    if (text === '') return;
    out.push(mkPiece(text, style, curLink()));
    text = '';
  };
  const restyle = (): void => {
    let next = base | marked;
    for (const bit in tags) if ((tags[bit] as number) > 0) next |= +bit;
    if (next === style) return;
    flush();
    style = next;
  };
  const pushSource = (src: string, s: StyleBits): void => {
    const active = curLink();
    let chunk = '';
    for (const ch of src) {
      const box = boxAt(ch);
      if (!box) {
        chunk += ch;
        continue;
      }
      if (chunk !== '') out.push(mkPiece(chunk, s, active));
      out.push(mkPiece(ch, s, active, box));
      chunk = '';
    }
    if (chunk !== '') out.push(mkPiece(chunk, s, active));
  };
  const emitImg = (found: ImgTagResult | undefined): number => {
    if (!found) return 0;
    // A tag in an attribute of one whose payload is cut is drawn as written.
    if (found.cut && found.cut[0] >= cut[2]) cut = found.cut;
    if (found.box) {
      flush();
      out.push(mkPiece(found.box.text, style, curLink(), found.box));
    } else if (found.text) text += found.text;
    return found.next;
  };
  const scanTag = (i: number): number => {
    const m = formattingTagAt(source, i);
    if (!m) return 0;
    const bit = TAG_STYLE[(m[2] as string).toLowerCase()];
    if (bit !== undefined) tags[bit] = Math.max(0, (tags[bit] ?? 0) + (m[1] === '/' ? -1 : 1));
    restyle();
    return i + m[0].length;
  };
  const scanMdLink = (i: number): number => {
    const found = readMdLink(source, i, marks, link);
    // Markdown read in one piece is not read over a payload, which is cut (D934).
    if (!found || (i < cut[0] && found[2] > cut[0])) return 0;
    flush();
    // Omit `link` in the child env so nested `<a>` / `[…](…)` inside link text are not parsed.
    out.push(...inline(found[0], base | marked, { ...tags }, { markup, boxes, img }, found[1]));
    return found[2];
  };
  const scanPlain = (i: number, ch: string): number => {
    if (ch === '&') {
      const entity = entityAt(source, i);
      if (!entity) return 0;
      text += entity[0];
      return i + entity[1];
    }
    if (ch === '\\' && markdown && RE_ESCAPABLE.test(source[i + 1] ?? '')) {
      text += source[i + 1];
      return i + 2;
    }
    return 0;
  };
  const scanMd = (i: number, ch: string): number => {
    if (ch === '`') {
      const end = markdown ? source.indexOf('`', i + 1) : -1;
      if (end <= i + 1 || (i < cut[0] && end > cut[0])) return 0;
      flush();
      pushSource(source.slice(i + 1, end), style | Mono);
      return end + 1;
    }
    const len = emphasis && (ch === '*' || ch === '_') ? emphasisAt(source, i, ch, marked) : 0;
    if (len === 0) return 0;
    marked ^= len === 2 ? Bold : Italic;
    restyle();
    return i + len;
  };
  const scanBracket = (i: number, ch: string): number => {
    if (!markdown) return 0;
    if (ch === '!' && source[i + 1] === '[') {
      const next = emitImg(mdImageAt(source, i, marks, img));
      if (next > 0) return next;
      text += '![';
      return i + 2;
    }
    return ch === '[' ? scanMdLink(i) : 0;
  };
  const scanSpecial = (i: number, ch: string): number =>
    ch === '<'
      ? scanTag(i) ||
        scanAnchorAt(source, i, marks, link, flush) ||
        emitImg(imgTagAt(source, i, marks, img))
      : scanBracket(i, ch) || scanPlain(i, ch) || scanMd(i, ch);
  restyle();
  for (let i = 0; i < source.length; ) {
    if (i >= cut[0] && i < cut[1]) {
      [text, i] = [`${text}…`, cut[1]];
      continue;
    }
    const ch = source[i] as string;
    const box = boxAt(ch);
    if (box) {
      flush();
      out.push(mkPiece(ch, style, curLink(), box));
      i++;
      continue;
    }
    const next = scanSpecial(i, ch);
    if (next > 0) i = next;
    else {
      text += ch;
      i++;
    }
  }
  flush();
  return out;
}

/** Collapses white space within and across pieces and trims the line. */
function tidy(pieces: Piece[]): Piece[] {
  const out: Piece[] = [];
  let space = true; // at line start, leading space is dropped
  for (const piece of pieces) {
    if (piece.box) {
      out.push(piece);
      space = false;
      continue;
    }
    let text = piece.text.replace(RE_SPACES, ' ');
    if (space) text = text.replace(/^ /, '');
    if (text === '') continue;
    space = text.endsWith(' ');
    out.push(mkPiece(text, piece.style, piece.link));
  }
  const last = out[out.length - 1];
  if (last && !last.box) last.text = last.text.replace(/ $/, '');
  return out.filter((p) => p.text !== '');
}

function lineWidth(runs: Run[]): number {
  let w = 0;
  for (const run of runs) w += run.width;
  return w;
}

// Chromium/Blink UAX #14 punctuation break opportunities inside a non-CJK word (#394, #1452).
// Each alternative matches the one character a line may end with. The one before an em dash
// checks that character and the dash in a lookahead first: as `[^…](?=—)` it starts a match at
// nearly every character, and scanning a label took half as long again. `.` leaves out only line
// ends, which the class (`\s`) leaves out too.
const DASH_AFTER = '\u2010\u2012\u2013';
const NO_START = `\\s${HINT}"'/\\u2010-\\u2013${CLOSE}`;
const OPEN_BEFORE = `\\s<${OPEN}`;
const CURRENCY = '€£¥¢°±‰';
const RE_BREAK = new RegExp(
  `(?<=[^${OPEN_BEFORE}-])-(?=[^\\d$${NO_START}-])|` +
    `(?:(?<=[^${OPEN_BEFORE}])[${DASH_AFTER}]|…)(?=[^-${NO_START}])|` +
    `(?=[^${OPEN_BEFORE}—]—).|—(?=[^-—${NO_START}])|\\?(?=[^${NO_START}])|` +
    `[!"#%&)-,.:;=>\\\\\\]|}~](?=[([{<])|` +
    `\\$(?=[%${CURRENCY}])|[%${CURRENCY}](?=[$%${CURRENCY}])|` +
    `[!.,:;)\\]}/](?=[${CURRENCY}¡¿])`,
  'g'
);

/**
 * Advances a monotonic UAX #14 break cursor `brk` (start at 0) to the next break position in `s`
 * strictly after `from`, or `Infinity` when none remain. Scanning once per match keeps wrapping
 * linear even on labels with thousands of words or breaks (#1452).
 */
export function breakAt(s: string, from: number, brk: number): number {
  let at = brk;
  while (at <= from || (at === from + 1 && `-${DASH_AFTER}`.includes(s[from] as string))) {
    RE_BREAK.lastIndex = at;
    at = (RE_BREAK.exec(s)?.index ?? Infinity) + 1;
  }
  return at;
}

/** Splits `RE_PIECE` parts at each UAX #14 break opportunity, in one scan of the text. */
function lineBreaks(parts: string[]): string[] {
  const out: string[] = [];
  for (const part of parts) {
    let brk = 0;
    for (let from = 0, to = 0; from < part.length; from = to) {
      brk = breakAt(part, from, brk);
      out.push(part.slice(from, (to = brk < part.length ? brk : part.length)));
    }
  }
  return out;
}

/**
 * Greedy word wrap. Returns lines of pieces whose trimmed width fits `max` where possible. A word
 * breaks at white space, CJK characters, break hints and UAX #14 punctuation opportunities. Each
 * piece is measured once; the white space around it and single characters come from `small`. A
 * piece wider than `max` is split between characters, or with `keep` left whole on its line.
 */
function wrap(
  pieces: Piece[],
  font: FontKey,
  measurer: Measurer,
  max: number,
  keep = false
): Piece[][] {
  const out: Piece[][] = [];
  let current: Piece[] = [];
  let width = 0;
  const measure: Width = (text, style) => measurer.width(text, font, style);
  const small = smallWidths(measure);
  const commit = (): void => {
    out.push(current);
    current = [];
    width = 0;
  };
  const shyFits = (parts: readonly string[], p: number, style: StyleBits): boolean => {
    let k = p;
    while (k + 1 < parts.length && (parts[k] as string).endsWith(SHY)) k++;
    const rest = parts
      .slice(p, k + 1)
      .join('')
      .trimEnd()
      .replace(RE_SHY, '');
    const part = parts[p] as string;
    return (
      width + measure(part.slice(0, -1) + '-', style) <= max || width + measure(rest, style) <= max
    );
  };
  const addPart = (
    parts: readonly string[],
    p: number,
    style: StyleBits,
    link?: LabelLink
  ): void => {
    let part = parts[p] as string;
    const core = part.trim();
    let leadLength = part.length;
    let coreWidth = 0;
    let trail = 0;
    if (core !== '') {
      leadLength -= part.trimStart().length;
      coreWidth = measure(core, style);
      trail = small(part.slice(leadLength + core.length), style);
    }
    let lead = small(part.slice(0, leadLength), style);
    const fits = part.endsWith(SHY) ? shyFits(parts, p, style) : width + lead + coreWidth <= max;
    if (!fits && width > 0) {
      commit();
      part = part.slice(leadLength);
      lead = 0;
    }
    if (!keep && width === 0 && lead + coreWidth > max) {
      part = split(part, style, small, max, out, link);
      width += measure(part, style);
    } else {
      width += lead + coreWidth + trail;
    }
    current.push(mkPiece(part, style, link));
  };
  for (const piece of pieces) {
    if (piece.box) {
      if (width > 0 && width + piece.box.width > max) commit();
      current.push(piece);
      width += piece.box.width;
      continue;
    }
    const parts = lineBreaks(piece.text.match(RE_PIECE) ?? []);
    for (let p = 0; p < parts.length; p++) addPart(parts, p, piece.style, piece.link);
  }
  if (current.length > 0 || out.length === 0) commit();
  return out;
}

type Width = (text: string, style: StyleBits) => number;

/** Widths of short strings that repeat within a label (spaces, single characters), per style. */
function smallWidths(measure: Width): Width {
  const byStyle = new Map<StyleBits, Map<string, number>>();
  return (text, style) => {
    if (text === '') return 0;
    let widths = byStyle.get(style);
    if (!widths) byStyle.set(style, (widths = new Map<string, number>()));
    let w = widths.get(text);
    if (w === undefined) widths.set(text, (w = measure(text, style)));
    return w;
  };
}

/**
 * Splits a piece wider than the whole line between glyphs (`glyphEnd`: an emoji sequence, a
 * flag or a character with its marks is one), pushing every full line to `out` and returning the
 * rest. Zero-width glyphs and the glyph after a ZWJ stay attached. A chunk is as wide as its
 * glyphs, so each glyph is measured once.
 */
function split(
  part: string,
  style: StyleBits,
  charWidth: Width,
  max: number,
  out: Piece[][],
  link?: LabelLink
): string {
  let chunk = '';
  let chunkWidth = 0;
  let prev = '';
  for (let i = 0, end = 0; i < part.length; i = end) {
    const ch = part.slice(i, (end = glyphEnd(part, i)));
    const w = charWidth(ch, style);
    const joined = chunk === '' || prev.endsWith(ZWJ) || w === 0 || ch.trim() === '';
    if (!joined && chunkWidth + w > max) {
      out.push([mkPiece(chunk, style, link)]);
      chunk = '';
      chunkWidth = 0;
    }
    chunk += ch;
    chunkWidth += w;
    prev = ch;
  }
  return chunk;
}

const spanWidth = (
  u: number,
  size: number,
  from: number,
  to: number,
  width: (a: number, b: number) => number
): number => unitsWidth(u, size) || width(from, to);

const mustSplit = (
  keep: boolean | undefined,
  line: number,
  coreWidth: number,
  max: number
): boolean => !keep && line === 0 && coreWidth > max;

const trailWidth = (has: number, space: number, style: StyleBits, small: Width): number =>
  has === 0 ? 0 : space || small(' ', style);

/**
 * `wrap` and `finish` for a plain label: trimmed, one source line, words separated by single
 * spaces, no markup, break hints or other white space (`RE_SLOW`, `RE_OTHER_SPACE`). It makes the
 * same decisions with the same arithmetic in one scan by index, and slices lines from `text`.
 *
 * With a table measurer, a slice's width is its {@link SLICE} width, bit for bit what
 * `measurer.width` returns for the slice, without slicing the text. Each word's advance
 * {@link UNITS} are summed once: a line's units are its words' and the spaces' between them,
 * which add up exactly, scaled once by `unitsWidth` as the slice width scales the line's slice.
 * Any other measurer measures the same strings `wrap` and `finish` do.
 *
 * Passes each line and its width to `out`. Returns false where `wrap` would split a word after a
 * line it has started (only when the words before it measure 0), which the general path then
 * lays out.
 */
function wrapPlain(
  text: string,
  font: FontKey,
  max: number,
  measurer: Measurer,
  options: LabelOptions,
  out: (text: string, width: number) => void
): boolean {
  const style = options.style ?? 0;
  const [small, width, table] = plainWidths(text, font, style, measurer);
  // Without a table measurer every count of units and the size are 0, so each width below is
  // measured (`spanWidth`, and `small` for a space). With one, measuring gives the same number,
  // and it is measured only where the units' width is 0 or NaN.
  const size = table.size(font, style);
  const spaceUnits = table.units(' ', 0, 1, font, style);
  const space = unitsWidth(spaceUnits, size);
  const emit = (from: number, to: number): void => out(text.slice(from, to), width(from, to));
  // As in `wrap`, where a word never has white space before it here (the text is trimmed and
  // each word takes the space after it), so its `lead` is 0. The current line is
  // text[start, end), `line` wide with the space after it; it has a word where `end > start`.
  // Lines are emitted in place: a closure that read these would hold them in its context, slower here.
  let line = 0;
  let start = 0;
  let end = 0;
  let units = 0;
  let gap = 0;
  let part = 0;
  let brk = 0;
  let i = 0;
  while (i < text.length) {
    if (i >= part) part = pieceEnd(text, i);
    brk = breakAt(text, i, brk);
    const next = brk < part ? brk : part;
    // Without the space after it: `next - core` is 1 where the piece has one, else 0.
    const core = next - Number(text.charCodeAt(next - 1) === SPACE);
    const coreUnits = table.units(text, i, core, font, style);
    const coreWidth = spanWidth(coreUnits, size, i, core, width);
    if (!(line + coreWidth <= max) && line > 0) {
      out(text.slice(start, end), spanWidth(units, size, start, end, width));
      start = i;
      line = 0;
      units = 0;
      gap = 0;
    }
    if (mustSplit(options.keepWords, line, coreWidth, max)) {
      if (end > start) return false;
      start = splitWord(text.slice(i, next), i, style, small, max, emit);
      line = width(start, next);
      units = table.units(text, start, core, font, style);
    } else {
      units += gap + coreUnits;
      line += coreWidth + trailWidth(next - core, space, style, small);
    }
    gap = (next - core) * spaceUnits;
    end = core;
    i = next;
  }
  out(text.slice(start, end), spanWidth(units, size, start, end, width));
  return true;
}

/** The {@link UNITS} `wrapPlain` takes for a measurer without them: none, at size 0. */
const NO_UNITS: Units = { units: () => 0, size: () => 0 };

/**
 * The widths `wrapPlain` takes of `text`: of spaces and characters (`small` in `wrap`), and of
 * text[from, to). With a table measurer they are its slice widths, without slicing the text;
 * otherwise as in `wrap` and `finish`.
 */
function plainWidths(
  text: string,
  font: FontKey,
  style: StyleBits,
  measurer: Measurer
): [small: Width, width: (from: number, to: number) => number, units: Units] {
  const m = measurer as Partial<SliceMeasurer>;
  const slice = m[SLICE];
  const units = m[UNITS] ?? NO_UNITS;
  if (slice) {
    return [
      (t, s) => slice(t, 0, t.length, font, s),
      (from, to) => slice(text, from, to, font, style),
      units,
    ];
  }
  return [
    smallWidths((t, s) => measurer.width(t, font, s)),
    (from, to) => measurer.width(text.slice(from, to), font, style),
    units,
  ];
}

/** Where the `RE_PIECE` match at `at` ends. */
function pieceEnd(text: string, at: number): number {
  RE_PIECE.lastIndex = at;
  RE_PIECE.test(text);
  return RE_PIECE.lastIndex;
}

/**
 * `split`s `word`, wider than the line, and emits its full lines from `from` on. Returns where
 * the rest, which starts the next line, begins.
 */
function splitWord(
  word: string,
  from: number,
  style: StyleBits,
  small: Width,
  max: number,
  emit: (from: number, to: number) => void
): number {
  const full: Piece[][] = [];
  const rest = from + word.length - split(word, style, small, max, full).length;
  let at = from;
  for (const [chunk] of full) emit(at, (at += (chunk as Piece).text.length));
  return rest;
}

/** Copies of `line`'s pieces, with neighbours of one style merged; a box stays a piece. */
function mergePieces(line: Piece[]): Piece[] {
  const merged: Piece[] = [];
  for (const piece of line) {
    const last = merged[merged.length - 1];
    if (last && !last.box && !piece.box && last.style === piece.style && last.link === piece.link)
      last.text += piece.text;
    else merged.push({ ...piece });
  }
  return merged;
}

/** Trims the white space at both ends of a line's `pieces`, in place; `broken` is a wrapped line. */
function trimEnds(pieces: Piece[], broken: boolean): void {
  const first = pieces[0];
  if (first && !first.box) first.text = first.text.trimStart();
  const last = pieces[pieces.length - 1];
  if (last && !last.box) {
    last.text = last.text.trimEnd();
    // A soft hyphen at a line break shows as '-'.
    if (broken && last.text.endsWith(SHY)) last.text = last.text.slice(0, -1) + '-';
  }
}

/**
 * Merges same-style pieces, trims the line ends, resolves soft hyphens and measures the runs. A
 * zero-width space is kept (D646).
 */
function finish(line: Piece[], broken: boolean, font: FontKey, measurer: Measurer): Run[] {
  const merged = mergePieces(line);
  trimEnds(merged, broken);
  const runs: Run[] = [];
  // The shift of the run before; the writer places the text after a box afresh.
  let shift = 0;
  for (const piece of merged) {
    if (piece.box) {
      runs.push({ ...piece.box, style: piece.style, ...(piece.link && { link: piece.link }) });
      shift = 0;
      continue;
    }
    const text = piece.text.replace(RE_SHY, '');
    if (text === '') continue;
    runs.push(
      run(text, piece.style, measurer.width(text, font, piece.style), font.size, shift, piece.link)
    );
    shift = shiftOf(piece.style);
  }
  return runs;
}

// Inline code is drawn in the generic monospace family, which the table measures at 0.6 em.
const MONO = 'monospace' as SafeValue;

/** How far a run in `style` is shifted down from the baseline, in em (D710). */
function shiftOf(style: StyleBits): number {
  if (style & Sup) return -0.4;
  return style & Sub ? 0.3 : 0;
}

function runAttrs(style: StyleBits, size: number, from: number): Attrs | undefined {
  const shift = shiftOf(style);
  if (!(style & (Mono | Sub | Sup)) && shift === from) return undefined;
  const attrs: Writable<Attrs> = {};
  if (style & Mono) attrs['font-family'] = MONO;
  if (style & (Sub | Sup)) attrs['font-size'] = size / SMALLER;
  if (shift !== from) attrs.dy = (shift - from) * size;
  return attrs;
}

function run(
  text: string,
  style: StyleBits,
  width: number,
  size: number,
  from = 0,
  link?: LabelLink
): Run {
  const r: Writable<Run> = { text, style, width };
  if (style & Bold) r.bold = true;
  if (style & Italic) r.italic = true;
  if (style & Underline) r.underline = true;
  if (style & Strike) r.strike = true;
  const attrs = runAttrs(style, size, from);
  if (attrs) r.attrs = attrs;
  if (link) r.link = link;
  return r;
}

type Writable<T> = { -readonly [K in keyof T]: T[K] };
