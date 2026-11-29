/**
 * Strings and numbers as RFC 8259 defines them (spec #1519). The lexer finds where each ends;
 * these say whether it is valid, and where the first problem is.
 */
import { BACKSLASH, DQUOTE, isHex, SPACE } from '@mermaid-js/core/parser-kit';

/** A problem inside a token: `at` is its offset from the token's start. */
export interface TextProblem {
  readonly at: number;
  /** How many characters it covers. */
  readonly length: number;
  readonly message: string;
}

/** The character each one-letter escape stands for. */
const ESCAPES: Readonly<Record<string, string>> = {
  '"': '"',
  '\\': '\\',
  '/': '/',
  b: '\b',
  f: '\f',
  n: '\n',
  r: '\r',
  t: '\t',
};

const UNCLOSED = 'this string has no closing `"`';
const CONTROL =
  'a string cannot hold a tab or another control character as written; write it as an escape such as `\\t` or `\\u0009`';
const BAD_ESCAPE =
  'unknown escape; a `\\` is followed by one of `"`, `\\`, `/`, `b`, `f`, `n`, `r`, `t` or `u` and four hex digits';

/** The end of the four hex digits of a `\u` escape that starts at `at`, or -1. */
function unicodeEnd(image: string, at: number): number {
  for (let k = at + 2; k < at + 6; k++) if (!isHex(image.charCodeAt(k))) return -1;
  return at + 6;
}

/**
 * The text of the string token `image` (quotes included), escapes decoded, or the first
 * problem in it.
 */
export function readString(image: string): string | TextProblem {
  const last = image.length - 1;
  let out = '';
  let from = 1;
  let j = 1;
  while (j < image.length) {
    const c = image.charCodeAt(j);
    if (c === DQUOTE && j === last) return out + image.slice(from, j);
    if (c < SPACE) return { at: j, length: 1, message: CONTROL };
    if (c !== BACKSLASH) {
      j++;
      continue;
    }
    const letter = image[j + 1] ?? '';
    const end = letter === 'u' ? unicodeEnd(image, j) : j + 2;
    const char =
      letter === 'u' && end > 0
        ? String.fromCharCode(parseInt(image.slice(j + 2, end), 16))
        : ESCAPES[letter];
    if (char === undefined)
      return { at: j, length: Math.min(2, image.length - j), message: BAD_ESCAPE };
    out += image.slice(from, j) + char;
    from = j = end;
  }
  return { at: 0, length: 1, message: UNCLOSED };
}

/** A number of RFC 8259: no leading zeros, digits on both sides of a point, no `+` in front. */
const NUMBER = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$/;

const BAD_NUMBER =
  'this is not a JSON number; write it as `12`, `-0.5` or `1e3`, with no leading zero and digits on both sides of the point';

/** The first problem of the number token `image`, if it has one. */
export function numberProblem(image: string): TextProblem | undefined {
  return NUMBER.test(image) ? undefined : { at: 0, length: image.length, message: BAD_NUMBER };
}
