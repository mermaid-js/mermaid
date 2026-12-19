// cspell:words CLASSDEF CLASSDEFID LLABEL
/**
 * Block lexer: a state machine mirroring the start conditions and rule order of v12's
 * `block.jison` (parser-method §1), built on the kanban lexer's source mapping:
 * - it lexes the text v12 lexed, with comments and directives cut out ({@link sourceView}),
 *   line breaks as v12 had them (CRLF and CR as LF) and each `"` v12 turned into `'` as `'`,
 *   and maps each token back to its range in the source, which is never rewritten. A token
 *   that runs over a removed span is one token whose range covers it;
 * - comments and directives are trivia tokens, each with its own range, in source order; so is
 *   a dropped `;` that no token took (`Space`). Skipped blanks are no token.
 *
 * jison facts it reproduces: the first rule in order wins (no longest match); the lexer is
 * case-sensitive; a rule whose pattern ends in a word character gets `\b` (`block`, `space`,
 * `end`, `columns auto`, `default`, …; `block:` and `columns 3` do not); `[\s]+` comes before
 * every rule but the header ones, so it eats line breaks (block's `NL` never fires) and the
 * edge rules' leading `\s*` only matters after a label; the id rule
 * (`[^\(\[\n\-\)\{\}\s\<\>:=]+`) comes before the edge rules, so `x`, `o`, `.`, `~` and quotes
 * are id characters; `\s` takes line separators and `[^\n]` stops at LF only. Inside a shape,
 * a block arrow and its directions, nothing but the listed rules match: no blanks.
 *
 * At the end of the text jison tries the rules once more on the empty input: INITIAL's
 * `<<EOF>>` gives `EOF`, and a `[^"]*`, `[^\n]*` or `[^}]*` state gives one empty token; any
 * other state ends with `$end` alone.
 *
 * jison throws where no rule matches; that is a one-character `Kind.Error` (a code point) and
 * lexing goes on in the same state. Every scan is linear in the text it consumes (R-PARSE-7):
 * the blank, dot and `\w` runs at a position are cached, so a failed edge, direction or
 * class-definition id match, which errors at one character and retries at the next, does not
 * rescan its run. Every other scan either is consumed by the token it ends (ids, strings, digit
 * runs, rest-of-line states, `class` and `style` id lists) or stops after a fixed number of
 * characters (keywords, shape delimiters).
 */
import {
  ASCII_MAX,
  BACKSLASH,
  BACKTICK,
  charTable,
  codePointEnd,
  COLON,
  COMMA,
  cook,
  DASH,
  DOT,
  DQUOTE,
  EQUALS,
  GT,
  isDigit,
  isSpace,
  isWord,
  Kind,
  LBRACE,
  LBRACKET,
  LPAREN,
  LT,
  PIPE,
  type Probe,
  QUOTE,
  RBRACE,
  RBRACKET,
  RPAREN,
  SLASH,
  type SourceView,
  type TokenStream,
} from '@mermaid-js/core/parser-kit';
import { StateLexer, type StateLexerOptions } from '@mermaid-js/shared/parser/state';
import { T } from './tokens.ts';

// Start conditions of block.jison (all exclusive) that its rules use, under jison's names.
const S = {
  INITIAL: 0,
  string: 1,
  md_string: 2,
  NODE: 3,
  BLOCK_ARROW: 4,
  ARROW_DIR: 5,
  LLABEL: 6,
  CLASSDEF: 7,
  CLASSDEFID: 8,
  CLASS: 9,
  CLASS_STYLE: 10,
  STYLE_STMNT: 11,
  STYLE_DEFINITION: 12,
  acc_title: 13,
  acc_descr: 14,
  acc_descr_multiline: 15,
} as const;

/** Start condition names by number, as `block.jison` names them, for the probe's mode (R-LANG-7). */
const S_NAMES = /* @__PURE__ */ Object.keys(S);

