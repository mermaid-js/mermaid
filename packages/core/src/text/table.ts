// cspell:words dejavu hhea keycap
// Table measurer: the Node/worker default and the `deterministic: true` measurer
// (DESIGN §5.1, R-TEXT-6, R-TEXT-7). Sums advance widths from generated font tables.
import {
  ASCII_MAX,
  HIGH_SURROGATE_FIRST,
  HIGH_SURROGATE_LAST,
  LATIN1_MAX,
  LOW_SURROGATE_FIRST,
  LOW_SURROGATE_LAST,
  SPACE,
} from '../parser-kit/char-codes.ts';
import { familyNames } from './fonts.ts';
import {
  markMonotone,
  SMALLER,
  Style,
  type FontKey,
  type Measurer,
  type StyleBits,
  type VerticalMetrics,
} from './measurer.ts';
import { FACES } from './metrics.ts';

/**
 * How a face measures one style: `table` (printable ASCII and Latin-1) and `ranges` (past Latin-1,
 * a format 2 table's, D895), `other` where neither has it, and whether it is monospace.
 */
interface Advances {
  readonly mono: boolean;
  readonly table: Uint16Array;
  /** The mean a–z advance. */
  readonly other: number;
  readonly ranges: ReadonlyMap<number, number> | undefined;
}

interface Face {
  /** Regular, bold, regular monospace and bold monospace, made once per face. */
  styles: readonly [Advances, Advances, Advances, Advances];
  /** ascent, descent, line height in thousandths of an em */
  vertical: readonly [number, number, number];
}

/** The sans table, read from Arimo (D895): the fallback for a family with no table. */
const SANS_FACE = 'arimo';
/**
 * Names measured with the Courier New row (D644): Courier, the generic monospace families, and
 * the monospace fonts whose advance is within 1% of Courier New's 600/1000 em, as read from
 * their font files (Menlo and DejaVu Sans Mono 602, the others 600).
 */
const MONO_FACE = 'courier new';
/**
 * The names measured with another family's row: the monospace names with Courier New's, and
 * Arial, Liberation Sans and Helvetica, which have Arimo's advances, with Arimo's (D895, D897).
 */
const ALIASES: ReadonlyMap<string, string> = new Map([
  ...[
    'courier',
    'monospace',
    'ui-monospace',
    'andale mono',
    'dejavu sans mono',
    'liberation mono',
    'menlo',
    'monaco',
    'pt mono',
  ].map((name) => [name, MONO_FACE] as const),
  ...['arial', 'liberation sans', 'helvetica'].map((name) => [name, SANS_FACE] as const),
]);
// Table index of a code point: printable ASCII, then Latin-1 from U+00A0.
const LATIN1_AT = 0x7f - 0x20;

