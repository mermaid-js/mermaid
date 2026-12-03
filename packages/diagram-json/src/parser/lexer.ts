/**
 * JSON diagram lexer (spec #1519, D793): the token rules of `grammar/json.ebnf`, in its two
 * modes. Outside the JSON value (`INITIAL`) a line break is a token, blanks are skipped, and a
 * `%%` comment or a `%%{…}%%` directive is trivia. Inside `{…}` or `[…]` (`body`) all white
 * space is skipped, as RFC 8259 reads it, and a `%%` is no token: JSON has no comments.
 *
 * It lexes the source as written. Nothing is rewritten before it, so a `%%` or a `#` inside a
 * string stays the string's text. The lexer is loose where the parser is exact: a string runs
 * to its closing quote or the end of its line, a number is a run of number characters and a
 * name a run of letters. The parser checks each against RFC 8259 and reports the first
 * problem at its line and column.
 */
import {
  BACKSLASH,
  COLON,
  codePointEnd,
  CR,
  DASH,
  DOT,
  DQUOTE,
  HASH,
  isBlank,
  isDigit,
  isLetter,
  Kind,
  LBRACE,
  LF,
  lineEnd,
  LOWER_E,
  newlineAt,
  PERCENT,
  PLUS,
  scanWhile,
  SPACE,
  TAB,
  TokenWriter,
  UNDERSCORE,
} from '@mermaid-js/core/parser-kit';
import type { Probe, Range, TokenStream } from '@mermaid-js/core/parser-kit';
import { T } from './tokens.ts';

const UPPER_E = 0x45;

/** The names a word can be, by its text. */
const WORDS: Readonly<Record<string, number>> = {
  json: T.Header,
  'json-beta': T.Header,
  true: T.True,
  false: T.False,
  null: T.Null,
  direction: T.Direction,
  TB: T.DirectionValue,
  TD: T.DirectionValue,
  BT: T.DirectionValue,
  LR: T.DirectionValue,
  RL: T.DirectionValue,
  classDef: T.ClassDef,
  class: T.Class,
  style: T.Style,
  accTitle: T.AccTitle,
  accDescr: T.AccDescr,
};

/**
 * The rest of a `classDef`, `class` or `style` line, one mode per thing still to read (#1525),
 * as the grammar file names them: the class names, the paths, the path, the styles, the class;
 * and of a fold (#1527): its `@{ … }`, then nothing but a comment.
 */
type StatementMode =
  | 'direction'
  | 'classDef'
  | 'class'
  | 'style'
  | 'styles'
  | 'className'
  | 'fold'
  | 'foldEnd';

/** The mode each statement keyword starts. */
const STATEMENT_MODE: Readonly<Record<number, StatementMode>> = {
  [T.ClassDef]: 'classDef',
  [T.Class]: 'class',
  [T.Style]: 'style',
};

const AT = 0x40;
const RBRACE = 0x7d;
const DOLLAR = 0x24;
const LBRACKET = 0x5b;
const RBRACKET = 0x5d;

/** A character a path may hold outside a quoted key: `fruits[2].nutrients`, `$`. */
const isPathChar = (c: number): boolean =>
  isLetter(c) ||
  isDigit(c) ||
  c === UNDERSCORE ||
  c === DOLLAR ||
  c === DOT ||
  c === LBRACKET ||
  c === RBRACKET;

/**
 * Where the path at `i` ends when `@{` follows it right away, the start of a fold (#1527); -1
 * when no fold starts at `i`. A quoted key may hold anything but a line break. The parser reads
 * the path again (`readPath`) and reports a bad one. Only outside the JSON value, so a `[` that
 * starts no fold opens the value.
 */
function foldPathEnd(src: string, i: number): number {
  let j = i;
  while (j < src.length) {
    const c = src.charCodeAt(j);
    if (c === DQUOTE) j = stringEnd(src, j);
    else if (isPathChar(c)) j++;
    else break;
  }
  return j > i && src.charCodeAt(j) === AT && src.charCodeAt(j + 1) === LBRACE ? j : -1;
}

