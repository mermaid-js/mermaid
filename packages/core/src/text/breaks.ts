// cspell:words kinsoku
// Line-break opportunities inside a non-CJK word (UAX #14 subset matching Chromium/Blink,
// #394, #1452). Shared by `wrap` and `wrapPlain` in `label.ts`.
import { SPACE } from '../parser-kit/char-codes.ts';
import { isWord } from '../parser-kit/chars.ts';

// Kinsoku punctuation: `CLOSE` sticks to what precedes it and never starts a line after a
// punctuation break; `OPEN` sticks to what follows it and never precedes a dash break.
export const CLOSE =
  '、。，．：；！？）］｝」』】〕〉》〙〗ー…‥・ゝゞぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ,.:;!?)\\]}';
export const OPEN = '（［｛「『【〔〈《〘〖([{';

const RE_NO_START = new RegExp(`[\\s\\u00ad\\u200b"'/‐‒–‑»”’›${CLOSE}]`);
const RE_OPEN_OR_SPACE = new RegExp(`[\\s<«“‘‹${OPEN}]`);
const RE_DIGIT = /\p{N}/u;

// Blink ASCII/UAX #14 break sets: punctuation before opening brackets, currency/numeric PR/PO
// symbols (`€£`, `100%€50`), and Unicode dashes (`‐`, `‒`, `–`, `—`).
const BEFORE_OPEN = '!"#%&)*+,.:;=>\\]|}~';
const OPEN_BRACKET = '([{<';
const CURRENCY = '€£¥¢°±‰';
const PR_PO = `$%${CURRENCY}`;
const BEFORE_CURRENCY = '!.,:;)]}/';
const CURRENCY_OR_INV = `${CURRENCY}¡¿`;
const DASH_AFTER = '‐‒–';
const EM_DASH = '\u2014';
const EM_DASH_CODE = 0x2014;

/** Whether `-` at `at` inside `s[from, …)` is a break opportunity (#394, #1452). */
function canBreakHyphen(s: string, at: number, from: number, next: string): boolean {
  if (at <= from || next === '-' || next === '$') return false;
  if (RE_DIGIT.test(next) || RE_NO_START.test(next)) return false;
  const prev = s[at - 1] as string;
  return prev !== '-' && !RE_OPEN_OR_SPACE.test(prev);
}

/** Whether a non-hyphen Unicode dash (`‐`, `‒`, `–`, `—`) breaks at `at`. */
function canBreakDash(s: string, at: number, from: number, c: string, next: string): boolean {
  if (next === EM_DASH) return c !== EM_DASH && !RE_OPEN_OR_SPACE.test(c);
  if (c === EM_DASH) return next !== '-' && !RE_NO_START.test(next);
  if (!DASH_AFTER.includes(c) || at <= from || next === '-') return false;
  return !RE_NO_START.test(next) && !RE_OPEN_OR_SPACE.test(s[at - 1] as string);
}

/** Whether currency or numeric prefix/postfix symbols break between `c` and `next`. */
function canBreakCurrency(c: string, next: string): boolean {
  if (PR_PO.includes(c) && PR_PO.includes(next)) return c !== '$' || next !== '$';
  return BEFORE_CURRENCY.includes(c) && CURRENCY_OR_INV.includes(next);
}

/** Whether punctuation or currency symbols break between `c` and `next` (Blink UAX #14 subset). */
function canBreakSymbol(c: string, next: string): boolean {
  if (c === '?') return !RE_NO_START.test(next);
  if (c === '\u2026') return next !== '-' && !RE_NO_START.test(next);
  if (OPEN_BRACKET.includes(next) && BEFORE_OPEN.includes(c)) return true;
  return canBreakCurrency(c, next);
}

/** Whether a line may break between `s[at]` and `s[at + 1]` inside `s[from, to)`. */
function canBreakAfter(s: string, at: number, from: number): boolean {
  const c = s[at] as string;
  const next = s[at + 1] as string;
  const code = c.charCodeAt(0);
  const nextCode = next.charCodeAt(0);
  // Fast path: ASCII letters, digits and `_` only break before an em-dash.
  if (isWord(code)) return nextCode === EM_DASH_CODE;
  if (code <= SPACE || nextCode <= SPACE) return false;
  if (c === '-') return canBreakHyphen(s, at, from, next);
  return canBreakDash(s, at, from, c, next) || canBreakSymbol(c, next);
}

/**
 * The end of the first piece of `s[from, to)`, a part of `RE_PIECE`: after its first UAX #14
 * break opportunity, or `to`.
 */
export function breakEnd(s: string, from: number, to: number): number {
  for (let at = from; at + 1 < to; at++) {
    if (canBreakAfter(s, at, from)) return at + 1;
  }
  return to;
}

/** Splits `RE_PIECE` parts at each UAX #14 break opportunity, in one scan of the text. */
export function lineBreaks(parts: string[]): string[] {
  const out: string[] = [];
  for (const part of parts) {
    for (let from = 0, to = 0; from < part.length; from = to) {
      out.push(part.slice(from, (to = breakEnd(part, from, part.length))));
    }
  }
  return out;
}
