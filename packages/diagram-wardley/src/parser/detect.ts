// cspell:words betax wardleyx
/**
 * Wardley detection (`/^\s*wardley(?:-beta|(?![\w-]))/i`, D946): after the front matter, with
 * directives and `%%` comments removed. Bare `wardley` requires a word/hyphen boundary so
 * `wardleyx` is not detected; `wardley-beta` keeps v12's unguarded prefix match
 * (`wardley-betaA -> B` is valid v12 syntax, and `wardley-betax` is detected and rejected by the
 * parser). The test ignores case and the grammar does not, so `Wardley` and `Wardley-Beta` are
 * rejected by the parser.
 */
import { LOWER_A } from '@mermaid-js/core/parser-kit';
import { diagramStart, preprocess } from '@mermaid-js/core/preprocess';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';

const HEADER_BETA = 'wardley-beta';
const HEADER = 'wardley';
const LOWER_Z = 0x7a;
/** Lower case minus upper case, for ASCII letters. */
const CASE_BIT = 0x20;
const WORD_OR_DASH = /[\w-]/;

function startsWithIgnoringCase(src: string, at: number, word: string): boolean {
  for (let i = 0; i < word.length; i++) {
    const c = src.charCodeAt(at + i);
    const h = word.charCodeAt(i);
    // ASCII letters either case, as `/i` without `u` matches them.
    if (c !== h && !(h >= LOWER_A && h <= LOWER_Z && c === h - CASE_BIT)) return false;
  }
  return true;
}

export function detectWardley(src: string, pre: PreprocessResult = preprocess(src)): boolean {
  const at = diagramStart(src, pre);
  if (startsWithIgnoringCase(src, at, HEADER_BETA)) return true;
  return (
    startsWithIgnoringCase(src, at, HEADER) && !WORD_OR_DASH.test(src.charAt(at + HEADER.length))
  );
}
