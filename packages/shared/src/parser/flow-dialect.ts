/**
 * What a flow-family dialect's lexer is made of besides its rules: the start conditions, the
 * character classes, the keyword table and the options a diagram hands the family's lexer
 * (`flow-lexer.ts`).
 */
import { ASCII_MAX, charTable, CR, isBlank, isSpace, LF, SEMI } from '@mermaid-js/core/parser-kit';
import type { FlowKinds } from './flow-kinds.ts';

/** Start conditions of flow.jison (the ones the lexer needs). */
export const FLOW_STATE = {
  INITIAL: 0,
  string: 1,
  md_string: 2,
  acc_title: 3,
  acc_descr: 4,
  acc_descr_multiline: 5,
  dir: 6,
  text: 7,
  ellipseText: 8,
  trapText: 9,
  edgeText: 10,
  thickEdgeText: 11,
  dottedEdgeText: 12,
  click: 13,
  callbackname: 14,
  callbackargs: 15,
  shapeData: 16,
  shapeDataStr: 17,
} as const;
/** Start condition names by number, for the probe's lexer mode. */
export const FLOW_STATE_NAMES: readonly string[] = /* @__PURE__ */ Object.keys(FLOW_STATE);

// Character classes of flow.jison's lexer rules.
/** jison's NODE_STRING (`-` and `=` are handled separately). */
export const NODE = 1;
/** Ends a run of `<text>`. */
export const TEXT_STOP = 2;
/** Ends a run of `<ellipseText>`. */
export const ELLIPSE_STOP = 4;
/** Ends a run of `<trapText>`. */
export const TRAP_STOP = 8;
/** Ends a run of `<shapeData>`. */
export const SHAPE_DATA_STOP = 16;
/** Also ends a link id's run (only in a dialect built with `bracketsEndLinkId`). */
export const LINK_ID_STOP = 32;
// Which INITIAL rules a character can start (the lexer skips the others). A blank, which may
// also be a character outside ASCII, is told by `isSpace`: the table has no bit left for it.
/** The keyword rules: the family's and the dialect's. */
export const KEYWORD_START = 64;
/** Numbers, punctuation and the links and shapes they open. */
export const PUNCTUATION_START = 128;

/**
 * The character classes of a dialect's rules, with `keywords` its own. With `labelComments`
 * (v12 left the comments in the text it lexed), `%` is one of the characters a `<text>` or
 * `<trapText>` run stops at: it ends the run when another `%` follows.
 *
 * With `bracketsEndLinkId`, the LINK_ID rule is v12 12.3.0's flow.jison
 * `[^\s\"\[\]\(\)\{\}\|]+\@(?=[^\{\"])`: a link id's run also ends at `[ ] ( ) { } |`, so
 * `A[bla]e1@` is a node, its shape and the id `e1@` (D621). Without it, the run ends only at a
 * blank or a quote, as in 12.2.0's `[^\s\"]+\@(?=[^\{\"])`.
 */
export function flowChars(
  labelComments: boolean,
  bracketsEndLinkId: boolean,
  keywords: FlowKeywords
): Uint8Array {
  const percent = labelComments ? '%' : '';
  let starts = 'a@c"h_';
  keywords.forEach((words, c) => {
    if (words) starts += String.fromCharCode(c);
  });
  return charTable(
    [NODE, 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!"#$%&\'*+.`?\\_/'],
    [TEXT_STOP, '[](){}|' + percent],
    [ELLIPSE_STOP, '()[]{}'],
    [TRAP_STOP, '\\[](){}/' + percent],
    [SHAPE_DATA_STOP, '}^'],
    [LINK_ID_STOP, bracketsEndLinkId ? '[](){}|' : ''],
    [KEYWORD_START, starts],
    [PUNCTUATION_START, '0123456789#:&;,*^xo.<-=~[(|{>\\v']
  );
}

/**
 * A keyword that is one token of its own (jison adds `\b`): its text, its kind, and what it
 * takes besides: `graph` for a header keyword (the first one opens the direction state),
 * `blanks` for the `[ \t]*` after it, `spaces` for the `\s*` after it. `header` is a header
 * keyword that counts as one only when a blank, a `;` or the end of the text follows it, and
 * only the first opens the direction state; a later one is no keyword and reads as node text.
 */
export type FlowKeyword = readonly [
  word: string,
  kind: number,
  tail?: 'graph' | 'header' | 'blanks' | 'spaces',
];

/** A dialect's keywords by first character code, each list in jison's rule order. */
export type FlowKeywords = readonly (readonly FlowKeyword[] | undefined)[];

/** The table of a dialect's own keywords. `words` are in jison's rule order. */
export function flowKeywords(words: readonly FlowKeyword[]): FlowKeywords {
  // One entry a character code, none a hole: the lexer reads it at every token start.
  const table = new Array<FlowKeyword[] | undefined>(ASCII_MAX + 1).fill(undefined);
  for (const word of words) (table[word[0].charCodeAt(0)] ??= []).push(word);
  return table;
}

/** How one dialect's jison lexer read its text. Built once a diagram, at module scope. */
export interface FlowLexerDialect {
  /** The diagram's token kinds. */
  readonly kinds: FlowKinds;
  /** Its character classes ({@link flowChars}), which also say where a link id ends. */
  readonly chars: Uint8Array;
  /**
   * The keywords besides the ones every dialect has (`accTitle`, `accDescr`, `call`, `class`,
   * `classDef`, `click`, `href` and the link targets), which are tried first.
   */
  readonly keywords: FlowKeywords;
  /** About how many characters of text one token takes (sizes the token arrays). */
  readonly charsPerToken: number;
  /** v12 trimmed the text before lexing it: leading blanks are no tokens. */
  readonly trim: boolean;
}

/** A line break character (v12 turned a lone CR into LF). */
export const isNl = (c: number): boolean => c === LF || c === CR;

/**
 * Whether a keyword of tail `tail` ending at `at` can be taken: a `header` keyword only when it
 * is the first header and a blank, a `;` or the end of the text follows it.
 */
export function opensHeader(
  tail: string | undefined,
  first: boolean,
  text: string,
  at: number
): boolean {
  if (tail !== 'header') return true;
  const c = text.charCodeAt(at);
  return first && (at >= text.length || isSpace(c) || c === SEMI);
}

/** Where a keyword with tail `tail` ends: `blanks` take the `[ \t]*`, `spaces` the `\s*` after it. */
export function tailEnd(text: string, tail: string | undefined, at: number): number {
  let e = at;
  if (tail === 'blanks') while (isBlank(text.charCodeAt(e))) e++;
  else if (tail === 'spaces') while (isSpace(text.charCodeAt(e))) e++;
  return e;
}
