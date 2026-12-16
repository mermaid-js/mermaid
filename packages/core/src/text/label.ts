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
  RE_MAY_BREAK,
  RE_PIECE,
  breakAt,
  exactFitWidth,
  lineBreaks,
  smallWidths,
  splitGlyphs,
  wrapPlain,
  type Width,
} from './label-wrap.ts';
import {
  SMALLER,
  Style,
  type FontKey,
  type Measurer,
  type StyleBits,
  type VerticalMetrics,
} from './measurer.ts';
import { SLICE, type SliceMeasurer } from './table.ts';

export { breakAt };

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

/**
 * How `layoutLabel` lays a label out. A label as written is read by the label handler
 * (`labelSource`, D797), whose result gives the text and the `markup`. `minWidth` (D930) is the
 * width the diagram widens the label's shape to when the label is narrower, in px: only a
 * whole-label provider reads it (`LabelRequest.minWidth`), as core's label is as wide as its text.
 */
export interface LabelOptions extends Pick<LabelHow, 'minWidth'> {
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
  readonly markup: LabelMarkup;
  readonly boxes?: readonly LabelBoxSpan[];
  readonly img?: ImageLabelContext;
  readonly link?: LinkLabelContext;
}

// Anything that needs more than measuring once: markup, entities, escapes, explicit breaks,
// runs of white space and break hints. Plain mode ignores `*`, `_`, `` ` `` and `\`.
const RE_SLOW_PLAIN = /[<&\n\r\t\u00ad\u200b]| {2}/;
const RE_SLOW = /[<&*_`\\\n\r\t\u00ad\u200b]| {2}/;
// White space other than the space: a plain label with any wraps on the general path.
const RE_OTHER_SPACE = /[^\S ]/;
// White space other than ASCII space, tab and line breaks (for pre-checking `cleanPlain`).
const RE_NON_ASCII_SPACE = /[^\S \n\r\t]/;
const RE_SPACES = /[ \t]+/g;
const SHY = '\u00ad';
// The soft hyphen is dropped unless a line breaks at it. A zero-width space is a break hint too,
// but stays in the drawn text, as in v12 (D646).
const RE_SHY = /\u00ad/g;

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
  { inline: spans, role, minWidth }: LabelOptions
): LabelBoxes | undefined =>
  spans?.label?.(raw, font, measurer, { maxWidth, markup, role, minWidth }) ??
  spans?.extract(raw, font, measurer);

const { Bold, Italic, Mono, Sub, Sup, Underline, Strike } = Style;

const plainBox = (
  lines: Run[][],
  indents: number[],
  widths: number[],
  width: number,
  { ascent, lineHeight }: VerticalMetrics
): Writable<MeasuredLabel> => ({
  lines,
  indents,
  widths,
  width,
  height: lines.length * lineHeight,
  lineHeight,
  baseline: ascent,
});

/**
 * Builds the `MeasuredLabel` box from laid-out lines, indents and widths; a label with inline
 * `boxes` may have lines grown around them.
 */
function measuredBox(
  lines: Run[][],
  indents: number[],
  widths: number[],
  metrics: VerticalMetrics,
  extra?: { hasBoxes?: boolean; left?: boolean; onNestedLink?: () => void }
): MeasuredLabel {
  let width = 0;
  for (const w of widths) if (w > width) width = w;
  const baselines = extra?.hasBoxes
    ? grownBaselines(lines, metrics.ascent, metrics.lineHeight)
    : undefined;
  const res = plainBox(lines, indents, widths, width, metrics);
  if (extra?.left) res.left = true;
  if (baselines) {
    res.height = baselines.height;
    res.baselines = baselines.at;
  }
  if (extra?.onNestedLink) res.onNestedLink = extra.onNestedLink;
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
  return measuredBox(
    runs,
    runs.map(() => 0),
    runs.map(lineWidth),
    measurer.metrics(font)
  );
}

/** Single-run fast path for a plain line when exact table units prove it fits without wrap. */
function fastSingleRun(
  pieces: readonly Piece[],
  font: FontKey,
  maxWidth: number,
  measurer: Measurer
): Run[] | undefined {
  if (pieces.length === 0) return [];
  if (pieces.length !== 1) return undefined;
  const p = pieces[0] as Piece;
  if (p.box || p.text.includes(SHY) || RE_OTHER_SPACE.test(p.text)) return undefined;
  const w = exactFitWidth(p.text, font, p.style, maxWidth, measurer);
  return w >= 0 ? [run(p.text, p.style, w, font.size, 0, p.link)] : undefined;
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
  if (!spans) {
    const plain = plainLabel(raw, font, maxWidth, measurer, metrics, options);
    if (plain) return plain;
  }
  const src = spans?.source ?? raw;
  const text = src.trim();
  if (text === '') return plainBox([], [], [], 0, metrics);

  const base = options.style ?? 0;
  const lines: Run[][] = [];
  const indents: number[] = [];
  const widths: number[] = [];
  const tags: Tags = {};
  let left = false;
  const md = markup === 'markdown';
  const img = imageContext(options.inline, font, metrics, spans?.boxes.length ?? 0, src, md);
  const link = linkContext(options.inline, src, md, Boolean(spans));
  const env: InlineEnv = { markup, boxes: spans?.boxes, img, link };
  const addLine = ({ source, bullet }: SourceLine): void => {
    const pieces = tidy(inline(source, base, tags, env));
    const fast = bullet === undefined ? fastSingleRun(pieces, font, maxWidth, measurer) : undefined;
    if (fast) {
      lines.push(fast);
      indents.push(0);
      widths.push(fast[0]?.width ?? 0);
      return;
    }
    // Nested bullets start where the text of a top-level item starts.
    const indent = bullet ? measurer.width(BULLETS[0], font, base) : 0;
    const hang = bullet === undefined ? 0 : measurer.width(BULLETS[bullet], font, base);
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
  const srcLines: readonly SourceLine[] = md
    ? markdownLines(src)
    : sourceLines(text).map((source) => ({ source }));
  for (const l of srcLines) {
    if (l.bullet !== undefined) left = true;
    addLine(l);
  }
  return measuredBox(lines, indents, widths, metrics, {
    hasBoxes: Boolean(spans ?? img?.boxes),
    left,
    onNestedLink: nestedLinkWarn(link, Boolean(spans)),
  });
}

// What else `RE_SLOW` finds in a line that `inline` reads as more than text.
const MARKED_RE: Record<LabelMarkup, RegExp> = {
  plain: /[<&\u00ad\u200b]/,
  emphasis: /[<&*_\u00ad\u200b]/,
  markdown: /[<&*_`\\![]/,
};

