// cspell:ignore titlex
/**
 * The hand-written cases of `language-hints.spec.ts` (D513, #616), here so the capture command
 * captures v12's verdict and model of each (`model-capture.ts`, #1611).
 */
import { listedSource } from '../capture/reader.ts';
import type { CorpusItem } from '../types.ts';

/** `[header, body, the hints v13 gives, whether v12 accepts]`; the source is `header⏎body⏎`. */
export const HINT_CASES: readonly (readonly [
  header: string,
  body: string,
  hints: string[],
  v12: boolean,
])[] = [
  ['railroad-beta', 'titleCase = terminal("x") ;', ['RAILROAD_TITLE_PREFIX'], true],
  ['railroad-beta', 'title_x = terminal("x") ;', ['RAILROAD_TITLE_PREFIX'], true],
  ['railroad-beta', 'title-x = terminal("x") ;', [], false],
  ['railroad-beta', 'title=terminal("x") ;', ['RAILROAD_TITLE_RULE'], false],
  ['railroad-beta', 'title = terminal("x") ;', ['RAILROAD_TITLE_RULE'], true],
  // EBNF reads `title`-prefixed names as names (#9324): no hint, where v12 split them.
  ['railroad-ebnf-beta', 'title_x = "x" ;', [], true],
  ['railroad-ebnf-beta', 'title::="x" ;', [], false],
  ['railroad-abnf-beta', 'titlex = "x" ;', ['RAILROAD_TITLE_PREFIX'], true],
  ['railroad-abnf-beta', 'title_x = "x" ;', [], false],
  ['railroad-abnf-beta', 'title-x = "x" ;', [], false],
  ['railroad-abnf-beta', 'title="x" ;', ['RAILROAD_TITLE_RULE'], false],
  ['railroad-peg-beta', 'titleX <- "x" ;', ['RAILROAD_TITLE_PREFIX'], true],
  ['railroad-peg-beta', 'title-x <- "x" ;', [], false],
  ['railroad-peg-beta', 'title<-"x" ;', ['RAILROAD_TITLE_RULE'], false],
  ['railroad-abnf-beta', 'a = "x" ; b = "y" ;\nc = "z" ;', ['RAILROAD_SEMI_COMMENT'], false],
  ['railroad-abnf-beta', 'a = "x" ;  \nb = "y" ;', ['RAILROAD_SEMI_COMMENT'], false],
  ['railroad-abnf-beta', 'a = "x" ; last', ['RAILROAD_SEMI_COMMENT'], false],
  ['railroad-abnf-beta', 'a = "x"   ; first\n  / "y" ;', [], true],
  ['railroad-abnf-beta', '; a comment\na = "x" ;', [], true],
];

/** A case's capture item. */
export const hintItem = (header: string, body: string): CorpusItem =>
  listedSource('railroad-hints', `${header}\n${body}\n`);