const LOWER_B = 0x62;
const LOWER_D = 0x64;
const LOWER_L = 0x6c;
const LOWER_O = 0x6f;
const LOWER_R = 0x72;
const LOWER_U = 0x75;
const LOWER_X = 0x78;
const LOWER_Y = 0x79;
const APOS = "'";

const BLOCK = 'block';
const BLOCK_BETA = 'block-beta';
const SPACE = 'space';
const SPACE_COLON = 'space:';
const ACC_TITLE = 'accTitle';
const ACC_DESCR = 'accDescr';
const END = 'end';

const C_SPACE = 1;
const C_ID_STOP = 2;
const C_OPENER = 4;
const C_STMT = 8;

const STMT_STARTS = ['c', 's', 'd', 'l', 'i', 'a', 'e'].join('');

const CHARS = /* @__PURE__ */ charTable(
  [C_SPACE, ' \t\n\v\f\r'],
  [C_ID_STOP, ' \t\n\v\f\r([-){}<>:='],
  [C_OPENER, '-()>{[<'],
  [C_STMT, STMT_STARTS]
);

const isSpaceFast = (c: number): boolean =>
  c <= ASCII_MAX ? (CHARS[c]! & C_SPACE) !== 0 : isSpace(c);

const isIdStopFast = (c: number): boolean =>
  c <= ASCII_MAX ? (CHARS[c]! & C_ID_STOP) !== 0 : isSpace(c);

/**
 * The token each `[^\n]*` (or `[^}]*`) state ends in, and whether it stops at a `}` instead
 * of a line break. These states match the empty string, at the end of the text too.
 */
const REST: Readonly<Record<number, readonly [kind: number, toBrace: boolean]>> = {
  [S.CLASSDEFID]: [T.ClassDefStyleOpts, false],
  [S.CLASS_STYLE]: [T.StyleClass, false],
  [S.STYLE_DEFINITION]: [T.StyleDefinitionData, false],
  [S.acc_title]: [T.AccTitleValue, false],
  [S.acc_descr]: [T.AccDescrValue, false],
  [S.acc_descr_multiline]: [T.AccDescrMultilineValue, true],
};

/** A lex: the token stream, and the text of each token as v12's parser read it. */
export interface Lexed {
  /** Ends in `Kind.EOF`; trivia (comments, directives, a dropped `;`) is in it. */
  readonly tokens: TokenStream;
  /**
   * The text of token `j`: its source range with entities, CRLF and removed spans applied
   * ({@link cook}), and the rewrites of `block.jison`'s actions: `columns 3` reads `3` and
   * `columns auto` `-1`; `space` reads `1` and `space:3` `3`; `:3` reads `3`; a direction
   * drops a leading comma and the blanks after it; the `)` closing a block arrow reads `]>`.
   * Read token text only through this.
   */
  text(j: number): string;
}

/** The text of a token of `kind` whose cooked source text is `text`, as jison's action left it. */
export function rewrite(kind: number, text: string): string {
  switch (kind) {
    case T.Columns: {
      let i = 7; // 'columns'.length
      while (i < text.length && isSpace(text.charCodeAt(i))) i++;
      const value = text.slice(i);
      return value === 'auto' ? '-1' : value;
    }
    case T.SpaceBlock:
      return text === SPACE ? '1' : text.slice(SPACE_COLON.length);
    case T.Size:
      return text.slice(1);
    case T.Dir: {
      if (text.charCodeAt(0) !== COMMA) return text;
      let i = 1;
      while (i < text.length && isSpace(text.charCodeAt(i))) i++;
      return text.slice(i);
    }
    case T.BlockArrowEnd:
      return ']>';
    default:
      return text;
  }
}

/** How v12's lexer read its text (see `StateLexerOptions`). */
const OPTIONS: StateLexerOptions = { charsPerToken: 3, crlf: 'fold', dropSpace: true };

/**
 * Lex the block body `src[from…]`. `from` and `view` are shared `bodyView`'s `bodyStart` and `view`. With
 * a `probe`, the start condition at the probe's offset is recorded as its mode. When
 * `skipDelimiters` is set (lean parse without `probe` or `keepTokens`), the quote and arrow
 * delimiter tokens that the parser skips are not emitted.
 */
