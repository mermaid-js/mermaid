// cspell:words dejavu hhea keycap
// Table measurer: the Node/worker default and the `deterministic: true` measurer
// (DESIGN §5.1, R-TEXT-6, R-TEXT-7). Sums advance widths from generated font tables.
import { ASCII_MAX, LATIN1_MAX, SPACE } from '../parser-kit/char-codes.ts';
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

/** How a face measures one weight: `table` (printable ASCII and Latin-1), `ranges` past Latin-1
 * (a format 2 table's, D895), `georgian` for Georgian blocks outside `ranges`, and `other`, the
 * mean a–z advance, where none of those has it. */
interface Advances {
  readonly table: Uint16Array;
  readonly other: number;
  readonly georgian: number;
  readonly ranges: ReadonlyMap<number, number> | undefined;
}

interface Face {
  /** Regular, then bold. */
  weights: readonly [Advances, Advances];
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
  const weight = (packed: string, w: 0 | 1): Advances => {
    const table = unpack(packed);
    return { table, other: meanLower(table), georgian: GEORGIAN_UNITS[w], ranges: ranges?.[w] };
  };
  return {
    weights: [weight(regular, 0), weight(bold, 1)],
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

/**
 * Fallback Georgian advance units (thousandths of an em) for regular and bold weights when no
 * format 2 font table supplies the code point (#9234). The default Latin stack has no Georgian
 * glyphs, so renderers fall back to system Georgian fonts whose letters are wider than the mean
 * lower-case Latin advance (~0.49 em).
 */
const GEORGIAN_UNITS: readonly [number, number] = [680, 750];

/** Whether `cp` is a regional indicator, half a flag. */
const isRegional = (cp = 0): boolean => cp >= 0x1f1e6 && cp <= 0x1f1ff;

/** Whether `cp` is a skin-tone modifier. */
const isTone = (cp = 0): boolean => cp >= 0x1f3fb && cp <= 0x1f3ff;

/** Whether `cp` is one of the symbols (♀ ⚕ ❤ ✈ ☝) that emoji sequences use. */
const isSymbol = (cp = 0): boolean => cp >= 0x2100 && cp <= 0x2bff;

/**
 * Whether `cp` is an emoji: a pictograph (astral, neither half a flag nor a skin tone), or one of
 * the symbols (♀ ⚕ ❤ ✈ ☝) that emoji sequences use.
 */
const isEmoji = (cp = 0): boolean =>
  (cp >= 0x1f000 && cp <= 0x1ffff && !isRegional(cp) && !isTone(cp)) || isSymbol(cp);

/**
 * Whether `cp` at `end` joins the glyph that starts at `i`, after `prev`; `beforeZwj` is whether
 * the glyph ended in an emoji before its last ZWJ.
 */
function joins(
  text: string,
  i: number,
  end: number,
  cp: number,
  prev: number,
  beforeZwj: boolean
): boolean {
  if (isTone(cp)) return isEmoji(prev);
  if (cp === KEYCAP) return end - i === (prev === VS16 ? 2 : 1) && RE_KEY.test(text.charAt(i));
  if (isEmoji(cp)) return prev === ZWJ && beforeZwj;
  return cp > 0xffff ? cp >> 12 === 0xe0 : isZeroWidth(cp);
}

/**
 * Where the glyph that starts at `i` ends within `to`: a code point, or a pair of regional
 * indicators (a flag), and what joins it (D895, D901): zero-width characters and tags, a keycap
 * mark after its key, a skin tone right after an emoji, and an emoji after a ZWJ that follows an
 * emoji (past one skin tone and one U+FE0F). A glyph measures alone as it does within its text,
 * so label wrapping that breaks between glyphs never breaks an emoji sequence.
 */
export function glyphEnd(text: string, i: number, to = text.length): number {
  let cp = text.codePointAt(i) as number;
  let end = i + (cp > 0xffff ? 2 : 1);
  if (isRegional(cp) && end < to && isRegional(text.codePointAt(end))) end += 2;
  // The code point before `end`; whether the glyph so far ends in an emoji, past one skin tone
  // and one U+FE0F; and whether it did before the last ZWJ.
  let prev = cp;
  let emoji = isEmoji(cp);
  let beforeZwj = false;
  for (; end < to; end += cp > 0xffff ? 2 : 1, prev = cp) {
    cp = text.codePointAt(end) as number;
    if (!joins(text, i, end, cp, prev, beforeZwj)) break;
    if (cp === ZWJ) beforeZwj = emoji;
    emoji = isEmoji(cp) || ((isTone(cp) || (cp === VS16 && prev !== VS16)) && emoji);
  }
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

/** Whether `c` is in the Georgian, Georgian Extended or Georgian Supplement block (#9234). */
function isGeorgian(c: number): boolean {
  return (
    (c >= 0x10a0 && c <= 0x10ff) || (c >= 0x1c90 && c <= 0x1cbf) || (c >= 0x2d00 && c <= 0x2d2f)
  );
}

function isZeroWidth(c: number): boolean {
  return (
    c < 0x20 ||
    (c >= 0x7f && c < 0xa0) ||
    c === 0xad ||
    (c >= 0x300 && c <= 0x36f) ||
    (c >= 0x200b && c <= 0x200f) ||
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
  const a = f.weights[(style & Style.Bold) !== 0 || font.weight >= 600 ? 1 : 0];
  const mono = (style & Style.Mono) !== 0;
  // Printable ASCII, most label text, in a loop of its own. From the first other character on,
  // the rest is measured glyph by glyph, from the character before it (a keycap's key).
  const table = a.table;
  let units = 0;
  let last = 0;
  for (let i = from; i < to; i++) {
    const c = text.charCodeAt(i);
    if (c < SPACE || c >= ASCII_MAX)
      return units - last + glyphsUnits(a, mono, text, i > from ? i - 1 : i, to);
    units += last = mono ? 600 : (table[c - SPACE] ?? a.other);
  }
  return units;
}

/**
 * The advance units of `text[from, to)`, glyph by glyph (`glyphEnd`, D895, D901): each glyph's
 * first character's, or one wide glyph for an emoji, a flag, a key with its keycap mark (which
 * joins only a key), or a symbol with U+FE0F or a skin tone after it.
 */
function glyphsUnits(a: Advances, mono: boolean, text: string, from: number, to: number): number {
  let units = 0;
  for (let i = from, end; i < to; i = end) {
    end = glyphEnd(text, i, to);
    const cp = text.codePointAt(i) as number;
    const next = end > i + 1 ? text.codePointAt(i + 1) : 0;
    const mark = next === VS16 ? i + 2 : i + 1;
    if (cp > 0xffff ? cp >> 12 === 0xe0 : isZeroWidth(cp)) continue;
    units +=
      cp > 0xffff ||
      (isSymbol(cp) && (next === VS16 || isTone(next))) ||
      (mark < end && text.charCodeAt(mark) === KEYCAP)
        ? wideUnits(mono)
        : charAdvance(cp, mono, a);
  }
  return units;
}

/** The advance units of `c`, outside printable ASCII, on its own. */
function charAdvance(
  c: number,
  mono: boolean,
  { table, other, georgian, ranges }: Advances
): number {
  if (isWide(c)) return wideUnits(mono);
  if (mono) return 600;
  if (c < ASCII_MAX) return table[c - 0x20] ?? other;
  if (c <= LATIN1_MAX) return table[c - 0xa0 + LATIN1_AT] ?? other;
  return ranges?.get(c) ?? (isGeorgian(c) ? georgian : other);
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
