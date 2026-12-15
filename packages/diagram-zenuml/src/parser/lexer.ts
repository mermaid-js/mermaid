/**
 * ZenUML hand-written linear-time lexer: implements the token rules of `grammar/zenuml.ebnf`
 * with zero backtracking and full `Probe` mode tracking.
 */
import {
  AT,
  BACKSLASH,
  BANG,
  codePointEnd,
  COLON,
  COMMA,
  CR,
  DASH,
  DOT,
  DQUOTE,
  EQUALS,
  GT,
  HASH,
  isBlank,
  isDigit,
  isHex,
  isLetter,
  isUnicodeLetter,
  Kind,
  LBRACE,
  LF,
  lineEnd,
  LPAREN,
  LT,
  newlineAt,
  PERCENT,
  PLUS,
  RBRACE,
  RPAREN,
  scanWhile,
  SEMI,
  SLASH,
  SPACE,
  STAR,
  TAB,
  TokenWriter,
  UNDERSCORE,
} from '@mermaid-js/core/parser-kit';
import type { Probe, Range, TokenStream } from '@mermaid-js/core/parser-kit';
import { T } from './tokens.ts';

const DOLLAR = 0x24;
const LBRACKET = 0x5b;
const RBRACKET = 0x5d;

/**
 * End of a `[name]` shortcode on one line that a name follows (`[rocket]Prod`, `[x] q`), or -1:
 * ZenUML reads brackets only there, so any other `[` stays an error.
 */
function emojiEnd(src: string, pos: number): number {
  let i = pos + 1;
  for (; i < src.length; i++) {
    const c = src.charCodeAt(i);
    if (c === RBRACKET) break;
    if (c === LBRACKET || c === LF || c === CR) return -1;
  }
  if (i >= src.length || i === pos + 1) return -1;
  const end = i + 1;
  let next = end;
  while (src.charCodeAt(next) === SPACE || src.charCodeAt(next) === TAB) next++;
  const c = src.charCodeAt(next);
  return isIdentStart(c) || c === DQUOTE ? end : -1;
}

const KEYWORDS: Readonly<Record<string, number>> = {
  zenuml: T.Header,
  as: T.As,
  group: T.Group,
  new: T.New,
  return: T.Return,
  if: T.If,
  else: T.Else,
  while: T.While,
  for: T.For,
  forEach: T.ForEach,
  foreach: T.ForEach,
  loop: T.Loop,
  opt: T.Opt,
  par: T.Par,
  try: T.Try,
  catch: T.Catch,
  finally: T.Finally,
  critical: T.Critical,
  section: T.Section,
  frame: T.Section,
  ref: T.Ref,
  const: T.Modifier,
  readonly: T.Modifier,
  static: T.Modifier,
  await: T.Modifier,
  true: T.Literal,
  false: T.Literal,
  null: T.Literal,
  nil: T.Literal,
};

const WRAPPERS: ReadonlySet<string> = new Set([
  '@startuml',
  '@enduml',
  '@startzenuml',
  '@endzenuml',
]);

type LineMode = 'titleText' | 'asyncMsg';

const isIdentStart = (c: number): boolean =>
  isLetter(c) || c === UNDERSCORE || c === DOLLAR || isUnicodeLetter(c);

const isIdentPart = (c: number): boolean => isIdentStart(c) || isDigit(c);

const isAnnotatorPart = (c: number): boolean =>
  isLetter(c) || isDigit(c) || c === UNDERSCORE || c === DASH;

function commentOrLineEnd(src: string, i: number): number {
  const stop = lineEnd(src, i);
  const commentAt = src.indexOf('%%', i);
  return commentAt >= 0 && commentAt < stop ? commentAt : stop;
}

function accessibilityEnd(src: string, i: number, isDescr: boolean): number {
  const j = scanWhile(src, i, isBlank);
  const c = src.charCodeAt(j);
  if (c === COLON) return commentOrLineEnd(src, j + 1);
  if (!isDescr || c !== LBRACE) return -1;
  const close = src.indexOf('}', j + 1);
  return close < 0 ? src.length : close + 1;
}

/**
 * Scan `"…"` to its closing quote or end of line. Handles `\"`, `\\`, and doubled `""`
 * escapes inside non-empty strings while keeping `""` as an empty string.
 */
function scanStringEnd(src: string, open: number): number {
  const limit = lineEnd(src, open);
  for (let pos = open + 1; pos < limit; pos++) {
    const ch = src.charCodeAt(pos);
    if (ch === BACKSLASH) {
      pos++;
    } else if (ch === DQUOTE) {
      if (pos > open + 1 && src.charCodeAt(pos + 1) === DQUOTE) pos++;
      else return pos + 1;
    }
  }
  return limit;
}