export function lex(
  src: string,
  from: number,
  view: SourceView,
  probe?: Probe,
  skipDelimiters = false
): Lexed {
  const tokens = new BlockLexer(src, from, view, OPTIONS, skipDelimiters).run(probe);
  return {
    tokens,
    text: (j) => {
      const k = tokens.kind[j] ?? 0;
      if (k === T.BlockArrowEnd) return ']>';
      return rewrite(k, cook(src, tokens.start[j] ?? 0, tokens.end[j] ?? 0, view));
    },
  };
}

/**
 * One lex. Offsets are into {@link text}, v12's text; {@link emit} maps them to the source.
 */
class BlockLexer extends StateLexer {
  /** The last blank run looked up: `[spaceFrom, spaceTo)` is all `\s`, and ends at `spaceTo`. */
  private spaceFrom = -1;
  private spaceTo = -1;
  /** The same for the last run of `.`. */
  private dotFrom = -1;
  private dotTo = -1;
  /** The same for the last run of `\w`. */
  private wordFrom = -1;
  private wordTo = -1;

  constructor(
    src: string,
    from: number,
    view: SourceView,
    options: StateLexerOptions,
    private readonly skipDelimiters: boolean
  ) {
    super(src, from, view, options);
  }

  /**
   * `text` with each `"` that v12's `cleanupText` turned into `'` (an attribute quote in a
   * tag) as `'`, in place. v12's entity placeholders change no rule's match (no rule stops at
   * a `#` or a `;` that a `\w` or a blank would not stop at too), so entities stay as written.
   */
  protected override prepare(text: string, { mask }: SourceView): string {
    if (!mask || !text.includes('"')) return text;
    const parts: string[] = [];
    let run = 0;
    for (let q = text.indexOf('"'); q !== -1; q = text.indexOf('"', q + 1)) {
      if (((mask[this.source(q)] ?? 0) & QUOTE) === 0) continue;
      parts.push(text.slice(run, q), APOS);
      run = q + 1;
    }
    parts.push(text.slice(run));
    return parts.join('');
  }

  run(probe?: Probe): TokenStream {
    this.loop(probe, S_NAMES);
    this.atEnd();
    if (!this.skipDelimiters) this.trivia(this.src.length + 1);
    return this.w.finish(this.src);
  }

  /** The rules jison tries once more on the empty input at the end of the text. */
  private atEnd(): void {
    const { len, state } = this;
    if (state === S.INITIAL) this.emit(T.Eof, len, len);
    else if (state === S.string) this.emit(T.Str, len, len);
    else {
      const rest = REST[state];
      if (rest) this.emit(rest[0], len, len);
    }
  }

  // --- Offsets and output -------------------------------------------------------------------

  /** Enter `state`, omitting the delimiter token in lean mode. */
  private beginSkipped(kind: number, end: number, state: number): void {
    if (this.skipDelimiters) {
      this.p = end;
      this.stack.push(this.state);
      this.state = state;
    } else {
      this.begin(kind, end, state);
    }
  }

  /** Leave the current state, omitting the delimiter token in lean mode. */
  private popSkipped(kind: number, end: number): void {
    if (this.skipDelimiters) {
      this.p = end;
      this.state = this.stack.pop() ?? 0;
    } else {
      this.pop(kind, end);
    }
  }

  /** Write the token `text[p, end)` and swap the current state for `state` (pop, then push). */
  private swap(kind: number, end: number, state: number): void {
    this.emit(kind, this.p, end);
    this.state = state;
  }

  /** Write a one-code-point `Kind.Error` at `p`: no rule matches there. */
  private error(): void {
    this.emit(Kind.Error, this.p, codePointEnd(this.text, this.p));
  }

  // --- Scans --------------------------------------------------------------------------------

  /** The end of the run of `\s` from `q` (cached: every offset in a run shares its end). */
  protected override spaces(q: number): number {
    if (q >= this.spaceFrom && q <= this.spaceTo) return this.spaceTo;
    const { text, n } = this;
    let j = q;
    while (j < n && isSpaceFast(text.charCodeAt(j))) j++;
    this.spaceFrom = q;
    this.spaceTo = j;
    return j;
  }