function unpack(packed: string): Uint16Array {
  const out = new Uint16Array(packed.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(packed.slice(i * 2, i * 2 + 2), 36);
  return out;
}

function meanLower(table: Uint16Array): number {
  let sum = 0;
  for (let c = 0x61; c <= 0x7a; c++) sum += table[c - 0x20] ?? 0;
  return Math.round(sum / 26);
}

function toFace([ascent, descent, lineGap, regular, bold, ranges]: Row): Face {
  const weights = [unpack(regular), unpack(bold)] as const;
  const style = (w: 0 | 1, mono: boolean): Advances => ({
    mono,
    table: weights[w],
    other: meanLower(weights[w]),
    ranges: ranges?.[w],
  });
  return {
    styles: [style(0, false), style(1, false), style(0, true), style(1, true)],
    vertical: [ascent, descent, ascent + descent + lineGap],
  };
}

/** Advances by code point past Latin-1, for regular and for bold text (D895). */
export type Ranges = readonly [ReadonlyMap<number, number>, ReadonlyMap<number, number>];

/**
 * A face's row as in `FACES`: ascent, descent, line gap, regular and bold advances, and the
 * ranges of a format 2 font table.
 */
export type Row = readonly [number, number, number, string, string, Ranges?];

/**
 * The built-in row for a family name, through the aliases (D644, D895). `FACES` has a null
 * prototype, so a family named `constructor` or `__proto__` has no row.
 */
export const builtInRow = (name: string): Row | undefined => FACES[ALIASES.get(name) ?? name];

const ZWJ = 0x200d;
const VS16 = 0xfe0f;
const KEYCAP = 0x20e3;
// A keycap's key: a digit, `#` or `*`.
const RE_KEY = /[\d#*]/;

/** The advance units of a wide glyph: one em, or two monospace cells. */
const wideUnits = (mono: boolean): number => (mono ? 1200 : 1000);

/** Whether `cp` is a regional indicator, half a flag. */
const isRegional = (cp = 0): boolean => cp >= 0x1f1e6 && cp <= 0x1f1ff;

/** Whether `cp` is a skin-tone modifier. */
const isTone = (cp = 0): boolean => cp >= 0x1f3fb && cp <= 0x1f3ff;

/** Whether `cp` is one of the symbols (♀ ⚕ ❤ ✈ ☝) that emoji sequences use. */
const isSymbol = (cp = 0): boolean => cp >= 0x2100 && cp <= 0x2bff;

/** Whether `cp` is an emoji pictograph: astral, neither half a flag nor a skin tone. */
const isPictograph = (cp = 0): boolean =>
  cp >= 0x1f000 && cp <= 0x1ffff && !isRegional(cp) && !isTone(cp);

const isHigh = (c: number): boolean => c >= HIGH_SURROGATE_FIRST && c <= HIGH_SURROGATE_LAST;
const isLow = (c: number): boolean => c >= LOW_SURROGATE_FIRST && c <= LOW_SURROGATE_LAST;

/** The code point of `text[from, j)` that ends at `j`, if any. */
function cpBefore(text: string, from: number, j: number): number | undefined {
  if (j <= from) return undefined;
  const c = text.charCodeAt(j - 1);
  return isLow(c) && j - 2 >= from && isHigh(text.charCodeAt(j - 2)) ? text.codePointAt(j - 2) : c;
}

/**
 * Whether the glyph of `text[from, j)` that ends at `j` is an emoji, past a U+FE0F and a skin
 * tone: what a ZWJ at `j` joins the next emoji to (D895, D901).
 */
function emojiBefore(text: string, from: number, j: number): boolean {
  const pastSelector = j > from && text.charCodeAt(j - 1) === VS16 ? j - 1 : j;
  const end = isTone(cpBefore(text, from, pastSelector)) ? pastSelector - 2 : pastSelector;
  const cp = cpBefore(text, from, end);
  return isPictograph(cp) || isSymbol(cp);
}

/** Whether a keycap mark at `i` follows its key (with or without U+FE0F) in `text[from, i)`. */
function keyBefore(text: string, from: number, i: number): boolean {
  const at = text.charCodeAt(i - 1) === VS16 ? i - 2 : i - 1;
  return at >= from && RE_KEY.test(text.charAt(at));
}

/**
 * Whether `cp`, at `i`, belongs to the glyph before it in `text[from, i)`: a zero-width
 * character, a tag, a keycap mark after its key, a skin tone right after an emoji, or a
 * pictograph or symbol a ZWJ joins to an emoji (D895, D901).
 */
function joinsGlyph(text: string, from: number, i: number, cp: number): boolean {
  if (cp > 0xffff ? cp >> 12 === 0xe0 : isZeroWidth(cp)) return true;
  if (cp === KEYCAP) return keyBefore(text, from, i);
  if (isTone(cp)) {
    const base = cpBefore(text, from, i);
    return isPictograph(base) || isSymbol(base);
  }
  return (
    i > from &&
    text.charCodeAt(i - 1) === ZWJ &&
    (isPictograph(cp) || isSymbol(cp)) &&
    emojiBefore(text, from, i - 1)
  );
}

/**
 * Where the glyph that starts at `i` ends: a code point, or a pair of regional indicators (a
 * flag), with what `joinsGlyph`. A glyph measures alone as it does within its text, so label
 * wrapping that breaks between glyphs never breaks an emoji sequence, and measures each piece
 * as part of the whole (D895, D901).
 */
export function glyphEnd(text: string, i: number): number {
  let cp = text.codePointAt(i) as number;
  let end = i + (cp > 0xffff ? 2 : 1);
  if (isRegional(cp) && isRegional(text.codePointAt(end))) end += 2;
  while (end < text.length && joinsGlyph(text, i, end, (cp = text.codePointAt(end) as number)))
    end += cp > 0xffff ? 2 : 1;
  return end;
}

function isWide(c: number): boolean {
  return (
    (c >= 0x1100 && c <= 0x115f) ||
    (c >= 0x2e80 && c <= 0xa4cf) ||
    (c >= 0xac00 && c <= 0xd7a3) ||
    (c >= 0xf900 && c <= 0xfaff) ||
    (c >= 0xfe30 && c <= 0xfe4f) ||
    (c >= 0xff00 && c <= 0xff60) ||
    (c >= 0xffe0 && c <= 0xffe6)
  );
}

function isZeroWidth(c: number): boolean {
  return (
    c < 0x20 ||
    (c >= 0x7f && c < 0xa0) ||
    c === 0xad ||
    (c >= 0x300 && c <= 0x36f) ||
    (c >= 0x200b && c <= 0x200f) ||
    isLow(c) ||
    (c >= 0xfe00 && c <= 0xfe0f) ||
    c === 0xfeff
  );
}

/**
 * The width of `text[from, to)` in face `f`: its {@link tableUnits} at its {@link tableSize}, so
 * label layout can measure a slice of a label without slicing it.
 */
function tableWidth(
  f: Face,
  text: string,
  from: number,
  to: number,
  font: FontKey,
  style: StyleBits
): number {
  return unitsWidth(tableUnits(f, text, from, to, font, style), tableSize(font, style));
}

/** The px size the table measures `style` at: smaller for sub- and superscript. */
function tableSize(font: FontKey, style: StyleBits): number {
  return style & (Style.Sub | Style.Sup) ? font.size / SMALLER : font.size;
}

/**
 * The px width of `units` advance units at `size` px: the one place a table measurer scales, so
 * a width from units added up elsewhere is bit for bit the width of the text they sum.
 */
export function unitsWidth(units: number, size: number): number {
  return (units * size) / 1000;
}

/**
 * The advance units face `f` sums for `text[from, to)`, in thousandths of an em, as for the text
 * cut out: nothing before `from` counts. They are integers, and integers well below 2^53 add up
 * exactly, so the units of a slice are the sum of the units of its parts, cut between glyphs
 * (`glyphEnd`), in any order (D645, D901).
 */
function tableUnits(
  f: Face,
  text: string,
  from: number,
  to: number,
  font: FontKey,
  style: StyleBits
): number {
  const a = f.styles[
    ((style & Style.Bold) !== 0 || font.weight >= 600 ? 1 : 0) + (style & Style.Mono ? 2 : 0)
  ] as Advances;
  // Printable ASCII, most label text, in a loop of its own; the rest from the first other
  // character on.
  const table = a.table;
  let units = 0;
  for (let i = from; i < to; i++) {
    const c = text.charCodeAt(i);
    if (c < SPACE || c >= ASCII_MAX) return units + restUnits(a, text, from, i, to);
    units += a.mono ? 600 : (table[c - SPACE] ?? a.other);
  }
  return units;
}

/** The advance units of `text[at, to)`, from its first character outside printable ASCII on. */
function restUnits(a: Advances, text: string, from: number, at: number, to: number): number {
  const { mono, table, other } = a;
  let units = 0;
  for (let i = at; i < to; i++) {
    const c = text.charCodeAt(i);
    if (c >= SPACE && c < ASCII_MAX) units += mono ? 600 : (table[c - SPACE] ?? other);
    else if (isHigh(c)) units += astralAdvance(text, from, i, to, a);
    else units += advance(text, from, i, c, a);
  }
  return units;
}

/**
 * Where the run of regional indicators that starts at `i` ends within `to`. They pair from its
 * start: one em per flag, an odd one out one em (D895, D901).
 */
function flagsEnd(text: string, i: number, to: number): number {
  let end = i;
  while (end + 2 <= to && isRegional(text.codePointAt(end))) end += 2;
  return end;
}

/**
 * The advance units of `text[i]`, `c`, outside printable ASCII and not astral. An emoji
 * sequence measures as one glyph (D895): what `joinsGlyph` adds nothing, and U+FE0F, a keycap
 * mark or a skin tone adds what makes the symbol or key before it one wide glyph.
 */
function advance(text: string, from: number, i: number, c: number, a: Advances): number {
  // Latin-1 and the controls never belong to an emoji sequence.
  if (c <= LATIN1_MAX) return isZeroWidth(c) ? 0 : charAdvance(c, a);
  if (isLow(c)) return 0;
  if (isWide(c)) return wideUnits(a.mono);
  if (c === VS16 || c === KEYCAP) return promotion(text, from, i, c, a);
  return joinsGlyph(text, from, i, c) ? 0 : charAdvance(c, a);
}

/** The advance units of `c`, outside printable ASCII, on its own. */
function charAdvance(c: number, { mono, table, other, ranges }: Advances): number {
  if (isWide(c)) return wideUnits(mono);
  if (mono) return 600;
  if (c < ASCII_MAX) return table[c - 0x20] ?? other;
  if (c <= LATIN1_MAX) return table[c - 0xa0 + LATIN1_AT] ?? other;
  return ranges?.get(c) ?? other;
}

/**
 * The advance units of the astral character, emoji or CJK, whose high surrogate is at `i` (the
 * low one adds nothing): one em, none where it `joinsGlyph`, and for a skin tone after a symbol
 * what makes the symbol one em. The first regional indicator of a run measures the whole run
 * in `text[i, to)`, the others nothing, so a run costs time linear in its length.
 */
function astralAdvance(text: string, from: number, i: number, to: number, a: Advances): number {
  const cp = text.codePointAt(i) as number;
  if (isRegional(cp)) {
    if (isRegional(cpBefore(text, from, i))) return 0;
    return Math.ceil((flagsEnd(text, i, to) - i) / 4) * wideUnits(a.mono);
  }
  if (isTone(cp) && isSymbol(cpBefore(text, from, i))) return promotion(text, from, i, cp, a);
  return joinsGlyph(text, from, i, cp) ? 0 : wideUnits(a.mono);
}

/**
 * The advance units of U+FE0F, a keycap mark or a skin tone at `i`: what makes the key or the
 * symbol before it one wide glyph. A keycap mark without a key measures as itself, U+FE0F after
 * anything else as nothing.
 */
function promotion(text: string, from: number, i: number, c: number, a: Advances): number {
  if (c === KEYCAP) {
    if (!keyBefore(text, from, i)) return charAdvance(c, a);
    return (
      wideUnits(a.mono) -
      charAdvance(text.charCodeAt(text.charCodeAt(i - 1) === VS16 ? i - 2 : i - 1), a)
    );
  }
  const base = cpBefore(text, from, i) ?? 0;
  const ownWidth = isSymbol(base) && !joinsGlyph(text, from, i - 1, base);
  return ownWidth ? wideUnits(a.mono) - charAdvance(base, a) : 0;
}

/**
 * Measures `text[from, to)` as `width` measures that slice, bit for bit, without slicing it
 * (D645). Nothing before `from` counts, so the widths of two slices add up to the width of both
 * only where the cut falls between glyphs (`glyphEnd`), as every cut label wrapping makes does
 * (D901).
 */
export type Slice = (
  text: string,
  from: number,
  to: number,
  font: FontKey,
  style: StyleBits
) => number;

/** Where a table measurer keeps its {@link Slice}, so label layout can find it (D645). */
export const SLICE: unique symbol = Symbol('slice');

/**
 * A table measurer's advance units: `units` sums them for `text[from, to)` and `size` is the px
 * size it measures a style at. Its {@link Slice} is {@link unitsWidth} of the two, so label layout
 * can add up the units of a line's words and scale them once, bit for bit the line's width, as
 * long as the words are cut between glyphs (`glyphEnd`, D901).
 */
export interface Units {
  readonly units: Slice;
  readonly size: (font: FontKey, style: StyleBits) => number;
}

/** Where a table measurer keeps its {@link Units}. */
export const UNITS: unique symbol = Symbol('units');

/** A measurer that can measure part of a string; every table measurer is one. */
export interface SliceMeasurer extends Measurer {
  readonly [SLICE]: Slice;
  readonly [UNITS]: Units;
}

/**
 * A table measurer (DESIGN §5.1) that measures a family with the row `row` gives for it, else
 * with the sans table's (Arimo, D895), with caches of its own. `id` enters the determinism key (R-ARCH-6).
 */
export function tableMeasurerWith(
  row: (name: string) => Row | undefined,
  id: string
): SliceMeasurer {
  const faces = new Map<string, Face>();
  const stacks = new Map<string, Face>();

  const face = (name: string): Face | undefined => {
    let f = faces.get(name);
    if (f) return f;
    const r = row(name);
    if (r) faces.set(name, (f = toFace(r)));
    return f;
  };

  // The last font stack asked for and its face: a render measures most labels in one stack.
  // Keyed on the stack's text, whose face this measurer's fixed `row` decides once and for all,
  // so it always equals what `stacks` gives. It lives with the measurer and is never reset.
  let lastStack: string | undefined;
  let lastFace: Face | undefined;

  const faceFor = (stack: string): Face => {
    if (stack === lastStack) return lastFace as Face;
    let f = stacks.get(stack);
    if (!f) {
      for (const name of familyNames(stack)) if ((f = face(name))) break;
      f ??= face(SANS_FACE) as Face;
      if (stacks.size >= 256) stacks.clear();
      stacks.set(stack, f);
    }
    lastStack = stack;
    return (lastFace = f);
  };

  const slice: Slice = (text, from, to, font, style) =>
    tableWidth(faceFor(font.family), text, from, to, font, style);

  // The last font object this measurer gave metrics for, and those metrics: a render lays out
  // its labels in a few font objects, mostly the same one many times running. Keyed on the object
  // (a `FontKey` is read-only), not on any text; it keeps that one object and its metrics from one
  // call to the next, across renders, until another font object is measured.
  let lastFont: FontKey | undefined;
  let lastMetrics: VerticalMetrics = { ascent: 0, descent: 0, lineHeight: 0 };

  const measurer: Measurer = {
    id,
    width: (text, font, style) => slice(text, 0, text.length, font, style),
    metrics(font: FontKey): VerticalMetrics {
      if (font === lastFont) return lastMetrics;
      const [ascent, descent, lineHeight] = faceFor(font.family).vertical;
      lastFont = font;
      return (lastMetrics = {
        ascent: (ascent * font.size) / 1000,
        descent: (descent * font.size) / 1000,
        lineHeight: (lineHeight * font.size) / 1000,
      });
    },
  };
  const units: Units = {
    units: (text, from, to, font, style) =>
      tableUnits(faceFor(font.family), text, from, to, font, style),
    size: tableSize,
  };
  // Not enumerable: a spread copy with its own `width` must not be measured by the slice.
  return markMonotone(
    Object.defineProperties(measurer, {
      [SLICE]: { value: slice },
      [UNITS]: { value: units },
    }) as SliceMeasurer
  );
}

/** The table measurer with the built-in tables only. */
export const tableMeasurer: SliceMeasurer = tableMeasurerWith(builtInRow, 'table');
