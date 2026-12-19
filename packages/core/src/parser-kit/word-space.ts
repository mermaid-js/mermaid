/**
 * The shared predicates preprocessing needs before a diagram is loaded. Keeping them separate
 * lets the lexer tables, including the Unicode letter ranges, load with the parsers (R-PERF-8).
 */

/** Whitespace as regex `\s` sees it. */
export function isSpace(c: number): boolean {
  if (c < 128) return c === 32 || (c >= 9 && c <= 13);
  return (
    c === 0xa0 ||
    c === 0x1680 ||
    (c >= 0x2000 && c <= 0x200a) ||
    c === 0x2028 ||
    c === 0x2029 ||
    c === 0x202f ||
    c === 0x205f ||
    c === 0x3000 ||
    c === 0xfeff
  );
}

export function isDigit(c: number): boolean {
  return c >= 48 && c <= 57;
}

/** ASCII letter. */
export function isLetter(c: number): boolean {
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
}

/** A character of regex `\w`. */
export function isWord(c: number): boolean {
  return isLetter(c) || isDigit(c) || c === 95;
}

/** Space or tab. */
export function isBlank(c: number): boolean {
  return c === 32 || c === 9;
}