  /** The end of the run of `.` from `q` (cached as {@link spaces} is). */
  private dots(q: number): number {
    if (q >= this.dotFrom && q <= this.dotTo) return this.dotTo;
    let j = q;
    while (this.text.charCodeAt(j) === DOT) j++;
    this.dotFrom = q;
    this.dotTo = j;
    return j;
  }

  /**
   * The end of the run of `\w` from `q` (cached as {@link spaces} is, so a CLASSDEF id with no
   * blank after it, an error at each of its characters, does not rescan the run).
   */
  private word(q: number): number {
    if (q >= this.wordFrom && q <= this.wordTo) return this.wordTo;
    let j = q;
    while (isWord(this.text.charCodeAt(j))) j++;
    this.wordFrom = q;
    this.wordTo = j;
    return j;
  }

  /**
   * The end of the run of `\d` from `q`. Every digit run it scans is consumed by the token it
   * ends (`columns 3`, `space:3`, `:3`), so it needs no cache.
   */
  private digits(q: number): number {
    let j = q;
    while (isDigit(this.text.charCodeAt(j))) j++;
    return j;
  }

  /** The first `c` at or after `q`, or the end. */
  private find(c: string, q: number): number {
    const e = this.text.indexOf(c, q);
    return e === -1 ? this.n : e;
  }

  /** Whether the case-sensitive literal `word` is at `q`. */
  private exact(word: string, q: number): boolean {
    return this.text.startsWith(word, q);
  }

  /** Whether the literal `word` is at `q`, followed by `\b` (`word` ends in a word character). */
  private keyword(word: string, q: number): boolean {
    return this.exact(word, q) && !isWord(this.text.charCodeAt(q + word.length));
  }

  /** The end of `word\s+` at `p`, or -1. */
  private keywordBlanks(word: string): number {
    const { p } = this;
    if (!this.exact(word, p)) return -1;
    const e = this.spaces(p + word.length);
    return e > p + word.length ? e : -1;
  }

  // --- Rules --------------------------------------------------------------------------------

  protected step(c: number): void {
    switch (this.state) {
      case S.INITIAL:
        this.initial(c);
        return;
      case S.string:
        this.string(c);
        return;
      case S.md_string:
        this.mdString(c);
        return;
      case S.NODE:
        this.node(c);
        return;
      case S.BLOCK_ARROW:
        this.blockArrow(c);
        return;
      case S.ARROW_DIR:
        this.arrowDir(c);
        return;
      case S.LLABEL:
        this.linkLabel(c);
        return;
      case S.CLASSDEF:
        this.classDefId();
        return;
      case S.CLASS:
        this.entityIds(T.ClassEntityIds, S.CLASS_STYLE);
        return;
      case S.STYLE_STMNT:
        this.entityIds(T.StyleEntityIds, S.STYLE_DEFINITION);
        return;
      default:
        this.rest(c);
    }
  }

  private initial(c: number): void {
    if (c === LOWER_B && this.keywords()) return;
    const { p } = this;
    if (isSpaceFast(c)) return this.skipSpaces(p + 1);
    if (c === DQUOTE) return void this.quote(c);
    const flags = c <= ASCII_MAX ? CHARS[c]! : 0;
    if ((flags & C_STMT) !== 0 && this.statements(c)) return;
    if ((flags & C_OPENER) !== 0 && this.startOpener(c, p)) return;
    if ((flags & C_ID_STOP) === 0) return this.nodeId(p);
    this.initialPunctuation(c, p);
  }

  /** Consume the rest of an `[\s]+` run in INITIAL. */
  private skipSpaces(from: number): void {
    const { text, n } = this;
    let j = from;
    while (j < n && isSpaceFast(text.charCodeAt(j))) j++;
    this.p = j;
  }