function markedReOf(markup: LabelMarkup | undefined): RegExp {
  if (markup === 'markdown') return MARKED_RE.markdown;
  if (markup === 'emphasis') return MARKED_RE.emphasis;
  return MARKED_RE.plain;
}

/** Cleans a non-markdown label's source lines for `wrapPlain`, or returns undefined if marked. */
function cleanPlain(text: string, markup: LabelMarkup | undefined): string[] | undefined {
  if (markup === 'markdown' || RE_NON_ASCII_SPACE.test(text)) return undefined;
  const marked = markedReOf(markup);
  const collapse = text.includes('\t') || text.includes('  ');
  const lines = sourceLines(text);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] as string;
    const line = (collapse ? raw.replace(RE_SPACES, ' ') : raw).trim();
    if (marked.test(line)) return undefined;
    lines[i] = line;
  }
  return lines;
}

/** Wraps already-cleaned plain lines through `wrapPlain`. */
function wrapPlainLines(
  lines: readonly string[] | string,
  font: FontKey,
  maxWidth: number,
  measurer: Measurer,
  metrics: VerticalMetrics,
  options: LabelOptions
): MeasuredLabel | undefined {
  const base = options.style ?? 0;
  const outLines: Run[][] = [];
  const indents: number[] = [];
  const widths: number[] = [];
  let width = 0;
  const emit = (t: string, w: number): void => {
    outLines.push(t === '' ? [] : [run(t, base, w, font.size)]);
    indents.push(0);
    widths.push(w);
    if (w > width) width = w;
  };
  if (typeof lines === 'string')
    return wrapPlain(lines, font, maxWidth, measurer, options, emit)
      ? plainBox(outLines, indents, widths, width, metrics)
      : undefined;
  for (const line of lines) {
    if (line === '') {
      emit('', 0);
      continue;
    }
    const w = exactFitWidth(line, font, base, maxWidth, measurer);
    if (w >= 0) {
      emit(line, w);
      continue;
    }
    if (!wrapPlain(line, font, maxWidth, measurer, options, emit)) return undefined;
  }
  return plainBox(outLines, indents, widths, width, metrics);
}

const plainFits = (text: string, width: number, maxWidth: number, plainFast: boolean): boolean =>
  width <= maxWidth &&
  (maxWidth === Infinity ||
    (text.length < 1e5 && width * (1 + 1e-9) < maxWidth) ||
    !plainFast ||
    !RE_SLOW.test(text));