/** The first `c` in `src[i…stop)`, or `stop`. */
function indexBefore(src: string, c: number, i: number, stop: number): number {
  let j = i;
  while (j < stop && src.charCodeAt(j) !== c) j++;
  return j;
}

/** Where a `%%` comment starts on the line of `i`, from `i`; or the end of the line. */
function commentOrLineEnd(src: string, i: number): number {
  const stop = lineEnd(src, i);
  let j = indexBefore(src, PERCENT, i, stop);
  while (j < stop && src.charCodeAt(j + 1) !== PERCENT) j = indexBefore(src, PERCENT, j + 1, stop);
  return j;
}

/**
 * Where the `accTitle` or `accDescr` statement whose keyword ends at `i` ends: `: …` runs to a
 * `%%` comment or the end of the line, `accDescr { … }` to its `}` (over line breaks), or the
 * end of the text when it is not closed. -1 when neither form follows the keyword.
 */
function accessibilityEnd(src: string, i: number, kind: number): number {
  const j = scanWhile(src, i, isBlank);
  const c = src.charCodeAt(j);
  if (c === COLON) return commentOrLineEnd(src, j + 1);
  if (c !== LBRACE || kind !== T.AccDescr) return -1;
  const close = indexBefore(src, RBRACE, j, src.length);
  return close < src.length ? close + 1 : close;
}

/** The kinds a word may be inside the JSON value: the rest are statement words, outside it. */
const VALUE_WORDS: ReadonlySet<number> = new Set([T.True, T.False, T.Null]);

const PUNCTUATION: Readonly<Record<string, number>> = {
  '{': T.LBrace,
  '}': T.RBrace,
  '[': T.LBracket,
  ']': T.RBracket,
  ':': T.Colon,
  ',': T.Comma,
};

/** White space as RFC 8259 defines it: nothing else separates the tokens of a JSON value. */
const isJsonSpace = (c: number): boolean => c === SPACE || c === TAB || c === LF || c === CR;
/** A character of a number, valid or not: digits, a sign, the point and the exponent mark. */
const isNumberChar = (c: number): boolean =>
  isDigit(c) || c === DASH || c === PLUS || c === DOT || c === UPPER_E || c === LOWER_E;
/** A character of a name: `true`, `false`, `null` and the header are runs of these. */
const isWordChar = (c: number): boolean =>
  isLetter(c) || isDigit(c) || c === DASH || c === UNDERSCORE;

/** The end of the string that opens at `i`: after its closing quote, or the end of its line. */
function stringEnd(src: string, i: number): number {
  const stop = lineEnd(src, i);
  let j = i + 1;
  while (j < stop) {
    const c = src.charCodeAt(j);
    if (c === DQUOTE) return j + 1;
    j += c === BACKSLASH ? 2 : 1;
  }
  return stop;
}

/** Whether `c` ends a name or a path: a blank or a line break. */
const isGap = (c: number): boolean => isBlank(c) || c === LF || c === CR;

/** The end of the name at `i`: the next blank or line break. */
const wordEnd = (src: string, i: number): number => scanWhile(src, i, (c) => !isGap(c));

/** The end of the path at `i`: the next blank or line break outside a quoted key. */
function pathEnd(src: string, i: number): number {
  let j = i;
  while (j < src.length) {
    const c = src.charCodeAt(j);
    if (isGap(c)) break;
    j = c === DQUOTE ? stringEnd(src, j) : j + 1;
  }
  return j;
}

/** One lex. `kind` and `end` hold the token the last {@link JsonLexer.scan} read. */
export class JsonLexer {
  /** The kind of the token read; undefined for skipped white space. */
  kind: number | undefined;
  end = 0;
  /** How many `{` and `[` are open: the mode is `body` while any is. */
  depth = 0;
  /** Inside a `classDef`, `class` or `style` line: what comes next. Ends at the line break. */
  statement: StatementMode | undefined;
  private readonly directiveEnd: ReadonlyMap<number, number>;