  /** Match a shape opener (`NODE_DSTART`) or `<[` (`BLOCK_ARROW_START`). */
  private startOpener(c: number, p: number): boolean {
    const { text } = this;
    const d = text.charCodeAt(p + 1);
    if (c === LT) {
      if (d !== LBRACKET) return false;
      this.begin(T.BlockArrowStart, p + 2, S.BLOCK_ARROW);
      return true;
    }
    const open = opener(c, d, text.charCodeAt(p + 2));
    if (open === 0) return false;
    this.begin(T.NodeDStart, p + open, S.NODE);
    return true;
  }

  /** Scan and emit `[^\(\[\n\-\)\{\}\s\<\>:=]+` starting at `p`. */
  private nodeId(p: number): void {
    const { text, n } = this;
    let e = p + 1;
    while (e < n && !isIdStopFast(text.charCodeAt(e))) e++;
    this.emit(T.NodeId, p, e);
  }

  /** Punctuation in INITIAL after openers and ids: links, `:size`, or error. */
  private initialPunctuation(c: number, p: number): void {
    if (this.link(true)) return;
    if (c === COLON && this.sizeToken(p)) return;
    this.error();
  }

  /** `':'\d+` at `p`. */
  private sizeToken(p: number): boolean {
    const d = this.digits(p + 1);
    if (d <= p + 1) return false;
    this.emit(T.Size, p, d);
    return true;
  }

  /** The rules before `[\s]+`: `block-beta`, `block:` and `block`. */
  private keywords(): boolean {
    const { p } = this;
    if (!this.exact(BLOCK, p)) return false;
    const after = p + BLOCK.length;
    if (this.keyword(BLOCK_BETA, p)) this.emit(T.Block, p, p + BLOCK_BETA.length);
    else if (this.text.charCodeAt(after) === COLON) this.emit(T.IdBlock, p, after + 1);
    else if (!isWord(this.text.charCodeAt(after))) this.emit(T.Block, p, after);
    else return false;
    return true;
  }

  /**
   * The keyword rules between the strings and the shape openers, in jison's order: `columns`,
   * `space`, the unused `default`, `linkStyle` and `interpolate`, `classDef`, `class`,
   * `style`, the accessibility rules and `end`. False when none matches.
   */
  private statements(c: number): boolean {
    const { p } = this;
    switch (c) {
      case 0x63: // c
        return (
          this.columns() ||
          this.statement('classDef', T.ClassDef, S.CLASSDEF) ||
          this.statement('class', T.Class, S.CLASS)
        );
      case 0x73: // s
        return this.space() || this.statement('style', T.Style, S.STYLE_STMNT);
      case 0x64: // d
        return this.keywordToken('default', T.Default);
      case 0x6c: // l
        return this.keywordToken('linkStyle', T.LinkStyle);
      case 0x69: // i
        return this.keywordToken('interpolate', T.Interpolate);
      case 0x61: // a
        return this.accessibility();
      case 0x65: // e
        if (!this.keyword(END, p)) return false;
        this.emit(T.End, p, this.spaces(p + END.length));
        return true;
      default:
        return false;
    }
  }

  /** `columns\s+auto\b`, then `columns\s+[\d]+`. */
  private columns(): boolean {
    const { p } = this;
    const s = this.keywordBlanks('columns');
    if (s < 0) return false;
    if (this.keyword('auto', s)) {
      this.emit(T.Columns, p, s + 'auto'.length);
      return true;
    }
    const e = this.digits(s);
    if (e === s) return false;
    this.emit(T.Columns, p, e);
    return true;
  }

  /** `space[:]\d+`, then `space\b`. */
  private space(): boolean {
    const { p } = this;
    if (!this.exact(SPACE, p)) return false;
    if (this.exact(SPACE_COLON, p)) {
      const from = p + SPACE_COLON.length;
      const e = this.digits(from);
      if (e > from) {
        this.emit(T.SpaceBlock, p, e);
        return true;
      }
    }
    return this.keywordToken(SPACE, T.SpaceBlock);
  }

