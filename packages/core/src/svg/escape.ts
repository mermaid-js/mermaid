/** Escaping and number formatting. */
import { ASCII_MAX, GT, SPACE } from '../parser-kit/char-codes.ts';

// Characters XML 1.0 does not allow (C0 controls except tab/LF/CR, DEL, lone surrogates,
// U+FFFE/U+FFFF), as the body of a character class. In `u` mode a surrogate range only
// matches unpaired halves.
const INVALID_XML = '\\x00-\\x08\\x0b\\x0c\\x0e-\\x1f\\x7f\\ud800-\\udfff\\ufffe\\uffff';

/** Characters that `esc()` drops. A validator must reject them, so what was checked is what is written. */
export const RE_INVALID_XML = new RegExp(`[${INVALID_XML}]`, 'u');
// Pre-tests omit `u` for faster ASCII scanning: valid surrogate pairs fall through to `RE_ESC`
// (which keeps `gu`) and come out unchanged.
const RE_NEEDS_ESC = new RegExp(`[&<>"${INVALID_XML}]`);
const RE_NEEDS_ESC_ATTR = new RegExp(`[&<>"\\t\\n\\r${INVALID_XML}]`);
const RE_ESC = new RegExp(`[&<>"]|[${INVALID_XML}]+`, 'gu');
const RE_ESC_ATTR = new RegExp(`[&<>"\\t\\n\\r]|[${INVALID_XML}]+`, 'gu');
const ESC: Readonly<Record<string, string>> = Object.assign(
  Object.create(null) as Record<string, string>,
  {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    '\t': '&#9;',
    '\n': '&#10;',
    '\r': '&#13;',
  }
);

const ESC_ASCII: string[] = [];

function escapeFast(text: string, re: RegExp): string {
  if (ESC_ASCII.length === 0) {
    ESC_ASCII.length = GT + 1;
    ESC_ASCII.fill('');
    for (const k of Object.keys(ESC)) ESC_ASCII[k.charCodeAt(0)] = ESC[k]!;
  }
  let out = '';
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c > GT && c < ASCII_MAX) continue;
    if (c < SPACE || c >= ASCII_MAX) return text.replace(re, (m) => ESC[m] ?? '');
    const e = ESC_ASCII[c]!;
    if (e !== '') {
      out += text.slice(from, i) + e;
      from = i + 1;
    }
  }
  return out + text.slice(from);
}

/** Escapes text for XML text and double-quoted attribute values, dropping invalid characters. */
export const esc = (text: string): string =>
  RE_NEEDS_ESC.test(text) ? escapeFast(text, RE_ESC) : text;

/**
 * `esc()` for a double-quoted attribute value. Tab, LF and CR are written as character
 * references too, since an XML reader turns them into spaces (attribute-value normalisation).
 */
export const escAttr = (value: string): string =>
  RE_NEEDS_ESC_ATTR.test(value) ? escapeFast(value, RE_ESC_ATTR) : value;

// Small non-negative integers and the two decimals of a coordinate, by hundredths (lazy, DESIGN §14).
const INTS: string[] = [];
const FRACTION: string[] = [];

function fillNum(): void {
  for (let i = 0; i < 1024; i++) {
    INTS.push('' + i);
    if (i < 100) FRACTION.push(i === 0 ? '' : '.' + String(i).padStart(2, '0').replace(/0$/, ''));
  }
}

/** Formats a finite number to at most two decimals, without trailing zeros. */
export function num(value: number): string {
  if (INTS.length === 0) fillNum();
  if ((value | 0) === value) return value >= 0 && value < 1024 ? INTS[value]! : '' + value;
  if (!Number.isFinite(value)) throw new RangeError(`Cannot write the number ${value} into SVG`);
  const n = Math.round(value * 100);
  if (n === 0) return '0';
  const m = n < 0 ? -n : n;
  if (m < 2e9) {
    const q = (m / 100) | 0;
    const s = (q < 1024 ? INTS[q]! : '' + q) + FRACTION[m - q * 100]!;
    return n < 0 ? '-' + s : s;
  }
  return '' + n / 100;
}
