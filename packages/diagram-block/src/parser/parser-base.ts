/**
 * The block parser's base: options, direct typed-array token cursor with inline probe hook,
 * monotonic plain-source window for token text, AST-id counters, error reporting and recovery.
 * {@link BlockParser} in `parser.ts` extends this with the grammar rules.
 */
import { DEFAULT_LIMITS } from '@mermaid-js/core/limits';
import type { Limits } from '@mermaid-js/core/limits';
import { cook, firstHole, isSpace, Kind, kindSet, ParseState } from '@mermaid-js/core/parser-kit';
import { bodySourceView, parsePreamble } from '@mermaid-js/shared/parser/preamble';
import { eofNote, STOP } from '@mermaid-js/shared/parser/support';
import type {
  Hole,
  LeanParseOptions,
  LeanParseResult,
  ParseOptions,
  ParseResult,
  Probe,
  Range,
  SourceView,
  TokenStream,
} from '@mermaid-js/core/parser-kit';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';
import type { BlockModel } from '../model.ts';
import type { BlockDocument } from './ast.ts';
import { ModelBuilder } from './builder.ts';
import { lex, rewrite } from './lexer.ts';
import {
  A_LINE_BREAK,
  BLANKS,
  END_OF_TEXT,
  OPEN_ARROW,
  OPEN_DESCRIPTION,
  OPEN_MD_STRING,
  OPEN_STRING,
  openShape,
  quoted,
  STATEMENT,
  unclosedMessage,
  unfinishedEdgeMessage,
  withHint,
} from './messages.ts';
import type { Unclosed } from './messages.ts';
import * as EXPECTED from './expected.ts';
import { esc } from './text.ts';
import { T } from './tokens.ts';

/**
 * The caps, each core's `DEFAULT_LIMITS` value when unset: edges (`maxEdges`), blocks, spaces and
 * composites (`maxNodes`, R-SEC-5) and composite nesting (`maxDepth`).
 */
export interface BlockParseOptions
  extends ParseOptions,
    Partial<Pick<Limits, 'maxEdges' | 'maxNodes' | 'maxDepth'>> {}

export interface BlockLeanParseOptions
  extends LeanParseOptions,
    Pick<ParseOptions, 'preprocessed'>,
    Partial<Pick<Limits, 'maxEdges' | 'maxNodes' | 'maxDepth'>> {
  readonly keepTokens?: never;
  readonly probe?: never;
}

export type BlockAnyParseOptions =
  | BlockParseOptions
  | BlockLeanParseOptions
  | (Omit<ParseOptions, 'lean' | 'keepTokens' | 'probe'> & {
      readonly lean?: boolean;
      readonly astIds?: boolean;
    } & Partial<Pick<Limits, 'maxEdges' | 'maxNodes' | 'maxDepth'>>);

export type BlockParseResult = ParseResult<BlockModel, BlockDocument>;
export type BlockLeanParseResult = LeanParseResult<BlockModel>;

/**
 * Comments, and the text jison matched without returning a token: the quotes around strings,
 * a markdown string's quote and backtick pairs, `]>(` before a block arrow's directions, and
 * `accDescr {` with its `}`.
 */
export const SKIPPED = kindSet(
  Kind.Comment,
  Kind.Directive,
  Kind.Space,
  T.StringStart,
  T.StringEnd,
  T.MdStringStart,
  T.MdStringEnd,
  T.ArrowDirStart,
  T.AccDescrMultiline,
  T.AccDescrMultilineEnd
);

/** Where recovery may resume: a statement start, `end`, or the end of the text. */
const RESUME = kindSet(
  T.NodeId,
  T.Columns,
  T.SpaceBlock,
  T.IdBlock,
  T.Block,
  T.ClassDef,
  T.Class,
  T.Style,
  T.AccTitle,
  T.AccDescr,
  T.AccDescrMultilineValue,
  T.End,
  T.Eof
);

/**
 * What the lexer reads inside a shape, string, block arrow, edge label or `accDescr { … }`: text,
 * directions, quotes, errors (the lexer lexes on in the same state after one).
 */