  constructor(
    private readonly src: string,
    directives: readonly Range[],
    private readonly statementOnly = false
  ) {
    this.directiveEnd = new Map(directives.map((d) => [d.start, d.end]));
  }

  directiveAt(i: number): number | undefined {
    return this.directiveEnd.get(i);
  }

  private take(kind: number | undefined, end: number): void {
    this.kind = kind;
    this.end = end;
  }

  /** Read the token at `i`. */
  scan(i: number): void {
    const { src } = this;
    const c = src.charCodeAt(i);
    if (this.statement) return this.statementToken(i, c);
    const inside = this.depth > 0;
    const space = inside ? isJsonSpace : isBlank;
    if (space(c)) this.take(undefined, scanWhile(src, i, space));
    else if (inside || !(this.outside(i, c) || this.foldPath(i))) this.value(i, c);
  }

  /** A path before `@{` (#1527): the fold's data comes next. */
  private foldPath(i: number): boolean {
    const end = foldPathEnd(this.src, i);
    if (end < 0) return false;
    this.statement = 'fold';
    this.take(T.FoldPath, end);
    return true;
  }

  /**
   * A token of a `classDef`, `class` or `style` line. Names and paths run to the next blank (a
   * blank inside a quoted key is the key's), the styles to the end of the line or a `%%`, which
   * starts a comment as after `direction`; the parser checks each.
   */
  private statementToken(i: number, c: number): void {
    const { src } = this;
    const nl = newlineAt(src, i);
    if (nl > 0) {
      this.statement = undefined;
      return this.take(Kind.Newline, i + nl);
    }
    if (isBlank(c)) return this.take(undefined, scanWhile(src, i, isBlank));
    // A `%%` after a blank ends the statement: the rest of the line is a comment.
    if (c === PERCENT && src.charCodeAt(i + 1) === PERCENT) {
      return this.take(Kind.Comment, lineEnd(src, i));
    }
    if (this.statement === 'direction') return this.directionToken(i);
    if (this.statement === 'fold' || this.statement === 'foldEnd') return this.foldToken(i);
    switch (this.statement) {
      case 'classDef':
        this.statement = 'styles';
        return this.take(T.ClassNames, wordEnd(src, i));
      case 'class':
        this.statement = 'className';
        return this.take(T.Paths, pathEnd(src, i));
      case 'style':
        this.statement = 'styles';
        return this.take(T.Path, pathEnd(src, i));
      case 'styles': {
        let end = commentOrLineEnd(src, i);
        while (end > i && isBlank(src.charCodeAt(end - 1))) end--;
        return this.take(T.Styles, end);
      }
      case 'className':
      case undefined:
        return this.take(T.ClassName, wordEnd(src, i));
    }
  }

  /** The value token of a `direction` statement (`TB`, `TD`, `BT`, `LR` or `RL`). */
  private directionToken(i: number): void {
    const end = wordEnd(this.src, i);
    const kind = WORDS[this.src.slice(i, end)];
    this.take(kind === T.DirectionValue ? T.DirectionValue : Kind.Error, end);
  }

  /**
   * A fold's `@{ … }` (#1527), to its `}` or, when it is not closed there, the end of the line;
   * after it nothing but a comment or the line break, so anything else is an `Error` token.
   */
  private foldToken(i: number): void {
    const { src } = this;
    if (this.statement === 'foldEnd') return this.take(Kind.Error, wordEnd(src, i));
    this.statement = 'foldEnd';
    const stop = lineEnd(src, i);
    const close = indexBefore(src, RBRACE, i, stop);
    this.take(T.FoldData, close < stop ? close + 1 : stop);
  }

