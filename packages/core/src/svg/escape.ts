/** Escaping and number formatting. */
import {
  AMP,
  ASCII_MAX,
  CR,
  DQUOTE,
  GT,
  HIGH_SURROGATE_FIRST,
  HIGH_SURROGATE_LAST,
  LF,
  LOW_SURROGATE_FIRST,
  LOW_SURROGATE_LAST,
  LT,
  REVERSED_BOM,
  SPACE,
  TAB,
} from '../parser-kit/char-codes.ts';

// Characters XML 1.0 does not allow (C0 controls except tab/LF/CR, DEL, lone surrogates,
// U+FFFE/U+FFFF), as the body of a character class. In `u` mode a surrogate range only
// matches unpaired halves.
const INVALID_XML = '\\x00-\\x08\\x0b\\x0c\\x0e-\\x1f\\x7f\\ud800-\\udfff\\ufffe\\uffff';

/** Characters that `esc()` drops. A validator must reject them, so what was checked is what is written. */
export const RE_INVALID_XML = new RegExp(`[${INVALID_XML}]`, 'u');

const ENTITIES: Readonly<Record<number, string>> = {
  [AMP]: '&amp;',
  [LT]: '&lt;',
  [GT]: '&gt;',
  [DQUOTE]: '&quot;',
};

/**
 * Replacement for a code unit outside printable ASCII (`c < 0x20` or `c >= 0x7f`): `undefined`
 * keeps it, `null` keeps a valid surrogate pair (caller skips the low half), and a string
 * replaces it (`''` drops invalid XML 1.0 characters).
 */
function nonPrintable(
  text: string,
  i: number,
  c: number,
  attr: boolean
): string | null | undefined {
  if (c < SPACE) {
    if (c === TAB || c === LF || c === CR) return attr ? `&#${c};` : undefined;
    return '';
  }
  if (c === ASCII_MAX || c >= REVERSED_BOM) return '';
  if (c < HIGH_SURROGATE_FIRST || c > LOW_SURROGATE_LAST) return undefined;
  const lo = c <= HIGH_SURROGATE_LAST ? text.charCodeAt(i + 1) : 0;
  return lo >= LOW_SURROGATE_FIRST && lo <= LOW_SURROGATE_LAST ? null : '';
}

/**
 * Single-pass XML 1.0 escaping for text (`attr: false`) and double-quoted attributes
 * (`attr: true`). Drops invalid XML characters (C0 except tab/LF/CR, DEL, lone surrogates,
 * U+FFFE/U+FFFF), escapes `&<>"`, and in attributes encodes tab/LF/CR as character references.
 */
function escapeXml(text: string, attr: boolean): string {
  let out = '';
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c > GT && c < ASCII_MAX) continue;
    const rep = c >= SPACE && c < ASCII_MAX ? ENTITIES[c] : nonPrintable(text, i, c, attr);
    if (rep === undefined) continue;
    if (rep === null) {
      i++;
      continue;
    }
    out += text.slice(from, i) + rep;
    from = i + 1;
  }
  return from === 0 ? text : out + text.slice(from);
}

/** Escapes text for XML text and double-quoted attribute values, dropping invalid characters. */
export const esc = (text: string): string => escapeXml(text, false);

/**
 * `esc()` for a double-quoted attribute value. Tab, LF and CR are written as character
 * references too, since an XML reader turns them into spaces (attribute-value normalisation).
 */
export const escAttr = (value: string): string => escapeXml(value, true);

import type { PreciseNumber } from './types.ts';

/** Retains fractional geometry where rounding changes the painted result. */
export function preciseNumber(value: number): PreciseNumber {
  if (!Number.isFinite(value)) throw new RangeError(`Cannot write the number ${value} into SVG`);
  return String(value) as PreciseNumber;
}

// The two decimals of a coordinate, by hundredths. Building the string from integers is
// much faster than converting a double.
const FRACTION: string[] = [];
for (let i = 0; i < 100; i++) {
  FRACTION.push(i === 0 ? '' : '.' + String(i).padStart(2, '0').replace(/0$/, ''));
}

/** Formats a finite number to at most two decimals, without trailing zeros. */
export function num(value: number): string {
  if ((value | 0) === value) return String(value);
  if (!Number.isFinite(value)) throw new RangeError(`Cannot write the number ${value} into SVG`);
  const n = Math.round(value * 100);
  if (n === 0) return '0';
  const m = n < 0 ? -n : n;
  if (m < 1e11) {
    const q = Math.floor(m / 100);
    return (n < 0 ? '-' : '') + q + (FRACTION[m - q * 100] as string);
  }
  return String(n / 100);
}
