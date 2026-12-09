// cspell:words dejavu hhea keycap
// Table measurer: the Node/worker default and the `deterministic: true` measurer
// (DESIGN §5.1, R-TEXT-6, R-TEXT-7). Sums advance widths from generated font tables.
import {
  ASCII_MAX,
  HIGH_SURROGATE_FIRST,
  HIGH_SURROGATE_LAST,
  LATIN1_MAX,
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

interface Face {
  regular: Uint16Array;
  bold: Uint16Array;
  /** Advance for characters outside the table: the mean a–z advance, per weight. */
  regularDefault: number;
  boldDefault: number;
  /** Advances by code point past Latin-1, regular then bold (D895): a format 2 table's ranges. */
  ranges?: Ranges;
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
  const r = unpack(regular);
  const b = unpack(bold);
  return {
    regular: r,
    bold: b,
    regularDefault: meanLower(r),
    boldDefault: meanLower(b),
    ranges,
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

/** The regional indicators that run up to `i`, counted back. */
function regionalsBefore(text: string, i: number): number {
  let n = 0;
  while (isRegional(text.codePointAt(i - 2 * n - 2))) n++;
  return n;
}

/**
 * Whether `cp`, at `i`, adds nothing to the glyph before it: a zero-width character, a skin-tone
 * modifier, a tag, a variation selector, or an emoji a ZWJ joins to it: a pictograph or one of
 * the symbols (♀ ⚕ ❤ ✈) that ZWJ sequences use, not a regional indicator (D895).
 */
function joinsGlyph(text: string, i: number, cp: number): boolean {
  if (cp > 0xffff ? (cp >= 0x1f3fb && cp <= 0x1f3ff) || cp >> 12 === 0xe0 : isZeroWidth(cp))
    return true;
  return (
    text.charCodeAt(i - 1) === ZWJ &&
    !isRegional(cp) &&
    (cp >= 0x1f000 ? cp <= 0x1ffff : cp >= 0x2100 && cp <= 0x2bff)
  );
}

/**
 * Where the glyph that starts at `i` ends: a code point, or a pair of regional indicators (a
 * flag), with what `joinsGlyph`. A glyph measures alone as it does within its text, so label
 * wrapping that breaks between glyphs never breaks an emoji sequence, and measures each piece
 * as part of the whole (D895).
 */
export function glyphEnd(text: string, i: number): number {
  let cp = text.codePointAt(i) as number;
  let end = i + (cp > 0xffff ? 2 : 1);
  if (isRegional(cp) && isRegional(text.codePointAt(end))) end += 2;
  while (end < text.length && joinsGlyph(text, end, (cp = text.codePointAt(end) as number)))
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
    // Combining marks for symbols, the keycap mark U+20E3 among them.
    (c >= 0x20d0 && c <= 0x20ff) ||
    (c >= 0xdc00 && c <= 0xdfff) ||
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
 * The advance units face `f` sums for `text[from, to)`, in thousandths of an em. They are
 * integers, and integers well below 2^53 add up exactly, so the units of a slice are the sum of
 * the units of its parts in any order.
 */
function tableUnits(
  f: Face,
  text: string,
  from: number,
  to: number,
  font: FontKey,
  style: StyleBits
): number {
  const mono = (style & Style.Mono) !== 0;
  const bold = (style & Style.Bold) !== 0 || font.weight >= 600;
  const table = bold ? f.bold : f.regular;
  const other = bold ? f.boldDefault : f.regularDefault;
  const ranges = f.ranges?.[bold ? 1 : 0];
  let units = 0;
  for (let i = from; i < to; i++) {
    const c = text.charCodeAt(i);
    if (c >= SPACE && c < ASCII_MAX) units += mono ? 600 : (table[c - SPACE] ?? other);
    else if (c >= HIGH_SURROGATE_FIRST && c <= HIGH_SURROGATE_LAST)
      units += astralAdvance(text, i, mono);
    else if (c === KEYCAP) units += keycapAdvance(text, i, mono, table, other);
    else if (!joinsGlyph(text, i, c)) units += charAdvance(c, mono, table, other, ranges);
  }
  return units;
}

/**
 * The advance units of `c`, outside printable ASCII or a keycap's key, on its own: in `table`, or
 * past Latin-1 in `ranges` (`other` where neither has it).
 */
function charAdvance(
  c: number,
  mono: boolean,
  table: Uint16Array,
  other: number,
  ranges?: ReadonlyMap<number, number>
): number {
  if (isWide(c)) return wideUnits(mono);
  if (mono) return 600;
  if (c < ASCII_MAX) return table[c - 0x20] ?? other;
  if (c <= LATIN1_MAX) return table[c - 0xa0 + LATIN1_AT] ?? other;
  return ranges?.get(c) ?? other;
}

/**
 * The advance units of the astral character, emoji or CJK, whose high surrogate is at `i` (the
 * low one adds nothing): one em, or none where it `joinsGlyph` or is the second regional
 * indicator of a pair.
 */
function astralAdvance(text: string, i: number, mono: boolean): number {
  const cp = text.codePointAt(i) as number;
  const second = isRegional(cp) && regionalsBefore(text, i) % 2 === 1;
  return second || joinsGlyph(text, i, cp) ? 0 : wideUnits(mono);
}

/**
 * The advance units of a keycap mark at `i`: what makes its key (a digit, `#` or `*`, with or
 * without U+FE0F) one em, else none.
 */
function keycapAdvance(
  text: string,
  i: number,
  mono: boolean,
  table: Uint16Array,
  other: number
): number {
  const at = text.charCodeAt(i - 1) === VS16 ? i - 2 : i - 1;
  if (!RE_KEY.test(text.charAt(at))) return 0;
  return wideUnits(mono) - charAdvance(text.charCodeAt(at), mono, table, other);
}

/** Measures `text[from, to)` as `width` measures that slice, bit for bit, without slicing it. */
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
 * can add up the units of a line's words and scale them once, bit for bit the line's width.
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
