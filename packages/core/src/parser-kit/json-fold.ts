/**
 * `@mermaid-js/core/parser-kit/json-fold`: path, string and YAML-statement helpers shared by
 * the JSON/YAML diagram lexer and fold-statement rewriters (#1527, #1528). A subpath of its own,
 * not in the parser-kit barrel, so it loads only with callers that import it.
 */
import {
  AT,
  BACKSLASH,
  COLON,
  DASH,
  DOT,
  DQUOTE,
  HASH,
  LBRACE,
  LBRACKET,
  RBRACKET,
  UNDERSCORE,
} from './char-codes.ts';
import { isBlank, isDigit, isLetter } from './word-space.ts';
import { lineEnd, newlineAt, scanWhile } from './scanner.ts';

const DOLLAR = 0x24;

/** A character of a JSON/YAML diagram keyword or name: letters, digits, `-`, `_`. */
export const isJsonWordChar = (c: number): boolean =>
  isLetter(c) || isDigit(c) || c === DASH || c === UNDERSCORE;

/** A character a fold path may hold outside a quoted key: `fruits[2].nutrients`, `$`. */
const isPathChar = (c: number): boolean =>
  isLetter(c) ||
  isDigit(c) ||
  c === UNDERSCORE ||
  c === DOLLAR ||
  c === DOT ||
  c === LBRACKET ||
  c === RBRACKET;

/** The end of the double-quoted string that opens at `i`: after its closing quote, or line end. */
export function quotedStringEnd(src: string, i: number): number {
  const stop = lineEnd(src, i);
  let j = i + 1;
  while (j < stop) {
    const c = src.charCodeAt(j);
    if (c === DQUOTE) return j + 1;
    j += c === BACKSLASH ? 2 : 1;
  }
  return stop;
}

/**
 * Where the path at `i` ends when `@{` follows it right away, the start of a fold (#1527); `-1`
 * when no fold starts at `i`. A quoted key may hold anything but a line break.
 */
export function foldPathEnd(src: string, i: number): number {
  let j = i;
  while (j < src.length) {
    const c = src.charCodeAt(j);
    if (c === DQUOTE) j = quotedStringEnd(src, j);
    else if (isPathChar(c)) j++;
    else break;
  }
  return j > i && src.charCodeAt(j) === AT && src.charCodeAt(j + 1) === LBRACE ? j : -1;
}

/** Whether `word` is a JSON-style statement keyword that may appear before a YAML body. */
const isStatementWord = (word: string): boolean =>
  word === 'direction' || word === 'classDef' || word === 'class' || word === 'style';

/** Whether the remainder after a statement keyword begins an operand (not a YAML key/comment). */
function hasKeywordOperand(src: string, end: number): boolean {
  if (end === src.length || newlineAt(src, end) > 0 || src.startsWith('%%', end)) return true;
  if (!isBlank(src.charCodeAt(end))) return false;
  const ch = src.charCodeAt(scanWhile(src, end, isBlank));
  return ch !== COLON && ch !== HASH;
}

/** Whether `word` ending at `end` starts a JSON-style keyword statement before a YAML body. */
export function isYamlKeywordStatement(src: string, word: string, end: number): boolean {
  return isStatementWord(word) && hasKeywordOperand(src, end);
}