  /** `word\s+`, entering `state`. */
  private statement(word: string, kind: number, state: number): boolean {
    const e = this.keywordBlanks(word);
    if (e < 0) return false;
    this.begin(kind, e, state);
    return true;
  }

  /** `accTitle\s*":"\s*`, `accDescr\s*":"\s*`, then `accDescr\s*"{"\s*`. */
  private accessibility(): boolean {
    const { text, p } = this;
    const title = this.exact(ACC_TITLE, p);
    if (!title && !this.exact(ACC_DESCR, p)) return false;
    const s = this.spaces(p + (title ? ACC_TITLE : ACC_DESCR).length);
    const c = text.charCodeAt(s);
    if (c === COLON) {
      this.begin(
        title ? T.AccTitle : T.AccDescr,
        this.spaces(s + 1),
        title ? S.acc_title : S.acc_descr
      );
      return true;
    }
    if (title || c !== LBRACE) return false;
    this.beginSkipped(T.AccDescrMultiline, this.spaces(s + 1), S.acc_descr_multiline);
    return true;
  }

  /** `word\b` at `p` as a token of `kind`. False when it is not there. */
  private keywordToken(word: string, kind: number): boolean {
    if (!this.keyword(word, this.p)) return false;
    this.emit(kind, this.p, this.p + word.length);
    return true;
  }

  /** `this.spaces(at)` when `text[at]` is whitespace, else `at`. */
  private spacesAfter(at: number): number {
    return isSpaceFast(this.text.charCodeAt(at)) ? this.spaces(at) : at;
  }

  /** Match `START_LINK` (`--`, `-.`, `==`) at `q`, entering LLABEL. */
  private startLink(q: number): boolean {
    const { text } = this;
    const d = text.charCodeAt(q);
    const d2 = text.charCodeAt(q + 1);
    const match = (d === DASH && (d2 === DASH || d2 === DOT)) || (d === EQUALS && d2 === EQUALS);
    if (!match) return false;
    this.begin(T.StartLink, this.spacesAfter(q + 2), S.LLABEL);
    return true;
  }

  /**
   * The edge rules at `p`, each with its leading `\s*` and trailing `\s*`: the three `LINK`
   * forms, then (with `labelled`, in INITIAL) the three `START_LINK` forms, which enter
   * LLABEL. In LLABEL a `LINK` leaves it. False when none matches.
   */
  private link(labelled: boolean): boolean {
    const { text, p } = this;
    const s = labelled ? p : this.spacesAfter(p);
    const c = text.charCodeAt(s);
    // `[xo<]?`: only `-`, `=` or `.` can follow, so a failed match without it fails too.
    const q = c === LOWER_X || c === LOWER_O || c === LT ? s + 1 : s;
    const end = this.linkEnd(q);
    if (end > 0) {
      const e = this.spacesAfter(end);
      if (labelled) this.emit(T.Link, p, e);
      else this.pop(T.Link, e);
      return true;
    }
    return labelled && this.startLink(q);
  }

  /** The end of `\-\-+[-xo>]` or `\=\=+[=xo>]` at `q`, or -1. */
  private dashOrEqualsEnd(q: number, c: number): number {
    const { text } = this;
    let e = q + 1;
    while (text.charCodeAt(e) === c) e++;
    if (e - q < 2) return -1;
    if (isLinkTip(text.charCodeAt(e), c)) return e + 1;
    return e - q >= 3 ? e : -1;
  }

  /** The end of `\-\-+[-xo>]`, `\=\=+[=xo>]` or `\-?\.+\-[xo>]?` at `q` (after `[xo<]?`), or -1. */
  private linkEnd(q: number): number {
    const { text } = this;
    const c = text.charCodeAt(q);
    if (c === DASH || c === EQUALS) {
      const end = this.dashOrEqualsEnd(q, c);
      if (end > 0) return end;
      if (c === EQUALS) return -1;
    }
    const dots = c === DASH ? q + 1 : q;
    if (text.charCodeAt(dots) !== DOT) return -1;
    const dotsEnd = this.dots(dots);
    if (text.charCodeAt(dotsEnd) !== DASH) return -1;
    // `[xo>]?`.
    return isLinkTip(text.charCodeAt(dotsEnd + 1), GT) ? dotsEnd + 2 : dotsEnd + 1;
  }

