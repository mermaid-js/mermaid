// cspell:words kinsoku
// Word-wrapping and line-break primitives for `label.ts` (DESIGN §5.3, #394, #1452, D901).
import { SPACE } from '../parser-kit/char-codes.ts';
import type { FontKey, Measurer, StyleBits } from './measurer.ts';
import { UNITS, glyphEnd, unitsWidth, type SliceMeasurer } from './table.ts';

const ZWJ = '\u200d';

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

const RE_CJK = new RegExp(`[${CJK}]`);
export const RE_PIECE = new RegExp(
  `\\s*(?:[${OPEN}]*[${CJK}][${MARKS}]*(?:[${CLOSE}][${MARKS}]*)*|[^\\s${CJK}${HINT}]+[${HINT}]*[${CLOSE}]*|[${HINT}]+)\\s*|\\s+`,
  'g'
);

// Chromium/Blink UAX #14 punctuation break opportunities inside a non-CJK word (#394, #1452).
const DASH_AFTER = '\u2010\u2012\u2013';
const NO_START = `\\s${HINT}"'/\\u2010-\\u2013${CLOSE}`;
const OPEN_BEFORE = `\\s<${OPEN}`;
const CURRENCY = '€£¥¢°±‰';
export const RE_MAY_BREAK = new RegExp(`[-?([{<$%${CURRENCY}¡¿${DASH_AFTER}—…]`);
const RE_BREAK = new RegExp(
  `(?<=[^${OPEN_BEFORE}-])-(?=[^\\d$${NO_START}-])|` +
    `(?:(?<=[^${OPEN_BEFORE}])[${DASH_AFTER}]|…)(?=[^-${NO_START}])|` +
    `(?=[^${OPEN_BEFORE}—]—).|—(?=[^-—${NO_START}])|\\?(?=[^${NO_START}])|` +
    `[!"#%&)-,.:;=>\\\\\\]|}~](?=[([{<])|` +
    `\\$(?=[%${CURRENCY}])|[%${CURRENCY}](?=[$%${CURRENCY}])|` +
    `[!.,:;)\\]}/](?=[${CURRENCY}¡¿])`,
  'g'
);

export type Width = (text: string, style: StyleBits) => number;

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
export function lineBreaks(parts: string[]): string[] {
  const out: string[] = [];
  for (const part of parts) {
    let brk = 0;
    for (let from = 0, to = 0; from < part.length; from = to) {
      brk = breakAt(part, from, brk);
      out.push(part.slice(from, (to = Math.min(brk, part.length))));
    }
  }
  return out;
}

/** Widths of short strings that repeat within a label (spaces, single characters), per style. */
export function smallWidths(measure: Width): Width {
  const widths = new Map<string, number>();
  return (text, style) => {
    if (text === '') return 0;
    const key = `${style}\0${text}`;
    let w = widths.get(key);
    if (w === undefined) widths.set(key, (w = measure(text, style)));
    return w;
  };
}

/**
 * Splits a piece wider than the whole line between glyphs (`glyphEnd`), invoking `emit` for every
 * full line and returning the trailing chunk.
 */
export function splitGlyphs(
  part: string,
  style: StyleBits,
  charWidth: Width,
  max: number,
  emit: (chunk: string) => void
): string {
  let chunk = '';
  let chunkWidth = 0;
  for (let i = 0, end = 0; i < part.length; i = end) {
    const ch = part.slice(i, (end = glyphEnd(part, i)));
    const w = charWidth(ch, style);
    const joined = chunk === '' || chunk.endsWith(ZWJ) || w === 0 || ch.trim() === '';
    if (!joined && chunkWidth + w > max) {
      emit(chunk);
      chunk = '';
      chunkWidth = 0;
    }
    chunk += ch;
    chunkWidth += w;
  }
  return chunk;
}

/** Exact table-unit width when `text` is strictly guaranteed to fit `max` without wrap, else -1. */
export function exactFitWidth(
  text: string,
  font: FontKey,
  style: StyleBits,
  max: number,
  measurer: Measurer
): number {
  const table = (measurer as Partial<SliceMeasurer>)[UNITS];
  if (!table) return -1;
  const w = unitsWidth(table.units(text, 0, text.length, font, style), table.size(font, style));
  return w > 0 && (max === Infinity || (text.length < 1e5 && w * (1 + 1e-9) < max)) ? w : -1;
}

const nextPiece = (text: string, i: number, hasCjk: boolean): number => {
  if (hasCjk) {
    RE_PIECE.lastIndex = i;
    RE_PIECE.test(text);
    return RE_PIECE.lastIndex;
  }
  const sp = text.indexOf(' ', i);
  return sp < 0 ? text.length : sp + 1;
};

const nextBreak = (text: string, i: number, brk: number): number =>
  brk <= i + 1 ? breakAt(text, i, brk) : brk;

const mustSplit = (
  keep: boolean | undefined,
  line: number,
  coreWidth: number,
  max: number
): boolean => !keep && line === 0 && coreWidth > max;

function splitPlain(
  slice: string,
  style: StyleBits,
  charW: Width,
  max: number,
  emit: (text: string, width: number) => void
): number {
  const rest = splitGlyphs(slice, style, charW, max, (chunk) => emit(chunk, charW(chunk, style)));
  return slice.length - rest.length;
}

/**
 * `wrap` and `finish` for a plain label measured by a table measurer: trimmed, one source line,
 * words separated by single spaces, no markup, break hints or other white space. Passes each
 * emitted line and width to `emit`.
 */
export function wrapPlain(
  text: string,
  font: FontKey,
  max: number,
  measurer: Measurer,
  options: { readonly style?: StyleBits; readonly keepWords?: boolean },
  emit: (text: string, width: number) => void
): boolean {
  const table = (measurer as Partial<SliceMeasurer>)[UNITS];
  if (!table) return false;
  const style = options.style ?? 0;
  const size = table.size(font, style);
  const spaceUnits = table.units(' ', 0, 1, font, style);
  const space = unitsWidth(spaceUnits, size);
  const hasCjk = RE_CJK.test(text);
  let brk = RE_MAY_BREAK.test(text) ? 0 : Infinity;
  let line = 0;
  let start = 0;
  let end = 0;
  let units = 0;
  let gap = 0;
  let part = 0;
  let i = 0;
  while (i < text.length) {
    if (i >= part) part = nextPiece(text, i, hasCjk);
    brk = nextBreak(text, i, brk);
    const next = Math.min(brk, part);
    const hasSpace = Number(text.charCodeAt(next - 1) === SPACE);
    const core = next - hasSpace;
    const coreUnits = table.units(text, i, core, font, style);
    const coreWidth = unitsWidth(coreUnits, size);
    if (!(line + coreWidth <= max) && line > 0) {
      emit(text.slice(start, end), unitsWidth(units, size));
      start = i;
      line = 0;
      units = 0;
      gap = 0;
    }
    if (mustSplit(options.keepWords, line, coreWidth, max)) {
      if (end > start) return false;
      start =
        i +
        splitPlain(
          text.slice(i, next),
          style,
          (t, s) => unitsWidth(table.units(t, 0, t.length, font, s), size),
          max,
          emit
        );
      line = unitsWidth(table.units(text, start, next, font, style), size);
      units = table.units(text, start, core, font, style);
    } else {
      units += gap + coreUnits;
      line += coreWidth + hasSpace * space;
    }
    gap = hasSpace * spaceUnits;
    end = core;
    i = next;
  }
  emit(text.slice(start, end), unitsWidth(units, size));
  return true;
}