function blockCommentEnd(src: string, i: number): number {
  const close = src.indexOf('*/', i + 2);
  return close < 0 ? src.length : close + 2;
}

function identEnd(src: string, i: number): number {
  let j = i;
  while (j < src.length) {
    const c = src.charCodeAt(j);
    if (isIdentPart(c)) {
      j++;
    } else if (c === DASH && isIdentPart(src.charCodeAt(j + 1))) {
      j++;
    } else {
      break;
    }
  }
  return j;
}

function colorEnd(src: string, i: number): number {
  const hexEnd = scanWhile(src, i + 1, isHex);
  const hexLen = hexEnd - (i + 1);
  if (hexLen >= 3 && hexLen <= 8 && !isIdentPart(src.charCodeAt(hexEnd))) {
    return hexEnd;
  }
  const nameEnd = scanWhile(src, i + 1, isLetter);
  if (nameEnd > i + 1 && !isIdentPart(src.charCodeAt(nameEnd))) {
    return nameEnd;
  }
  return -1;
}

function numberOrDigitIdent(src: string, i: number): { kind: number; end: number } {
  const digitsEnd = scanWhile(src, i, isDigit);
  if (isIdentStart(src.charCodeAt(digitsEnd))) {
    return { kind: T.Ident, end: identEnd(src, digitsEnd) };
  }
  if (src.charCodeAt(digitsEnd) === DOT && isDigit(src.charCodeAt(digitsEnd + 1))) {
    return { kind: T.Number, end: scanWhile(src, digitsEnd + 1, isDigit) };
  }
  return { kind: T.Number, end: digitsEnd };
}

const NON_TITLE_NEXT: ReadonlySet<number> = new Set([EQUALS, DOT, LPAREN, COLON]);

/**
 * Whether `title` ending at `end` starts a diagram title line (`title Demo`). A bare `title`
 * line is an empty title, as in ZenUML.
 */
function isTitleLine(src: string, end: number): boolean {
  const next = scanWhile(src, end, isBlank);
  if (next >= src.length) return true;
  const c = src.charCodeAt(next);
  if (c === LF || c === CR) return true;
  if (next === end) return false;
  if (NON_TITLE_NEXT.has(c)) return false;
  if (c !== DASH) return true;
  const afterDash = src.charCodeAt(next + 1);
  return afterDash !== GT && afterDash !== DASH;
}

const TWO_CHAR_OPS: ReadonlySet<string> = new Set(['==', '!=', '<=', '>=', '&&', '||']);

const SIMPLE_PUNCTUATION: Readonly<Record<number, number>> = {
  [DOT]: T.Dot,
  [COMMA]: T.Comma,
  [SEMI]: T.Semi,
  [EQUALS]: T.Equals,
  [LT]: T.Op,
  [GT]: T.Op,
  [BANG]: T.Op,
  [PLUS]: T.Op,
  [DASH]: T.Op,
  [STAR]: T.Op,
  [SLASH]: T.Op,
  [PERCENT]: T.Op,
};

const PROBE_MODES: ReadonlyMap<number, string> = new Map<number, string>([
  [T.String, 'string'],
  [T.TitleText, 'titleText'],
  [T.AsyncText, 'asyncMsg'],
  [T.ZenComment, 'comment'],
  [T.AccTitle, 'accessibility'],
  [T.AccDescr, 'accessibility'],
]);

function asyncTextEnd(src: string, i: number, braceDepth: number): number {
  const stop = lineEnd(src, i);
  if (braceDepth === 0) return stop;
  let j = i;
  let inner = 0;
  while (j < stop) {
    const c = src.charCodeAt(j);
    if (c === LBRACE) {
      inner++;
    } else if (c === RBRACE) {
      if (inner === 0) break;
      inner--;
    }
    j++;
  }
  while (j > i && isBlank(src.charCodeAt(j - 1))) j--;
  return j;
}

class ZenumlLexer {
  private parenDepth = 0;
  private braceDepth = 0;
  private lineMode: LineMode | undefined;
  private atLineStart = true;
  private stepMode = 'INITIAL';
  private readonly directiveEnd: ReadonlyMap<number, number>;
  private readonly writer = new TokenWriter();

  constructor(
    private readonly src: string,
    directives: readonly Range[],
    private readonly probe?: Probe
  ) {
    this.directiveEnd = new Map(directives.map((d) => [d.start, d.end]));
  }

  private currentMode(): string {
    if (this.lineMode !== undefined) return this.lineMode;
    return this.parenDepth > 0 ? 'paren' : 'INITIAL';
  }