const INSIDE = kindSet(
  Kind.Error,
  Kind.Comment,
  Kind.Directive,
  Kind.Space,
  T.Str,
  T.MdStr,
  T.Dir,
  T.StringStart,
  T.StringEnd,
  T.MdStringStart,
  T.MdStringEnd,
  T.ArrowDirStart,
  T.LinkLabel,
  T.AccDescrMultilineValue
);

/** Token `j`'s source range, and whether the source there reads as its text. */
export interface TokenSource {
  range: Range;
  exact: boolean;
}

/** Shared parser state, token reading, AST id counters, diagnostics and error recovery. */
export class BlockParserBase {
  protected readonly pre: PreprocessResult;
  /** Its holes are what v12's preprocessing removed (comments, directives, a dropped `;`). */
  protected readonly view: SourceView;
  protected readonly st: ParseState;
  protected readonly lean: boolean;
  protected readonly astIds: boolean;
  protected readonly keepTokens: boolean;
  private readonly skippedDelimiters: boolean;
  protected readonly tokens: TokenStream;
  protected readonly kinds: Uint16Array;
  protected readonly starts: Uint32Array;
  protected readonly ends: Uint32Array;
  protected readonly last: number;
  private readonly hasSkipped: boolean;
  protected pos: number;
  protected curKind: number;
  /** Probe mode only (R-LANG-7). */
  protected readonly probe: Probe | undefined;
  private readonly probeTarget: number;
  protected readonly maxDepth: number;
  protected readonly builder: ModelBuilder;
  /** Repeat mention counters for full-parse AST ids (D448): raw names as keys. */
  private readonly blockMentions = new Map<string, number>();
  private readonly classDefMentions = new Map<string, number>();
  /** Edge counts per `(start, end)`: single `end` string for 1 outgoing edge, else Map. */
  private readonly edgeCounts = new Map<string, string | Map<string, number>>();
  /** Monotonic plain-source window `[plainLo, plainHi)` with no holes, `\r` or `#`. */
  private plainLo = 0;
  private plainHi = 0;
  private nextHole = 0;
  private nextCr = -2;
  private nextHash = -2;
  /** From this token on, the stream holds only what the lexer reads inside a construct. */
  private insideFrom: number | undefined;

  constructor(
    protected readonly src: string,
    options: BlockAnyParseOptions
  ) {
    const lean = options.lean === true;
    const astIds = 'astIds' in options ? options.astIds : undefined;
    const keepTokens = 'keepTokens' in options && options.keepTokens === true;
    const probeOpt = 'probe' in options ? options.probe : undefined;
    this.st = new ParseState({ lean, astIds });
    this.lean = this.st.lean;
    this.astIds = this.st.astIds;
    this.keepTokens = keepTokens;
    const { pre, probe } = parsePreamble(
      src,
      { preprocessed: options.preprocessed, probe: probeOpt },
      this.st,
      EXPECTED.PROBE_FOLLOWS
    );
    this.pre = pre;
    this.probe = probe;
    const view = (this.view = bodySourceView(src, pre));
    const skipDelimiters = this.lean && !probe && !keepTokens;
    this.skippedDelimiters = skipDelimiters;
    const tokens = (this.tokens = lex(src, pre.bodyStart, view, probe, skipDelimiters).tokens);
    this.kinds = tokens.kind;
    this.starts = tokens.start;
    this.ends = tokens.end;
    this.last = tokens.length - 1;
    this.hasSkipped = !skipDelimiters || view.holes.length > 0;
    this.pos = this.firstSignificant();
    this.curKind = this.kinds[this.pos] ?? Kind.EOF;
    this.probeTarget = this.initProbe(probe, tokens);
    this.maxDepth = options.maxDepth ?? DEFAULT_LIMITS.maxDepth;
    this.builder = new ModelBuilder(
      this.st,
      {
        maxNodes: options.maxNodes ?? DEFAULT_LIMITS.maxNodes,
        maxEdges: options.maxEdges ?? DEFAULT_LIMITS.maxEdges,
      },
      this.lean ? (start, end) => this.trimEnd(start, end) : undefined
    );
  }

  private firstSignificant(): number {
    let p = 0;
    if (this.hasSkipped) while (p < this.last && SKIPPED[this.kinds[p]!] === 1) p++;
    return p;
  }