function plainLabel(
  src: string,
  font: FontKey,
  maxWidth: number,
  measurer: Measurer,
  metrics: VerticalMetrics,
  options: LabelOptions
): MeasuredLabel | undefined {
  const text = src.trim();
  if (text === '') return plainBox([], [], [], 0, metrics);
  const markup = options.markup;
  const plainFast = (!markup || markup === 'plain') && SLICE in measurer;
  if ((plainFast ? RE_SLOW_PLAIN : RE_SLOW).test(text)) {
    const lines = cleanPlain(text, markup);
    return lines ? wrapPlainLines(lines, font, maxWidth, measurer, metrics, options) : undefined;
  }
  const md = markup === 'markdown';
  if (md && (RE_BULLET.test(text) || text.includes(']('))) return undefined;
  const base = options.style ?? 0;
  const width = measurer.width(text, font, base);
  if (plainFits(text, width, maxWidth, plainFast))
    return plainBox([[run(text, base, width, font.size)]], [0], [width], width, metrics);
  // A markdown label's lines come from the untrimmed source; keep that to the general path.
  if ((md && src !== text) || RE_OTHER_SPACE.test(text)) return undefined;
  return wrapPlainLines(text, font, maxWidth, measurer, metrics, options);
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
const RE_SPLIT_BREAK = /<br\s*\/?>|\r\n?|\n/i;
/**
 * Source lines of a plain or emphasis label: `<br>` and line ends break. A written `\n` is text
 * here: the label handler (`labelSource`, D797) has already made it a break where it is one.
 */
function sourceLines(text: string): string[] {
  if (!text.includes('<') && !text.includes('\r'))
    return text.includes('\n') ? text.split('\n') : [text];
  return text.split(RE_SPLIT_BREAK);
}

/**
 * Markdown lines: `<br>` and newlines break, blank lines are dropped, and a line starting with
 * `- ` or `* ` is a bullet item, nested one level when indented more than the item before.
 */
export function markdownLines(text: string): SourceLine[] {
  const out: SourceLine[] = [];
  let top: number | undefined;
  const source = sourceLines(text);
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

const styleWithTags = (base: StyleBits, tags: Tags): StyleBits => {
  let next = base;
  for (const bit in tags) if ((tags[bit] as number) > 0) next |= +bit;
  return next;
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
  if (!boxes && !markedReOf(markup).test(source))
    return source === '' ? [] : [mkPiece(source, styleWithTags(base, tags), mdLink ?? link?.link)];
  const out: Piece[] = [];
  let marks: LineMarks | undefined;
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
    const next = styleWithTags(base | marked, tags);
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
    const found = readMdLink(source, i, (marks ??= {}), link);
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
      const next = emitImg(mdImageAt(source, i, (marks ??= {}), img));
      if (next > 0) return next;
      text += '![';
      return i + 2;
    }
    return ch === '[' ? scanMdLink(i) : 0;
  };
  const scanSpecial = (i: number, ch: string): number =>
    ch === '<'
      ? scanTag(i) ||
        (link ? scanAnchorAt(source, i, (marks ??= {}), link, flush) : 0) ||
        emitImg(imgTagAt(source, i, (marks ??= {}), img))
      : scanBracket(i, ch) || scanPlain(i, ch) || scanMd(i, ch);
  restyle();
  for (let i = 0; i < source.length; ) {
    if (i >= cut[0] && i < cut[1]) {
      text += '…';
      i = cut[1];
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
    let text =
      piece.text.includes('\t') || piece.text.includes('  ')
        ? piece.text.replace(RE_SPACES, ' ')
        : piece.text;
    if (space && text.charCodeAt(0) === SPACE) text = text.slice(1);
    if (text === '') continue;
    space = text.charCodeAt(text.length - 1) === SPACE;
    piece.text = text;
    out.push(piece);
  }
  const last = out[out.length - 1];
  if (last && !last.box && last.text.charCodeAt(last.text.length - 1) === SPACE) {
    last.text = last.text.slice(0, -1);
    if (last.text === '') out.pop();
  }
  return out;
}

function lineWidth(runs: Run[]): number {
  let w = 0;
  for (const run of runs) w += run.width;
  return w;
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
  const slice = (measurer as Partial<SliceMeasurer>)[SLICE];
  const measure: Width = (text, style) => measurer.width(text, font, style);
  const small: Width = slice ? measure : smallWidths(measure);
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
      coreWidth = slice
        ? slice(part, leadLength, leadLength + core.length, font, style)
        : measure(core, style);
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
      part = splitGlyphs(part, style, small, max, (chunk) =>
        out.push([mkPiece(chunk, style, link)])
      );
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
    const rawParts = piece.text.match(RE_PIECE) ?? [];
    const parts = RE_MAY_BREAK.test(piece.text) ? lineBreaks(rawParts) : rawParts;
    for (let p = 0; p < parts.length; p++) addPart(parts, p, piece.style, piece.link);
  }
  if (current.length > 0 || out.length === 0) commit();
  return out;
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
  const merged = line.length <= 1 ? line : mergePieces(line);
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
    const text = piece.text.includes(SHY) ? piece.text.replace(RE_SHY, '') : piece.text;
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

function run(
  text: string,
  style: StyleBits,
  width: number,
  size: number,
  from = 0,
  link?: LabelLink
): Run {
  if (style === 0 && from === 0 && !link) return { text, style, width };
  const r: Writable<Run> = { text, style, width };
  if (style & Bold) r.bold = true;
  if (style & Italic) r.italic = true;
  if (style & Underline) r.underline = true;
  if (style & Strike) r.strike = true;
  const shift = shiftOf(style);
  if (style & (Mono | Sub | Sup) || shift !== from) {
    const attrs: Writable<Attrs> = {};
    if (style & Mono) attrs['font-family'] = MONO;
    if (style & (Sub | Sup)) attrs['font-size'] = size / SMALLER;
    if (shift !== from) attrs.dy = (shift - from) * size;
    r.attrs = attrs;
  }
  if (link) r.link = link;
  return r;
}

type Writable<T> = { -readonly [K in keyof T]: T[K] };