  private emit(start: number, end: number, kind?: number): number {
    if (kind !== undefined) this.writer.push(kind, start, end);
    if (this.probe) {
      const mode = kind !== undefined ? (PROBE_MODES.get(kind) ?? this.stepMode) : this.stepMode;
      this.probe.lexed(start, end, mode);
    }
    return end;
  }

  run(from: number): TokenStream {
    let pos = from;
    while (pos < this.src.length) {
      this.stepMode = this.currentMode();
      pos = this.step(pos);
    }
    this.probe?.lexed(pos, pos, this.currentMode());
    return this.writer.finish(this.src);
  }

  private step(pos: number): number {
    const ch = this.src.charCodeAt(pos);
    if (this.lineMode !== undefined) return this.stepLineMode(pos, ch);
    const spaceEnd = this.stepWhitespace(pos, ch);
    if (spaceEnd >= 0) return spaceEnd;
    const lineStart = this.atLineStart;
    this.atLineStart = false;
    return this.stepCode(pos, ch, lineStart);
  }

  private stepWhitespace(pos: number, ch: number): number {
    if (isBlank(ch)) return this.emit(pos, scanWhile(this.src, pos, isBlank));
    const nl = newlineAt(this.src, pos);
    if (nl === 0) return -1;
    this.atLineStart = true;
    return this.emit(pos, pos + nl, Kind.Newline);
  }

  private stepLineMode(pos: number, ch: number): number {
    const { src } = this;
    const nl = newlineAt(src, pos);
    if (nl > 0) {
      this.lineMode = undefined;
      this.atLineStart = true;
      return this.emit(pos, pos + nl, Kind.Newline);
    }
    if (isBlank(ch)) return this.emit(pos, scanWhile(src, pos, isBlank));
    if (this.lineMode === 'asyncMsg' && ch === RBRACE && this.braceDepth > 0) {
      this.lineMode = undefined;
      this.braceDepth--;
      return this.emit(pos, pos + 1, T.RBrace);
    }
    const mode = this.lineMode;
    this.lineMode = undefined;
    return mode === 'titleText'
      ? this.emit(pos, lineEnd(src, pos), T.TitleText)
      : this.emit(pos, asyncTextEnd(src, pos, this.braceDepth), T.AsyncText);
  }

  private stepCode(pos: number, ch: number, lineStart: boolean): number {
    const special =
      this.scanCommentsOrDirectives(pos, ch) ??
      this.scanSpecialPrefixes(pos, ch, lineStart) ??
      this.scanPunctuationOrOps(pos, ch);
    if (special !== undefined) return special;
    if (ch === DQUOTE) return this.emit(pos, scanStringEnd(this.src, pos), T.String);
    if (isDigit(ch)) {
      const tok = numberOrDigitIdent(this.src, pos);
      return this.emit(pos, tok.end, tok.kind);
    }
    if (isIdentStart(ch)) return this.scanWord(pos, lineStart);
    return this.emit(pos, codePointEnd(this.src, pos), Kind.Error);
  }

  private scanCommentsOrDirectives(pos: number, ch: number): number | undefined {
    const { src } = this;
    if (ch === PERCENT && src.charCodeAt(pos + 1) === PERCENT) {
      const dir = this.directiveEnd.get(pos);
      return this.emit(
        pos,
        dir ?? lineEnd(src, pos),
        dir === undefined ? Kind.Comment : Kind.Directive
      );
    }
    if (ch !== SLASH) return undefined;
    const next = src.charCodeAt(pos + 1);
    if (next === SLASH) return this.emit(pos, lineEnd(src, pos), T.ZenComment);
    if (next === STAR) return this.emit(pos, blockCommentEnd(src, pos), Kind.Comment);
    return undefined;
  }

  private scanSpecialPrefixes(pos: number, ch: number, lineStart: boolean): number | undefined {
    if (ch === EQUALS) return this.scanDivider(pos, lineStart);
    if (ch === LT) return this.scanStereotype(pos);
    if (ch === AT) return this.scanAnnotator(pos);
    if (ch === HASH) return this.scanColor(pos);
    if (ch === LBRACKET) return this.scanEmoji(pos);
    return undefined;
  }

  private scanDivider(pos: number, lineStart: boolean): number | undefined {
    if (!lineStart || this.parenDepth > 0 || this.src.charCodeAt(pos + 1) !== EQUALS) {
      return undefined;
    }
    return this.emit(pos, lineEnd(this.src, pos), T.Divider);
  }