  private initProbe(probe: Probe | undefined, tokens: TokenStream): number {
    if (probe === undefined) return -1;
    probe.trivia(tokens);
    return probe.targetIn(tokens, 0, SKIPPED);
  }

  // ---- tokens -------------------------------------------------------------------------

  protected tested(kinds: number | readonly number[]): void {
    if (this.probe !== undefined && this.pos === this.probeTarget) {
      this.probe.tested(kinds, this.starts[this.pos] ?? 0);
    }
  }

  /** Whether the current token is empty: a text the lexer reads once more at the end. */
  protected emptyToken(): boolean {
    return this.starts[this.pos] === this.ends[this.pos];
  }

  /** Move to the next significant token (stays on EOF). Returns the index moved from. */
  protected next(): number {
    const from = this.pos;
    let i = from + 1;
    const { kinds, last } = this;
    if (this.hasSkipped) while (i < last && SKIPPED[kinds[i]!] === 1) i++;
    this.pos = i < last ? i : last;
    this.curKind = kinds[this.pos] ?? Kind.EOF;
    return from;
  }

  /** Advance the monotonic plain-source window to start at `s`. */
  private advancePlain(s: number): void {
    const { src, view } = this;
    const holes = view.holes;
    let nh = this.nextHole;
    while (nh < holes.length && holes[nh]!.end <= s) nh++;
    this.nextHole = nh;
    let hi = nh < holes.length ? holes[nh]!.start : src.length;
    if (hi <= s) {
      this.plainLo = s;
      this.plainHi = s;
      return;
    }
    if (this.nextCr !== -1 && this.nextCr < s) this.nextCr = src.indexOf('\r', s);
    if (this.nextCr !== -1 && this.nextCr < hi) hi = this.nextCr;
    if (this.nextHash !== -1 && this.nextHash < s) this.nextHash = src.indexOf('#', s);
    if (this.nextHash !== -1 && this.nextHash < hi) hi = this.nextHash;
    this.plainLo = s;
    this.plainHi = hi;
  }

  /** A token's text as v12's parser read it (`Lexed.text`). */
  protected raw(j = this.pos): string {
    const k = this.kinds[j] ?? 0;
    if (k === T.BlockArrowEnd) return ']>';
    const s = this.starts[j] ?? 0;
    const e = this.ends[j] ?? 0;
    let text: string;
    if (!this.view.mask) {
      if (s >= this.plainHi) this.advancePlain(s);
      text =
        s >= this.plainLo && e <= this.plainHi
          ? this.src.slice(s, e)
          : cook(this.src, s, e, this.view);
    } else {
      text = cook(this.src, s, e, this.view);
    }
    if (k === T.Columns || k === T.SpaceBlock || k === T.Size || k === T.Dir) {
      return rewrite(k, text);
    }
    return text;
  }

  protected range(j: number): Range {
    return { start: this.starts[j] ?? 0, end: this.ends[j] ?? 0 };
  }

  protected curRange(): Range {
    return { start: this.starts[this.pos] ?? 0, end: this.ends[this.pos] ?? 0 };
  }

  /** Token `j`'s range, and whether the source there is `text` (so offsets into it map 1:1). */
  protected sourceOf(j: number, text: string): TokenSource {
    const range = this.range(j);
    return { range, exact: this.src.slice(range.start, range.end) === text };
  }

  /** The source range of `length` characters at `from` in a token's text, else the token's. */
  protected static rangeIn(s: TokenSource, from: number, length: number): Range {
    if (!s.exact) return s.range;
    return { start: s.range.start + from, end: s.range.start + from + length };
  }

  /**
   * Where token `j` ends without the blanks, comments and directives at its end (`end`, a link
   * and a block arrow's `)` take the blanks after them, line breaks too).
   */
  protected tightEnd(j: number): number {
    return this.trimEnd(this.starts[j] ?? 0, this.ends[j] ?? 0);
  }