  /** A token only the text outside the JSON value has: a line break, a comment, a directive. */
  private outside(i: number, c: number): boolean {
    const { src } = this;
    const nl = newlineAt(src, i);
    if (nl > 0) {
      this.take(Kind.Newline, i + nl);
      return true;
    }
    if (c !== PERCENT || src.charCodeAt(i + 1) !== PERCENT) return false;
    const directive = this.directiveEnd.get(i);
    if (directive === undefined) this.take(Kind.Comment, lineEnd(src, i));
    else this.take(Kind.Directive, directive);
    return true;
  }

  /** A token of the JSON value, or of the header; one unknown character is an `Error` token. */
  private value(i: number, c: number): void {
    const { src } = this;
    const punctuation = PUNCTUATION[src.charAt(i)];
    if (c === DQUOTE) this.take(T.String, stringEnd(src, i));
    else if (punctuation !== undefined) this.punctuation(punctuation, i);
    else if (isDigit(c) || c === DASH) this.take(T.Number, scanWhile(src, i, isNumberChar));
    else if (isLetter(c)) this.word(i);
    else this.take(Kind.Error, codePointEnd(src, i));
  }

  private punctuation(kind: number, i: number): void {
    if (!this.statementOnly) {
      if (kind === T.LBrace || kind === T.LBracket) this.depth++;
      else if ((kind === T.RBrace || kind === T.RBracket) && this.depth > 0) this.depth--;
    }
    this.take(kind, i + 1);
  }

  private word(i: number): void {
    const end = scanWhile(this.src, i, isWordChar);
    const kind = WORDS[this.src.slice(i, end)];
    // The header and the statement words are words only outside the JSON value.
    const fits =
      kind !== undefined &&
      (this.depth === 0 || VALUE_WORDS.has(kind)) &&
      (!this.statementOnly || kind !== T.Header);
    if (fits && (kind === T.AccTitle || kind === T.AccDescr)) return this.accessibility(kind, end);
    this.take(fits ? kind : Kind.Error, end);
    if (fits) {
      this.statement =
        this.statementOnly && kind === T.Direction ? 'direction' : STATEMENT_MODE[kind];
    }
  }

  /**
   * `accTitle: …`, `accDescr: …` or `accDescr { … }`, one token; the keyword alone, with
   * neither form after it, is an `Error` token.
   */
  private accessibility(kind: number, end: number): void {
    const stop = accessibilityEnd(this.src, end, kind);
    this.take(stop < 0 ? Kind.Error : kind, stop < 0 ? end : stop);
  }
}

/** The mode a probe reports inside a token that is text: no keyword is offered there. */
export const TEXT_MODES: Readonly<Record<number, string>> = {
  [T.String]: 'string',
  [T.AccTitle]: 'accessibility',
  [T.AccDescr]: 'accessibility',
};

/**
 * Lex `src[from…]`. `directives` are the preprocess layer's directive ranges: one that starts
 * outside the JSON value is one trivia token. With a probe, the lexer reports its mode for each
 * step: `INITIAL`, `body`, `string` inside a string, or `accessibility` inside an `accTitle`
 * or `accDescr` statement.
 */
export function lex(
  src: string,
  from: number,
  directives: readonly Range[],
  probe?: Probe
): TokenStream {
  const w = new TokenWriter();
  const lexer = new JsonLexer(src, directives);
  const mode = (): string => lexer.statement ?? (lexer.depth > 0 ? 'body' : 'INITIAL');
  let i = from;
  while (i < src.length) {
    const outer = mode();
    lexer.scan(i);
    const { kind, end } = lexer;
    if (kind !== undefined) w.push(kind, i, end);
    probe?.lexed(i, end, TEXT_MODES[kind ?? -1] ?? outer);
    i = end;
  }
  probe?.lexed(i, i, mode());
  return w.finish(src);
}

const STATEMENT_WORDS: ReadonlySet<string> = new Set(['direction', 'classDef', 'class', 'style']);

