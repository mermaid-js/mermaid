/** The JSON diagram grammar file, read and built once (dev and CI only). */
import { join } from 'node:path';
import { mapped, sliceMapped } from '@mermaid-js/gen-grammar';
import type { LexToken } from '@mermaid-js/gen-grammar';
import { preprocess } from '@mermaid-js/core/preprocess';
import { loadGrammar, lexGrammar } from '../../grammar-file.ts';
import type { LoadedGrammar, GrammarTokens } from '../../grammar-file.ts';
import { REPO_ROOT } from '../../corpus.ts';

export const JSON_GRAMMAR_PATH = join(REPO_ROOT, 'packages/diagram-json/grammar/json.ebnf');

export function jsonGrammar(): LoadedGrammar {
  return loadGrammar(JSON_GRAMMAR_PATH);
}

/** Lexer tokens the parser skips. */
export const HIDDEN = new Set(['DIRECTIVE', 'COMMENT']);

/**
 * The grammar lexer's tokens for a JSON diagram source. Its input is the text after the front
 * matter, as written (see the header of `grammar/json.ebnf`): nothing is rewritten before it.
 */
export function grammarTokens(source: string): GrammarTokens {
  return lexGrammar(jsonGrammar(), sliceMapped(mapped(source), preprocess(source).bodyStart));
}

/** The tokens the reference parser reads: not hidden. */
export function parserTokens(t: GrammarTokens): LexToken[] {
  return t.tokens.filter((k) => !HIDDEN.has(k.name));
}