  /** `"` closes; `[^"]*` is the text, line breaks included. */
  private string(c: number): void {
    if (c === DQUOTE) this.popSkipped(T.StringEnd, this.p + 1);
    else this.emit(T.Str, this.p, this.find('"', this.p));
  }

  /** Not a backtick or quote: the text; a backtick then a quote closes; a lone one matches no rule. */
  private mdString(c: number): void {
    const { text, p } = this;
    if (c !== BACKTICK && c !== DQUOTE) {
      let e = p + 1;
      while (e < this.n && text.charCodeAt(e) !== BACKTICK && text.charCodeAt(e) !== DQUOTE) e++;
      this.emit(T.MdStr, p, e);
    } else if (c === BACKTICK && text.charCodeAt(p + 1) === DQUOTE)
      this.popSkipped(T.MdStringEnd, p + 2);
    else this.error();
  }

  /** The shape closers, then a markdown string or a string. Nothing else (no blanks). */
  private node(c: number): void {
    const { text, p } = this;
    const close = closer(c, text.charCodeAt(p + 1), text.charCodeAt(p + 2));
    if (close > 0) this.pop(T.NodeDEnd, p + close);
    else if (!this.quote(c)) this.error();
  }

  /**
   * A quote then a backtick enters the markdown string (no token); else a quote enters the
   * string as a `kind` token (no jison token, but LLABEL's is `LINK_LABEL`). False at any other
   * `c`.
   */
  private quote(c: number, kind: number = T.StringStart): boolean {
    if (c !== DQUOTE) return false;
    const { p } = this;
    if (this.text.charCodeAt(p + 1) === BACKTICK)
      this.beginSkipped(T.MdStringStart, p + 2, S.md_string);
    else if (kind === T.StringStart) this.beginSkipped(T.StringStart, p + 1, S.string);
    else this.begin(kind, p + 1, S.string);
    return true;
  }

  /** A markdown string or a string, then `"]>"\s*"("`, entering the directions. */
  private blockArrow(c: number): void {
    if (this.quote(c)) return;
    const { text, p } = this;
    if (c === RBRACKET && text.charCodeAt(p + 1) === GT) {
      const s = this.spaces(p + 2);
      if (text.charCodeAt(s) === LPAREN) {
        this.beginSkipped(T.ArrowDirStart, s + 1, S.ARROW_DIR);
        return;
      }
    }
    this.error();
  }

  /** Length of the direction word at `s`, or 0. */
  private dirLen(s: number): number {
    switch (this.text.charCodeAt(s)) {
      case LOWER_R:
        return this.exact('right', s) ? 5 : 0;
      case LOWER_L:
        return this.exact('left', s) ? 4 : 0;
      case LOWER_X:
      case LOWER_Y:
        return 1;
      case LOWER_U:
        return this.exact('up', s) ? 2 : 0;
      case LOWER_D:
        return this.exact('down', s) ? 4 : 0;
      default:
        return 0;
    }
  }

  /** `","?\s*<direction>\s*` for each direction in order, then `")"\s*`, leaving the arrow. */
  private arrowDir(c: number): void {
    const { p } = this;
    const s = this.spaces(c === COMMA ? p + 1 : p);
    const len = this.dirLen(s);
    if (len > 0) {
      this.emit(T.Dir, p, this.spaces(s + len));
      return;
    }
    if (c !== RPAREN) {
      this.error();
      return;
    }
    // jison pops twice: out of ARROW_DIR, then out of BLOCK_ARROW.
    this.pop(T.BlockArrowEnd, this.spaces(p + 1));
    this.state = this.stack.pop() ?? S.INITIAL;
  }

  /** After `--`, `==` or `-.`: a markdown string, the label's quote, or the closing `LINK`. */
  private linkLabel(c: number): void {
    if (!this.quote(c, T.LinkLabel) && !this.link(false)) this.error();
  }

