// cspell:words betax ilroad railroadx
/**
 * Railroad detection (`/^\s*railroad(?:-beta|(?![\w-]|%%\{))/i`,
 * `/^\s*railroad-ebnf(?:-beta|(?![\w-]))/i`, `/^\s*railroad-abnf(?:-beta|(?![\w-]))/i`,
 * `/^\s*railroad-peg(?:-beta|(?![\w-]))/i`, D946): after the front matter, with directives and
 * `%%` comments removed, as core's registry tests a first-party row (`firstPartyDetects`).
 * Word/hyphen boundaries keep bare `railroad` from shadowing `railroad-ebnf`/`-abnf`/`-peg` or
 * unrelated prefixes like `railroadx`, and excluding `%%{` lets inline directives inside a
 * notation header (`railroad%%{init:{}}%%-ebnf-beta`) fall through to directive-stripped matching.
 * The tests ignore case and the grammars do not, so `RAILROAD-EBNF` / `RAILROAD-EBNF-BETA` are
 * detected and then rejected by the notation's parser (D513).
 */
import { LOWER_A } from '@mermaid-js/core/parser-kit';
import { diagramStart, firstPartyDetects, preprocess } from '@mermaid-js/core/preprocess';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';
import type { RailroadNotation } from './tokens.ts';

/** Each notation's canonical header keyword, in v12's detector order (D511, D946). */
export const RAILROAD_HEADERS: readonly (readonly [RailroadNotation, string])[] = [
  ['railroad', 'railroad'],
  ['railroadEbnf', 'railroad-ebnf'],
  ['railroadAbnf', 'railroad-abnf'],
  ['railroadPeg', 'railroad-peg'],
];

const LOWER_Z = 0x7a;
/** Lower case minus upper case, for ASCII letters. */
const CASE_BIT = 0x20;
const WORD_OR_DASH = /[\w-]/;

/** Whether `text` starts with `word`, ASCII letters in either case (`/i` without `u`). */
function startsWithIgnoringCase(text: string, word: string): boolean {
  for (let i = 0; i < word.length; i++) {
    const c = text.charCodeAt(i);
    const h = word.charCodeAt(i);
    if (c !== h && !(h >= LOWER_A && h <= LOWER_Z && c === h - CASE_BIT)) return false;
  }
  return true;
}

/** Whether `text` starts with `bare-beta` (as in v12) or `bare` followed by a non-`[\w-]` boundary (and not `%%{` for `railroad`). */
function matchesHeader(text: string, bare: string): boolean {
  if (startsWithIgnoringCase(text, `${bare}-beta`)) return true;
  return (
    startsWithIgnoringCase(text, bare) &&
    !WORD_OR_DASH.test(text.charAt(bare.length)) &&
    !(bare === 'railroad' && text.startsWith('%%{', bare.length))
  );
}

/** The notation `src` starts with, or undefined when it is not a railroad diagram. */
export function detectRailroad(
  src: string,
  pre: PreprocessResult = preprocess(src)
): RailroadNotation | undefined {
  const detects = firstPartyDetects(src, diagramStart(src, pre), pre);
  for (const [notation, header] of RAILROAD_HEADERS) {
    if (detects((t) => matchesHeader(t, header))) return notation;
  }
  return undefined;
}
