// cspell:words kinsoku
// Label layout (DESIGN §5.3, R-TEXT-1…3, R-TEXT-8, R-TEXT-11). Turns label source into lines of
// styled runs, measured through the injected Measurer, ready to emit as <text>/<tspan>.
import type { LabelBox, LabelBoxSpan, LabelSpan } from '../svg/writer.ts';
import type { Attrs, SafeValue } from '../svg/types.ts';
import type { InlineSpans, LabelBoxes } from './inline.ts';
import { inline, type Piece, type Tags } from './label-inline.ts';
import { SPACE } from '../parser-kit/char-codes.ts';
import {
  SMALLER,
  Style,
  type FontKey,
  type Measurer,
  type StyleBits,
  type VerticalMetrics,
} from './measurer.ts';
import { SLICE, UNITS, unitsWidth, type SliceMeasurer, type Units } from './table.ts';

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
 * (`labelSource`, D797), whose result gives the text and the `markup`.
 */
export interface LabelOptions {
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
const RE_PIECE = new RegExp(
  `\\s*(?:[${OPEN}]*[${CJK}][${CLOSE}]*|[^\\s${CJK}${HINT}]+[${HINT}]*[${CLOSE}]*|[${HINT}]+)\\s*|\\s+`,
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
  { inline: spans, role }: LabelOptions
): LabelBoxes | undefined =>
  spans?.label?.(raw, font, measurer, maxWidth, markup, role) ??
  spans?.extract(raw, font, measurer);

type LaidLines = [lines: Run[][], indents: number[], widths: number[]];

/** Builds the `MeasuredLabel` box from laid-out lines, indents and widths. */
function measuredBox(
  [lines, indents, widths]: LaidLines,
  { ascent, lineHeight }: VerticalMetrics,
  hasSpans: boolean,
  left: boolean
): MeasuredLabel {
  let width = 0;
  for (const w of widths) if (w > width) width = w;
  const baselines = hasSpans ? grownBaselines(lines, ascent, lineHeight) : undefined;
  return {
    lines,
    indents,
    widths,
    width,
    height: baselines ? baselines.height : lines.length * lineHeight,
    lineHeight,
    baseline: ascent,
    ...(left ? { left } : {}),
    ...(baselines ? { baselines: baselines.at } : {}),
  };
}

/** Measures the hanging indentation of a bullet item; `[0, 0]` for a plain source line. */
function bulletIndent(
  bullet: 0 | 1 | undefined,
  font: FontKey,
  base: StyleBits,
  measurer: Measurer
): [indent: number, hang: number] {
  if (bullet === undefined) return [0, 0];
  // Nested bullets start where the text of a top-level item starts.
  const indent = bullet === 0 ? 0 : measurer.width(BULLETS[0], font, base);
  return [indent, measurer.width(BULLETS[bullet], font, base)];
}

interface GeneralEnv {
  readonly font: FontKey;
  readonly base: StyleBits;
  readonly measurer: Measurer;
  readonly out: LaidLines;
}

/** Finishes one source line's wrapped pieces and appends its runs, indents and widths. */
function appendWrapped(
  wrapped: Piece[][],
  bullet: 0 | 1 | undefined,
  [indent, hang]: [number, number],
  { font, base, measurer, out: [lines, indents, widths] }: GeneralEnv
): void {
  for (let i = 0; i < wrapped.length; i++) {
    const line = wrapped[i] as Piece[];
    if (bullet !== undefined && i === 0) line.unshift({ text: BULLETS[bullet], style: base });
    const runs = finish(line, i < wrapped.length - 1, font, measurer);
    const x = i === 0 ? indent : indent + hang;
    lines.push(runs);
    indents.push(x);
    widths.push(x + lineWidth(runs));
  }
}

/** General-path layout for labels with markup, bullets or inline boxes. */
function layoutGeneral(
  input: { readonly src: string; readonly text: string; readonly boxes?: readonly LabelBoxSpan[] },
  font: FontKey,
  maxWidth: number,
  measurer: Measurer,
  options: LabelOptions
): [LaidLines, boolean] {
  const base = options.style ?? 0;
  const markup = options.markup ?? 'plain';
  const out: LaidLines = [[], [], []];
  const env: GeneralEnv = { font, base, measurer, out };
  const tags: Tags = {};
  let left = false;
  const sourceLinesList = markup === 'markdown' ? markdownLines(input.src) : plainLines(input.text);
  for (const { source, bullet } of sourceLinesList) {
    const pieces = tidy(inline(source, base, tags, markup, input.boxes));
    if (bullet !== undefined) left = true;
    const ind = bulletIndent(bullet, font, base, measurer);
    const wrapped = wrap(pieces, font, measurer, maxWidth - ind[0] - ind[1], options.keepWords);
    appendWrapped(wrapped, bullet, ind, env);
  }
  return [out, left];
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
  if (text === '') return measuredBox([[], [], []], metrics, spans !== undefined, false);

  const plain = spans ? undefined : plainLabel(src, text, font, maxWidth, measurer, options);
  if (plain) return measuredBox(plain, metrics, false, false);

  const [out, left] = layoutGeneral(
    { src, text, boxes: spans?.boxes },
    font,
    maxWidth,
    measurer,
    options
  );
  return measuredBox(out, metrics, spans !== undefined, left);
}

// What else `RE_SLOW` finds in a line that `inline` reads as more than text.
const RE_MARKED_EMPHASIS = /[<&*_\u00ad\u200b]/;
const RE_MARKED_PLAIN = /[<&\u00ad\u200b]/;

/**
 * Lays out a label without inline boxes as the general path does, or returns undefined for it:
 * a plain label, or a label not markdown whose source lines (`sourceLines`) are plain once `tidy`
 * has collapsed and trimmed their spaces. In such a line a backtick and a backslash are text, and
 * so are `*` and `_` in the `plain` mode. Each line is laid out by `wrapPlain`. A plain label that
 * fits is measured once instead; a line between breaks is not, as `wrap` adds up the widths of
 * its words and a measurer need not be additive.
 */
function plainLabel(
  src: string,
  text: string,
  font: FontKey,
  maxWidth: number,
  measurer: Measurer,
  options: LabelOptions
): LaidLines | undefined {
  const markup = options.markup;
  if (RE_SLOW.test(text)) {
    return markup === 'markdown'
      ? undefined
      : plainMultiLine(text, font, maxWidth, measurer, options);
  }
  if (markup === 'markdown' && RE_BULLET.test(text)) return undefined;
  const base = options.style ?? 0;
  const width = measurer.width(text, font, base);
  if (width <= maxWidth) return [[[run(text, base, width, font.size)]], [0], [width]];
  return wrapSinglePlain(src, text, font, maxWidth, measurer, options);
}

/** Wraps one plain line that exceeded `maxWidth`, or returns undefined for the general path. */
function wrapSinglePlain(
  src: string,
  text: string,
  font: FontKey,
  maxWidth: number,
  measurer: Measurer,
  options: LabelOptions
): LaidLines | undefined {
  // A markdown label's lines come from the untrimmed source; keep that to the general path.
  if ((options.markup === 'markdown' && src !== text) || RE_OTHER_SPACE.test(text)) {
    return undefined;
  }
  const base = options.style ?? 0;
  const lines: Run[][] = [];
  const indents: number[] = [];
  const widths: number[] = [];
  const ok = wrapPlain(text, font, maxWidth, measurer, options, (t, w) => {
    lines.push([run(t, base, w, font.size)]);
    indents.push(0);
    widths.push(w);
  });
  return ok ? [lines, indents, widths] : undefined;
}

/** Cleans one source line as `tidy` does, returning undefined if it holds markup or other space. */
function cleanPlainLine(raw: string, marked: RegExp): string | undefined {
  // As `tidy`, which leaves white space other than spaces and tabs: the line must have none.
  const line = collapsed(raw);
  if (RE_OTHER_SPACE.test(line)) return undefined;
  const trimmed = line.trim();
  return marked.test(trimmed) ? undefined : trimmed;
}

/** Lays out a non-markdown label whose source lines are all plain after `tidy`. */
function plainMultiLine(
  text: string,
  font: FontKey,
  maxWidth: number,
  measurer: Measurer,
  options: LabelOptions
): LaidLines | undefined {
  const base = options.style ?? 0;
  const marked = options.markup === 'emphasis' ? RE_MARKED_EMPHASIS : RE_MARKED_PLAIN;
  const lines: Run[][] = [];
  const indents: number[] = [];
  const widths: number[] = [];
  const emit = (t: string, w: number): void => {
    lines.push([run(t, base, w, font.size)]);
    indents.push(0);
    widths.push(w);
  };
  for (const raw of sourceLines(text)) {
    const line = cleanPlainLine(raw, marked);
    if (line === undefined) return undefined;
    if (line === '') {
      lines.push([]);
      indents.push(0);
      widths.push(0);
    } else if (!wrapPlain(line, font, maxWidth, measurer, options, emit)) {
      return undefined;
    }
  }
  return [lines, indents, widths];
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
    out.push({ text, style: piece.style });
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

// A hyphen between a letter or digit and a letter is a break opportunity (UAX #14 class HY,
// #394): 'well-known' may break after 'well-'. Not before a digit ('2020-01-15', '-1'), after a
// leading hyphen ('-flag') or inside a run of hyphens.
const RE_BEFORE_HYPHEN = /[\p{L}\p{N}]/u;
const RE_AFTER_HYPHEN = /\p{L}/u;

/**
 * The end of the first piece of `s[from, to)`, a part of `RE_PIECE`: after its first hyphen that
 * is a break opportunity, or `to`.
 */
function hyphenEnd(s: string, from: number, to: number): number {
  for (let at = from + 1; at + 1 < to; at++) {
    if (
      s[at] === '-' &&
      RE_BEFORE_HYPHEN.test(s[at - 1] as string) &&
      RE_AFTER_HYPHEN.test(s[at + 1] as string)
    ) {
      return at + 1;
    }
  }
  return to;
}

/** Splits pieces after each hyphen that is a break opportunity, in one scan of the text. */
function hyphenBreaks(parts: string[]): string[] {
  const out: string[] = [];
  for (const part of parts) {
    for (let from = 0, to = 0; from < part.length; from = to) {
      out.push(part.slice(from, (to = hyphenEnd(part, from, part.length))));
    }
  }
  return out;
}

interface WrapState {
  readonly out: Piece[][];
  current: Piece[];
  width: number;
  readonly font: FontKey;
  readonly measurer: Measurer;
  readonly small: Width;
  readonly max: number;
  readonly keep: boolean;
}

function commitLine(w: WrapState): void {
  w.out.push(w.current);
  w.current = [];
  w.width = 0;
}

function wrapBox(w: WrapState, piece: Piece): void {
  // One unbreakable piece: it starts a new line when it does not fit, and is never split.
  const bw = piece.box!.width;
  if (w.width > 0 && w.width + bw > w.max) commitLine(w);
  w.current.push(piece);
  w.width += bw;
}

function partMetrics(
  part: string,
  style: StyleBits,
  w: WrapState
): { leadLength: number; lead: number; coreWidth: number; trail: number } {
  const core = part.trim();
  if (core === '') {
    return { leadLength: part.length, lead: w.small(part, style), coreWidth: 0, trail: 0 };
  }
  const leadLength = part.length - part.trimStart().length;
  return {
    leadLength,
    lead: w.small(part.slice(0, leadLength), style),
    coreWidth: w.measurer.width(core, w.font, style),
    trail: w.small(part.slice(leadLength + core.length), style),
  };
}

/** A soft hyphen fits if its '-' does, or if the rest of the word does, which hides it. */
function shyFits(parts: readonly string[], p: number, style: StyleBits, w: WrapState): boolean {
  let k = p;
  while (k + 1 < parts.length && (parts[k] as string).endsWith(SHY)) k++;
  const rest = parts
    .slice(p, k + 1)
    .join('')
    .trimEnd()
    .replace(RE_SHY, '');
  const part = parts[p] as string;
  return (
    w.width + w.measurer.width(part.slice(0, -1) + '-', w.font, style) <= w.max ||
    w.width + w.measurer.width(rest, w.font, style) <= w.max
  );
}

function wrapPart(w: WrapState, parts: readonly string[], p: number, style: StyleBits): void {
  let part = parts[p] as string;
  const metrics = partMetrics(part, style, w);
  let lead = metrics.lead;
  const { leadLength, coreWidth, trail } = metrics;
  const fits = part.endsWith(SHY)
    ? shyFits(parts, p, style, w)
    : w.width + lead + coreWidth <= w.max;
  if (!fits && w.width > 0) {
    commitLine(w);
    part = part.slice(leadLength);
    lead = 0;
  }
  if (!w.keep && w.width === 0 && lead + coreWidth > w.max) {
    part = split(part, style, w.small, w.max, w.out);
    w.current.push({ text: part, style });
    w.width += w.measurer.width(part, w.font, style);
    return;
  }
  w.current.push({ text: part, style });
  w.width += lead + coreWidth + trail;
}

/**
 * Greedy word wrap. Returns lines of pieces whose trimmed width fits `max` where possible. A word
 * breaks at white space, CJK characters, break hints and hyphens. Each piece is measured once;
 * the white space around it and single characters come from `small`. A piece wider than `max` is
 * split between characters, or with `keep` left whole on its line.
 */
function wrap(
  pieces: Piece[],
  font: FontKey,
  measurer: Measurer,
  max: number,
  keep = false
): Piece[][] {
  const w: WrapState = {
    out: [],
    current: [],
    width: 0,
    font,
    measurer,
    small: smallWidths((text, style) => measurer.width(text, font, style)),
    max,
    keep,
  };
  for (const piece of pieces) {
    if (piece.box) {
      wrapBox(w, piece);
      continue;
    }
    const parts = hyphenBreaks(piece.text.match(RE_PIECE) ?? []);
    for (let p = 0; p < parts.length; p++) wrapPart(w, parts, p, piece.style);
  }
  if (w.current.length > 0 || w.out.length === 0) commitLine(w);
  return w.out;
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
 * Splits a piece wider than the whole line at characters, pushing every full line to `out` and
 * returning the rest. Zero-width characters and the character after a ZWJ stay attached. A chunk
 * is as wide as its characters, so each character is measured once.
 */
function split(
  part: string,
  style: StyleBits,
  charWidth: Width,
  max: number,
  out: Piece[][]
): string {
  let chunk = '';
  let chunkWidth = 0;
  let prev = '';
  for (const ch of part) {
    const w = charWidth(ch, style);
    const joined = chunk === '' || prev === ZWJ || w === 0 || ch.trim() === '';
    if (!joined && chunkWidth + w > max) {
      out.push([{ text: chunk, style }]);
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

const mustSplit = (keep: boolean, line: number, coreWidth: number, max: number): boolean =>
  !keep && line === 0 && coreWidth > max;

const trailWidth = (has: number, space: number, style: StyleBits, small: Width): number =>
  has === 0 ? 0 : space || small(' ', style);

const unitsOf = (measurer: Measurer): Units =>
  (measurer as Partial<SliceMeasurer>)[UNITS] ?? NO_UNITS;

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
  const keep = Boolean(options.keepWords);
  const [small, width] = plainWidths(text, font, style, measurer);
  // Without a table measurer every count of units and the size are 0, so each width below is
  // measured (`spanWidth`, and `small` for a space). With one, measuring gives the same number,
  // and it is measured only where the units' width is 0 or NaN.
  const table = unitsOf(measurer);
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
  let i = 0;
  while (i < text.length) {
    if (i >= part) part = pieceEnd(text, i);
    const next = hyphenEnd(text, i, part);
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
    if (mustSplit(keep, line, coreWidth, max)) {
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
): [small: Width, width: (from: number, to: number) => number] {
  const slice = (measurer as Partial<SliceMeasurer>)[SLICE];
  if (slice) {
    return [
      (t, s) => slice(t, 0, t.length, font, s),
      (from, to) => slice(text, from, to, font, style),
    ];
  }
  return [
    smallWidths((t, s) => measurer.width(t, font, s)),
    (from, to) => measurer.width(text.slice(from, to), font, style),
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
    if (last && !last.box && !piece.box && last.style === piece.style) last.text += piece.text;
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
      runs.push({ ...piece.box, style: piece.style } satisfies BoxRun);
      shift = 0;
      continue;
    }
    const text = piece.text.replace(RE_SHY, '');
    if (text === '') continue;
    runs.push(run(text, piece.style, measurer.width(text, font, piece.style), font.size, shift));
    shift = shiftOf(piece.style);
  }
  return runs;
}

// Inline code is drawn in the generic monospace family, which the table measures at 0.6 em.
const MONO = 'monospace' as SafeValue;

/** How far a run in `style` is shifted down from the baseline, in em (D710). */
function shiftOf(style: StyleBits): number {
  if (style & Style.Sup) return -0.4;
  return style & Style.Sub ? 0.3 : 0;
}

/** Extra SVG attributes for a monospace or sub/superscript run, or undefined when none apply. */
function runAttrs(style: StyleBits, size: number, from: number): Attrs | undefined {
  const shift = shiftOf(style);
  const mono = (style & Style.Mono) !== 0;
  const script = (style & (Style.Sub | Style.Sup)) !== 0;
  if (!mono && !script && shift === from) return undefined;
  const attrs: Writable<Attrs> = {};
  if (mono) attrs['font-family'] = MONO;
  if (script) attrs['font-size'] = size / SMALLER;
  if (shift !== from) attrs.dy = (shift - from) * size;
  return attrs;
}

/**
 * A run for the writer. Sub- and superscript runs are drawn at the size they are measured at and
 * shifted with `dy`; `from` is the shift of the run before in the line (in em, at font `size`), which
 * the run undoes. The line's height does not change.
 */
function run(text: string, style: StyleBits, width: number, size: number, from = 0): Run {
  if (style === 0 && from === 0) return { text, style, width };
  const r: Writable<Run> = { text, style, width };
  if (style & Style.Bold) r.bold = true;
  if (style & Style.Italic) r.italic = true;
  if (style & Style.Underline) r.underline = true;
  if (style & Style.Strike) r.strike = true;
  const attrs = runAttrs(style, size, from);
  if (attrs) r.attrs = attrs;
  return r;
}

type Writable<T> = { -readonly [K in keyof T]: T[K] };