  /** Trim trailing blanks and non-drop holes from `[start, end)`. */
  protected trimEnd(start: number, end: number): number {
    let e = end;
    const { src } = this;
    const hasHoles = this.view.holes.length > 0;
    while (e > start) {
      if (isSpace(src.charCodeAt(e - 1))) {
        e--;
        continue;
      }
      if (!hasHoles) break;
      const hole = this.holeAt(e - 1);
      if (!hole || hole.kind === 'drop') break;
      e = hole.start;
    }
    return e;
  }

  /** The removed span holding source offset `at`, if any. */
  private holeAt(at: number): Hole | undefined {
    const h = this.view.holes[firstHole(this.view, at)];
    return h && h.start <= at ? h : undefined;
  }

  /** `text` trimmed, and where it starts in `text`. */
  protected static trimmed(text: string): [value: string, at: number] {
    const value = text.trim();
    return [value, value === '' ? 0 : text.indexOf(value)];
  }

  // ---- semantic AST id counters -------------------------------------------------------

  /** AST id of a 2nd+ mention of `name`, reusing its first mention's escaped `firstAst`. */
  protected nextBlockMention(name: string, firstAst: string): string {
    const n = (this.blockMentions.get(name) ?? 1) + 1;
    this.blockMentions.set(name, n);
    return `${firstAst}@${n}`;
  }

  /** AST id and 1-based ordinal of a `classDef` statement for `name`. */
  protected nextClassDefId(name: string): { id: string; n: number } {
    const n = (this.classDefMentions.get(name) ?? 0) + 1;
    this.classDefMentions.set(name, n);
    const base = `classDef:${esc(name)}`;
    return { id: n === 1 ? base : `${base}@${n}`, n };
  }

  /** 1-based ordinal of an edge among those from `start` to `end`. */
  protected countEdge(start: string, end: string): number {
    const entry = this.edgeCounts.get(start);
    if (entry === undefined) {
      this.edgeCounts.set(start, end);
      return 1;
    }
    if (typeof entry === 'string') {
      const m = new Map<string, number>();
      if (entry === end) {
        m.set(end, 2);
        this.edgeCounts.set(start, m);
        return 2;
      }
      m.set(entry, 1);
      m.set(end, 1);
      this.edgeCounts.set(start, m);
      return 1;
    }
    const n = (entry.get(end) ?? 0) + 1;
    entry.set(end, n);
    return n;
  }

  // ---- errors and recovery ------------------------------------------------------------

  /** How an error message names token `j`. */
  private found(j: number): string {
    const k = this.kinds[j] ?? Kind.EOF;
    if (k === Kind.EOF || k === T.Eof) return END_OF_TEXT;
    const text = this.src.slice(this.starts[j] ?? 0, this.ends[j] ?? 0);
    const t = text.trim();
    if (t === '') return /[\n\r\u2028\u2029]/.test(text) ? A_LINE_BREAK : BLANKS;
    return quoted(t);
  }

  /** Report what was found where `names` were expected, then stop the statement. */
  protected fail(names: string[], hint?: string): never {
    if (this.endedInside(this.pos)) this.endsOpen(names);
    const d = this.st.diagnostics.unexpected(
      'UNEXPECTED',
      this.curRange(),
      names,
      this.found(this.pos)
    );
    if (hint) d.message = withHint(d.message, hint);
    throw STOP;
  }

  /**
   * Whether the text ends inside a shape, string, block arrow or edge label from token `j` on:
   * nothing follows but what the lexer read in there (errors, text, directions, quotes), and no
   * `EOF` (jison's lexer returns none outside INITIAL). The tail is found once.
   */
  private endedInside(j: number): boolean {
    if (this.insideFrom === undefined) {
      const { kinds } = this;
      let i = this.last;
      while (i > 0 && INSIDE[kinds[i - 1] ?? 0] === 1) i--;
      this.insideFrom = i;
    }
    return j >= this.insideFrom;
  }