/** Whether the remainder after a statement keyword begins an operand (not a YAML key/comment). */
function hasKeywordOperand(src: string, end: number): boolean {
  if (end === src.length || newlineAt(src, end) > 0 || src.startsWith('%%', end)) return true;
  if (!isBlank(src.charCodeAt(end))) return false;
  const ch = src.charCodeAt(scanWhile(src, end, isBlank));
  return ch !== COLON && ch !== HASH;
}

/** Whether the non-blank text at `i` begins a JSON-style statement line before a YAML body. */
function isYamlStatementStart(src: string, i: number): boolean {
  if (foldPathEnd(src, i) >= 0) return true;
  const end = scanWhile(src, i, isWordChar);
  const word = src.slice(i, end);
  if (word === 'accTitle' || word === 'accDescr') {
    const ch = src.charCodeAt(scanWhile(src, end, isBlank));
    return ch === COLON || (word === 'accDescr' && ch === LBRACE);
  }
  return STATEMENT_WORDS.has(word) && hasKeywordOperand(src, end);
}

function skipLinePrefix(
  src: string,
  from: number,
  lexer: JsonLexer,
  w: TokenWriter,
  probe?: Probe
): { pos: number; hasDirective: boolean } {
  let i = from;
  let hasDirective = false;
  while (i < src.length) {
    if (isBlank(src.charCodeAt(i))) {
      const end = scanWhile(src, i, isBlank);
      probe?.lexed(i, end, 'statements');
      i = end;
      continue;
    }
    const dir = src.startsWith('%%', i) ? lexer.directiveAt(i) : undefined;
    if (dir === undefined) break;
    w.push(Kind.Directive, i, dir);
    probe?.lexed(i, dir, 'statements');
    i = dir;
    hasDirective = true;
  }
  return { pos: i, hasDirective };
}

export function scanToLineEnd(
  src: string,
  from: number,
  lexer: JsonLexer,
  w: TokenWriter,
  probe?: Probe
): number {
  let i = from;
  while (i < src.length) {
    const outer = lexer.statement ?? 'statements';
    lexer.scan(i);
    if (lexer.kind !== undefined) w.push(lexer.kind, i, lexer.end);
    probe?.lexed(i, lexer.end, TEXT_MODES[lexer.kind ?? -1] ?? outer);
    i = lexer.end;
    if (lexer.kind === Kind.Newline) break;
  }
  return i;
}

export function scanYamlStatementLines(
  src: string,
  from: number,
  lexer: JsonLexer,
  w: TokenWriter,
  probe?: Probe
): number {
  let lineStart = from;
  while (lineStart < src.length) {
    const { pos, hasDirective } = skipLinePrefix(src, lineStart, lexer, w, probe);
    if (pos >= src.length) return src.length;
    const nl = newlineAt(src, pos);
    if (nl > 0) {
      w.push(Kind.Newline, pos, pos + nl);
      probe?.lexed(pos, pos + nl, 'statements');
      lineStart = pos + nl;
      continue;
    }
    if (!src.startsWith('%%', pos) && !isYamlStatementStart(src, pos)) {
      return hasDirective ? pos : lineStart;
    }
    lineStart = scanToLineEnd(src, pos, lexer, w, probe);
  }
  return src.length;
}

/** The pre-body statements of a YAML diagram and the offset where the YAML body starts. */
export interface YamlLexResult {
  readonly tokens: TokenStream;
  readonly bodyStart: number;
}

/**
 * Lex the statements before a YAML diagram's body from `from`, stopping at the first
 * non-statement line (or EOF).
 */
export function lexYamlStatements(
  src: string,
  from: number,
  directives: readonly Range[],
  header?: Range
): YamlLexResult {
  const w = new TokenWriter();
  if (header && header.end > header.start) w.push(T.Header, header.start, header.end);
  const lexer = new JsonLexer(src, directives, true);
  const bodyStart = scanYamlStatementLines(src, from, lexer, w);
  return { tokens: w.finish(src), bodyStart };
}