  /** `DEFAULT\s+`, then `\w+\s+`, each entering the class definition's styles. */
  private classDefId(): void {
    const { p } = this;
    const d = this.keywordBlanks('DEFAULT');
    if (d > 0) {
      this.swap(T.DefaultClassDefId, d, S.CLASSDEFID);
      return;
    }
    const w = this.word(p);
    const e = w > p ? this.spaces(w) : w;
    if (e > w) this.swap(T.ClassDefId, e, S.CLASSDEFID);
    else this.error();
  }

  /** `(\w+)+((","\s*\w+)*)`, entering `next` (the rest of the line). */
  private entityIds(kind: number, next: number): void {
    const { text, p } = this;
    let e = this.word(p);
    if (e === p) {
      this.error();
      return;
    }
    while (text.charCodeAt(e) === COMMA) {
      const s = this.spaces(e + 1);
      const w = this.word(s);
      if (w === s) break;
      e = w;
    }
    this.swap(kind, e, next);
  }

  /**
   * The `[^\n]*` states (a class definition's styles, the rest of a `class` or `style` line,
   * the accessibility values) and `accDescr {`'s `}` then `[^\}]*`. The match may be empty.
   */
  private rest(c: number): void {
    const rest = REST[this.state];
    if (!rest) throw new Error(`block lexer: no rule for start condition ${this.state}`);
    const [kind, toBrace] = rest;
    if (!toBrace) this.pop(kind, this.find('\n', this.p));
    else if (c === RBRACE) this.popSkipped(T.AccDescrMultilineEnd, this.p + 1);
    else this.emit(kind, this.p, this.find('}', this.p));
  }
}

/** In `[-xo>]` with `-` replaced by `mark` (the `LINK` rules' last character). */
const isLinkTip = (c: number, mark: number) =>
  c === mark || c === LOWER_X || c === LOWER_O || c === GT;

function parenOpener(d: number, e: number): number {
  if (d === LPAREN) return e === LPAREN ? 3 : 2;
  return d === DASH || d === LBRACKET ? 2 : 1;
}

function bracketOpener(d: number): number {
  return d === LBRACKET || d === PIPE || d === LPAREN || d === BACKSLASH || d === SLASH ? 2 : 1;
}

/**
 * The length of the shape opener at `c d e`, in rule order (`-)`, `(-`, `))`, `)`, `(((`,
 * `((`, `{{`, `{`, `>`, `([`, `(`, `[[`, `[|`, `[(`, `[\`, `[/`, `[`), or 0. `)))` comes
 * after `)`, so it never matches.
 */
function opener(c: number, d: number, e: number): number {
  switch (c) {
    case DASH:
      return d === RPAREN ? 2 : 0;
    case LPAREN:
      return parenOpener(d, e);
    case RPAREN:
    case LBRACE:
      return d === c ? 2 : 1;
    case GT:
      return 1;
    case LBRACKET:
      return bracketOpener(d);
    default:
      return 0;
  }
}

function parenCloser(c: number, d: number, e: number): number {
  if (d === c) return e === c ? 3 : 2;
  return (c === LPAREN ? d === DASH : d === RBRACKET) ? 2 : 1;
}

/**
 * The length of the shape closer at `c d e`, in rule order (`(((`, `)))`, `))`, `}}`, `}`,
 * `(-`, `-)`, `((`, `]]`, `(`, `])`, `\]`, `/]`, `)]`, `)`, `]>`, `]`), or 0.
 */
function closer(c: number, d: number, e: number): number {
  switch (c) {
    case LPAREN:
    case RPAREN:
      return parenCloser(c, d, e);
    case RBRACE:
      return d === RBRACE ? 2 : 1;
    case DASH:
      return d === RPAREN ? 2 : 0;
    case RBRACKET:
      return d === RBRACKET || d === RPAREN || d === GT ? 2 : 1;
    case BACKSLASH:
    case SLASH:
      return d === RBRACKET ? 2 : 0;
    default:
      return 0;
  }
}