  private stereotypeLineEnd = -1;
  private stereotypeClose = -1;
  private scanStereotype(pos: number): number | undefined {
    if (this.src.charCodeAt(pos + 1) !== LT) return undefined;
    // A run of '<' without a matching delimiter must scan the line only once.
    const open = pos + 2;
    if (pos >= this.stereotypeLineEnd) {
      this.stereotypeLineEnd = lineEnd(this.src, pos);
      this.stereotypeClose = pos;
    }
    if (this.stereotypeClose < open) {
      let at = open;
      while (
        at < this.stereotypeLineEnd &&
        !(this.src.charCodeAt(at) === GT && this.src.charCodeAt(at + 1) === GT)
      )
        at++;
      this.stereotypeClose = at;
    }
    if (this.stereotypeClose < this.stereotypeLineEnd && this.stereotypeClose > open)
      return this.emit(pos, this.stereotypeClose + 2, T.Stereotype);
    let next = open;
    while (next < this.stereotypeLineEnd && /\s/.test(this.src.charAt(next))) next++;
    return next === this.stereotypeLineEnd ? this.emit(pos, open, T.Stereotype) : undefined;
  }

  private scanAnnotator(pos: number): number | undefined {
    const next = this.src.charCodeAt(pos + 1);
    if (!isLetter(next) && next !== UNDERSCORE) return undefined;
    const end = scanWhile(this.src, pos + 1, isAnnotatorPart);
    const word = this.src.slice(pos, end).toLowerCase();
    return this.emit(pos, end, WRAPPERS.has(word) ? T.Wrapper : T.Annotator);
  }

  private scanEmoji(pos: number): number | undefined {
    const end = emojiEnd(this.src, pos);
    return end > 0 ? this.emit(pos, end, T.Emoji) : undefined;
  }

  private scanColor(pos: number): number | undefined {
    const end = colorEnd(this.src, pos);
    return end > 0 ? this.emit(pos, end, T.Color) : undefined;
  }

  private scanPunctuationOrOps(pos: number, ch: number): number | undefined {
    const { src } = this;
    const next = src.charCodeAt(pos + 1);
    if (ch === DASH && next === DASH && src.charCodeAt(pos + 2) === GT) {
      return this.emit(pos, pos + 3, T.ReturnArrow);
    }
    if (ch === DASH && next === GT) return this.emit(pos, pos + 2, T.Arrow);
    if (TWO_CHAR_OPS.has(src.slice(pos, pos + 2))) return this.emit(pos, pos + 2, T.Op);
    return this.scanSinglePunctuation(pos, ch);
  }

  private scanSinglePunctuation(pos: number, ch: number): number | undefined {
    const simple = SIMPLE_PUNCTUATION[ch];
    if (simple !== undefined) return this.emit(pos, pos + 1, simple);
    if (ch === LBRACE || ch === RBRACE) return this.emitBrace(pos, ch === LBRACE);
    if (ch === LPAREN || ch === RPAREN) return this.emitParen(pos, ch === LPAREN);
    if (ch === COLON) {
      if (this.parenDepth === 0) this.lineMode = 'asyncMsg';
      return this.emit(pos, pos + 1, T.Colon);
    }
    return undefined;
  }

  private emitBrace(pos: number, open: boolean): number {
    if (open) this.braceDepth++;
    else if (this.braceDepth > 0) this.braceDepth--;
    return this.emit(pos, pos + 1, open ? T.LBrace : T.RBrace);
  }

  private emitParen(pos: number, open: boolean): number {
    if (open) this.parenDepth++;
    else if (this.parenDepth > 0) this.parenDepth--;
    return this.emit(pos, pos + 1, open ? T.LParen : T.RParen);
  }

  private scanWord(pos: number, lineStart: boolean): number {
    const end = identEnd(this.src, pos);
    const word = this.src.slice(pos, end);
    if (this.parenDepth === 0) {
      const special = this.scanLineWord(pos, end, word, lineStart);
      if (special !== undefined) return special;
    }
    return this.emit(pos, end, KEYWORDS[word] ?? T.Ident);
  }

  private scanLineWord(
    pos: number,
    end: number,
    word: string,
    lineStart: boolean
  ): number | undefined {
    if (word === 'accTitle' || word === 'accDescr') {
      const stop = accessibilityEnd(this.src, end, word === 'accDescr');
      return stop > 0
        ? this.emit(pos, stop, word === 'accTitle' ? T.AccTitle : T.AccDescr)
        : undefined;
    }
    if (lineStart && word === 'title' && isTitleLine(this.src, end)) {
      this.lineMode = 'titleText';
      return this.emit(pos, end, T.Title);
    }
    return undefined;
  }
}

/** Lex ZenUML diagram text starting at `from` (typically `pre.bodyStart`). */
export function lex(
  src: string,
  from: number,
  directives: readonly Range[],
  probe?: Probe
): TokenStream {
  return new ZenumlLexer(src, directives, probe).run(from);
}