  /** Report an unclosed non-quote opener at token `j` of `tokens`, if `k` is one. */
  private reportOpener(tokens: TokenStream, k: number, j: number): void {
    if (k === T.NodeDStart) this.unclosed(tokens, openShape(this.tokenText(tokens, j)), j);
    if (k === T.BlockArrowStart) this.unclosed(tokens, OPEN_ARROW, j);
    if (k === T.AccDescrMultiline) this.unclosed(tokens, OPEN_DESCRIPTION, j);
    if (k === T.StartLink) {
      const at = { start: tokens.start[j] ?? 0, end: tokens.end[j] ?? 0 };
      const message = unfinishedEdgeMessage(this.tokenText(tokens, j).trim());
      this.st.diagnostics.error('UNCLOSED_LABEL', message, at, eofNote(this.src));
      throw STOP;
    }
  }

  /**
   * The text ended inside a shape, a string, a block arrow, an edge label, an accessible title
   * or description or a `classDef`, `class` or `style` line (jison's lexer returned no `EOF`
   * there): report what was left open, the innermost opener without its closer; else that `names`
   * were expected at the end.
   * Lean parses omit delimiter tokens on the happy path and re-lex with delimiters here so
   * direct lean callers receive the exact same unclosed-construct diagnostic.
   */
  protected endsOpen(names: string[]): never {
    const tokens = this.skippedDelimiters
      ? lex(this.src, this.pre.bodyStart, this.view, undefined, false).tokens
      : this.tokens;
    const kinds = tokens.kind;
    let closed = 0;
    // The last token is the stream's end.
    for (let j = tokens.length - 2; j >= 0; j--) {
      const k = kinds[j] ?? 0;
      const next = this.checkOpenString(tokens, k, j, closed);
      if (next !== undefined) {
        closed = next;
        continue;
      }
      this.reportOpener(tokens, k, j);
      if (!INSIDE[k]) break;
    }
    const at = { start: this.src.length, end: this.src.length };
    this.st.diagnostics.unexpected('UNEXPECTED', at, names, END_OF_TEXT);
    throw STOP;
  }

  private checkOpenString(
    tokens: TokenStream,
    k: number,
    j: number,
    closed: number
  ): number | undefined {
    if (k === T.StringEnd || k === T.MdStringEnd) return closed + 1;
    if (k !== T.StringStart && k !== T.MdStringStart && k !== T.LinkLabel) return undefined;
    if (closed === 0)
      this.unclosed(tokens, k === T.MdStringStart ? OPEN_MD_STRING : OPEN_STRING, j);
    return closed - 1;
  }

  private tokenText(tokens: TokenStream, j: number): string {
    return tokens === this.tokens
      ? this.raw(j)
      : rewrite(
          tokens.kind[j] ?? 0,
          cook(this.src, tokens.start[j] ?? 0, tokens.end[j] ?? 0, this.view)
        );
  }

  private unclosed(tokens: TokenStream, what: Unclosed, j: number): never {
    const at = { start: tokens.start[j] ?? 0, end: tokens.end[j] ?? 0 };
    this.st.diagnostics.error(what.code, unclosedMessage(what), at, eofNote(this.src));
    throw STOP;
  }

  /**
   * Skip to the next statement after an error (R-PARSE-4): the first statement start, `end` or
   * end of the text on a later line than the error (line breaks separate nothing in block, but
   * an author writes one statement a line).
   */
  protected recover(from: number): void {
    const { src } = this;
    this.probe?.freeze();
    const nl = /[\n\r\u2028\u2029]/g;
    nl.lastIndex = from;
    const lineEnd = nl.exec(src)?.index ?? src.length;
    while (this.curKind !== Kind.EOF) {
      if (
        this.curKind === T.Eof ||
        ((this.starts[this.pos] ?? 0) > lineEnd && RESUME[this.curKind] === 1 && !this.emptyToken())
      )
        return;
      this.next();
    }
  }

  /** Run `endsOpen` with recovery when EOF arrives without `T.Eof`. */
  protected recoverEndsOpen(): void {
    const from = this.starts[this.pos] ?? 0;
    try {
      this.endsOpen(STATEMENT);
    } catch (error) {
      if (error !== STOP) throw error;
      this.recover(Math.max(from, this.lastError()));
    }
  }

  /** Where the last error starts (recovery skips its line). */
  protected lastError(): number {
    const list = this.st.diagnostics.list;
    for (let k = list.length - 1; k >= 0; k--) {
      const d = list[k];
      if (d?.severity === 'error') return d.range.start;
    }
    return 0;
  }
}
