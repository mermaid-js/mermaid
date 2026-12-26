/**
 * TreeView lexer: the token rules of v12's Chevrotain lexer (`@mermaid-js/parser@2.0.1`, built
 * from `treeView.langium` and its token builder), in its order (parser-method §1, D213):
 *
 *   `treeView-beta` (longer alternative BARE_NAME), ACC_DESCR, ACC_TITLE, TITLE,
 *   CLASS_ANNOTATION, ICON_ANNOTATION, DESC_ANNOTATION, INDENTATION, QUOTED_NAME,
 *   WS (skipped, never reached), ML_COMMENT (hidden), NL (skipped), BARE_NAME.
 *
 * Chevrotain facts it reproduces: the first rule in order wins, except that the keyword gives
 * way to a longer bare name (`treeView-beta   ` and `treeView-beta %% c` are bare names).
 * INDENTATION is not tied to line starts: every blank run that no annotation or accessibility
 * rule takes is one, and line breaks are skipped in v12, so `"q x" trailing` is two names and
 * an annotation may sit on the next line. Here line breaks are `Kind.Newline` tokens for the
 * parser's diagnostics. `\s` is JS's; `[^\n\r]` stops at LF and CR only. Where no rule matches
 * it writes one `Error` token over the characters up to the next offset where one does, as
 * Chevrotain skips them.
 *
 * It lexes the text v12 lexed (pitfall 1): the source view ({@link sourceView}) cuts the comment
 * lines, directives and dropped `;` v12 removed and marks the tag quotes it turned into `'`;
 * then v12's box-drawing pass ({@link boxDrawing}) rewrites pasted `tree(1)` output. Every token
 * maps back to its range in the source, which is never rewritten: a rewritten line's indent to
 * its box prefix. v12 turned CRLF and CR into LF; here each is one line break.
 *
 * Every scan is linear in the text (R-PARSE-7, pitfall 5). v12's BARE_NAME looks ahead at
 * every character, rescanning each blank run once per blank (quadratic on long runs); here the
 * lookahead runs once per blank run. One `}` search serves every unclosed `accDescr {` before
 * what it found; a failed quote scan means no quote of its kind is left.
 */
// cspell:words accdescr acctitle
import {
  APOSTROPHE,
  COLON,
  cook,
  DASH,
  DQUOTE,
  HASH,
  isBlank,
  isLetter,
  isSpace,
  isWord,
  Kind,
  lineEnd,
  localOffset,
  newlineAt,
  PERCENT,
  RPAREN,
  scanWhile,
  UNDERSCORE,
} from '@mermaid-js/core/parser-kit';
import { dropAt, tagQuotes } from '@mermaid-js/shared/parser/drop';
import { isBreak, RuleLexer } from '@mermaid-js/shared/parser/rule';
import type { RuleLexerOptions } from '@mermaid-js/shared/parser/rule';
import type { SourceView, TokenStream } from '@mermaid-js/core/parser-kit';
import { ampEntities } from '@mermaid-js/core/parser-kit/support';
import { boxDrawing } from './box.ts';
import type { BoxPass, BoxRewrite } from './box.ts';
import { grow } from './text.ts';
import { HEADER, HEADER_BETA, T, TREEVIEW_TRIVIA } from './tokens.ts';

const ICON = 'icon(';

/** The shared terminals' kinds. The leading blanks are trimmed before the box pass. */
const OPTIONS: RuleLexerOptions = {
  accDescr: T.AccDescr,
  accTitle: T.AccTitle,
  title: T.Title,
  trivia: TREEVIEW_TRIVIA,
  charsPerToken: 4,
  trim: false,
};
/** `[A-Za-z_]`. */
const isNameStart = (c: number) => isLetter(c) || c === UNDERSCORE;
/** `[\w-]`. */
const isNameChar = (c: number) => isWord(c) || c === DASH;

/** One lex of a treeView body. */
export interface TreeViewLex {
  /** The tokens, with source ranges, ending with `EOF`. */
  tokens: TokenStream;
  /** What v12's box-drawing pass did to the text (nothing, a rewrite, or an error). */
  box: BoxPass;
  /**
   * Token `j`'s text as v12's lexer read it: CRLF and CR as LF, removed spans cut out, tag
   * quotes as `'`, entities decoded to `&name;` as v12's renderer did, and on a rewritten line
   * the rewrite's text (tabs as four spaces, the new indent).
   */
  text(j: number): string;
  /** The text v12's lexer read before token `j`, as {@link text} gives it. */
  before(j: number): string;
  /**
   * The source offset of offset `v` of the text given to the box pass (the view's text): where
   * a box error's line is in the source.
   */
  source(v: number): number;
}

/**
 * Lex the treeView body `src[from…]`. `view` comes from {@link sourceView} (default options:
 * v12's treeView ran every shared rewrite). When v12's box-drawing pass would have thrown,
 * {@link TreeViewLex.box} holds its errors and the text is lexed as rewritten with the rejected
 * lines dropped, so the parser still reads the other lines (v12 lexed nothing).
 */
export function lex(src: string, from: number, view: SourceView): TreeViewLex {
  const viewText = view.mask ? tagQuotes(view) : view.text;
  let p = localOffset(view, from);
  // v12 trimmed leading blanks (after removing comment lines) before its parser ran.
  while (p < viewText.length && isSpace(viewText.charCodeAt(p))) p++;
  return new TreeViewLexer(src, from, view, boxDrawing(viewText, p), viewText, p).lexed();
}

/** One lex. Offsets are into the lexed text; {@link emit} maps them to the source. */
class TreeViewLexer extends RuleLexer {
  private readonly rewrite: BoxRewrite | undefined;
  /** Each token's start and end in the lexed text, -1 for a removed span. */
  private starts: Int32Array;
  private ends: Int32Array;
  private count = 0;

  /**
   * @param viewText - The view's text, tag quotes turned.
   * @param p - Where the body starts in `viewText`, after its leading blanks.
   */
  constructor(
    src: string,
    private readonly from: number,
    private readonly view: SourceView,
    private readonly box: BoxPass,
    viewText: string,
    p: number
  ) {
    // After a box error: the rewrite with the rejected lines dropped (v12 lexed nothing).
    const rewrite = box.kind === 'none' ? undefined : box.rewrite;
    // The base lexes the rewrite (without the line break it appends again) in place of the view's text.
    const text = rewrite ? rewrite.text.slice(0, -1) : viewText;
    super(src, from, { ...view, text, mask: undefined }, OPTIONS);
    this.rewrite = rewrite;
    this.p = rewrite ? 0 : p;
    // About one token per four characters of treeView text.
    const capacity = ((this.len - this.p) >> 2) + 8;
    this.starts = new Int32Array(capacity);
    this.ends = new Int32Array(capacity);
  }

  lexed(): TreeViewLex {
    this.lexAll();
    const tokens = this.w.finish(this.src);
    this.record(-1, -1);
    const { src, view, rewrite, starts, ends, len } = this;
    const fromRewrite = (r: BoxRewrite, s: number, e: number) =>
      ampEntities(r.text.slice(s, Math.min(e, len)));
    return {
      tokens,
      box: this.box,
      text: (j) => {
        const s = starts[j] ?? -1;
        if (rewrite && s >= 0) return fromRewrite(rewrite, s, ends[j] ?? s);
        return cook(src, tokens.start[j] ?? 0, tokens.end[j] ?? 0, view);
      },
      before: (j) => {
        if (rewrite) return fromRewrite(rewrite, 0, Math.max(0, starts[j] ?? 0));
        return cook(src, this.from, tokens.start[j] ?? 0, view).trimStart();
      },
      source: (v) => (this.offsets ? this.offsets.source(v) : v),
    };
  }

  /** The end of the rule that matches at `p` (its kind in {@link kind}), or -1. */
  protected scan(p: number): number {
    const { text } = this;
    const c = text.charCodeAt(p);
    const header = this.matchHeader(p);
    if (header >= 0) return header;
    const blank = isBlank(c);
    const q = blank ? this.blanks(p) : p;
    let e = this.accessibilityAt(q);
    if (e < 0 && blank) e = this.annotation(q);
    if (e < 0 && blank) e = this.match(T.Indentation, q);
    if (e < 0 && (c === DQUOTE || c === APOSTROPHE)) e = this.quoted(p, c);
    if (e < 0 && c === PERCENT && text.charCodeAt(p + 1) === PERCENT) {
      e = this.match(Kind.Comment, lineEnd(this.text, p + 2));
    }
    if (e < 0 && isBreak(c)) e = this.match(Kind.Newline, p + newlineAt(text, p));
    if (e < 0) {
      const bare = this.bareName(p);
      if (bare > p) e = this.match(T.BareName, bare);
    }
    return e;
  }

  /**
   * `treeView-beta(?:(?=%%)|(?!\S))` anywhere, or bare `treeView(?:(?=%%)|(?!\S))` at the
   * diagram start only (D946), each giving way to a longer bare name.
   */
  private matchHeader(p: number): number {
    const { text } = this;
    let word: string | undefined;
    if (text.startsWith(HEADER_BETA, p)) word = HEADER_BETA;
    else if (!this.seenToken && text.startsWith(HEADER, p)) word = HEADER;
    if (word === undefined) return -1;
    const e = p + word.length;
    const d = text.charCodeAt(e);
    if (e >= this.n || isSpace(d) || (d === PERCENT && text.charCodeAt(e + 1) === PERCENT)) {
      const bare = this.bareName(p);
      return bare > e ? this.match(T.BareName, bare) : this.match(T.TreeViewBeta, e);
    }
    return -1;
  }

  // --- Rules --------------------------------------------------------------------------------

  /**
   * CLASS_ANNOTATION, ICON_ANNOTATION and DESC_ANNOTATION at `q`, the end of the blank run
   * before it: `:::[ \t]*[A-Za-z_][\w-]*`, `icon\([\w-]*(?::[\w-]+)?\)`, `##[^\n\r]*`.
   */
  private annotation(q: number): number {
    const { text } = this;
    const c = text.charCodeAt(q);
    if (c === COLON && text.startsWith(':::', q)) {
      const r = this.blanks(q + 3);
      if (!isNameStart(text.charCodeAt(r))) return -1;
      return this.match(T.ClassAnnotation, this.nameChars(r + 1));
    }
    if (text.startsWith(ICON, q)) {
      let r = this.nameChars(q + ICON.length);
      if (text.charCodeAt(r) === COLON) {
        const s = this.nameChars(r + 1);
        if (s > r + 1) r = s;
      }
      return text.charCodeAt(r) === RPAREN ? this.match(T.IconAnnotation, r + 1) : -1;
    }
    if (c === HASH && text.charCodeAt(q + 1) === HASH) {
      return this.match(T.DescAnnotation, lineEnd(this.text, q + 2));
    }
    return -1;
  }

  /** QUOTED_NAME: `"[^"]*"` or `'[^']*'`; a failed scan leaves no quote of its kind after. */
  private quoted(p: number, quote: number): number {
    const close = this.text.indexOf(String.fromCharCode(quote), p + 1);
    return close < 0 ? -1 : this.match(T.QuotedName, close + 1);
  }

  /**
   * BARE_NAME's end from `p`, or `p` when none starts there:
   * `(?!:::|icon\(|##)[^ \t\n\r"'](?:(?![ \t]+:::[ \t]*[A-Za-z_]|[ \t]+icon\(|[ \t]+##)[^\n\r])*`.
   * The lookahead holds at every blank of a run or at none (it reads past the whole run), so it
   * is checked once per run.
   */
  private bareName(p: number): number {
    const { text, n } = this;
    const c = text.charCodeAt(p);
    if (p >= this.len || isBlank(c) || isBreak(c) || c === DQUOTE || c === APOSTROPHE) return p;
    if (this.annotationAt(p)) return p;
    let j = p + 1;
    while (j < n) {
      const d = text.charCodeAt(j);
      if (isBreak(d)) break;
      if (isBlank(d)) {
        const k = this.blanks(j);
        if (this.annotationAt(k, true)) break;
        j = k;
        continue;
      }
      j++;
    }
    return j;
  }

  /**
   * Whether an annotation starts at `k`: `:::`, `icon(` or `##`; after a blank run (`run`)
   * the `:::` needs `[ \t]*[A-Za-z_]` after it.
   */
  private annotationAt(k: number, run = false): boolean {
    const { text } = this;
    const c = text.charCodeAt(k);
    if (c === COLON && text.startsWith(':::', k)) {
      return !run || isNameStart(text.charCodeAt(this.blanks(k + 3)));
    }
    if (c === HASH) return text.charCodeAt(k + 1) === HASH;
    return text.startsWith(ICON, k);
  }

  // --- Scans --------------------------------------------------------------------------------

  /** The end of the run of `[\w-]` from `q`. */
  private nameChars(q: number): number {
    return scanWhile(this.text, q, isNameChar);
  }

  // --- Offsets and output -------------------------------------------------------------------

  /** Source offset of the first source character `text[i]` stands for. */
  private sourceStart(i: number): number {
    if (i >= this.len) return this.src.length;
    const v = this.rewrite ? (this.rewrite.first[i] ?? 0) : i;
    return this.offsets ? this.offsets.source(v) : v;
  }

  /** Source offset of the last source character `text[i]` stands for. */
  private sourceLast(i: number): number {
    const v = this.rewrite ? (this.rewrite.last[i] ?? 0) : i;
    return this.offsets ? this.offsets.source(v) : v;
  }

  /** Write the removed spans that start before `at` (a source offset) as trivia. */
  protected override trivia(at: number): void {
    const hs = this.holes;
    for (let h = hs[this.hole]; h && h.start < at; h = hs[++this.hole]) {
      if (h.kind === 'comment') this.push(Kind.Comment, h.start, h.end, -1, -1);
      else if (h.kind === 'directive') this.push(Kind.Directive, h.start, h.end, -1, -1);
    }
  }

  /** Write the token `text[s, e)` with its source range. */
  protected override emit(kind: number, s: number, e: number): void {
    const a = this.sourceStart(s);
    const last = Math.min(e, this.len);
    let b = last > s ? this.sourceLast(last - 1) + 1 : a;
    if (b < a) b = a;
    if (this.holes.length > 0) {
      this.trivia(a);
      if (b > a) b = dropAt(this.holes, this.hole, b);
    }
    this.push(kind, a, b, s, e);
  }

  private push(kind: number, a: number, b: number, s: number, e: number): void {
    this.w.push(kind, a, b);
    this.record(s, e);
  }

  /** Keep a token's start and end in {@link text} (-1 for a removed span). */
  private record(s: number, e: number): void {
    if (this.count === this.starts.length) {
      [this.starts, this.ends] = grow(this.starts, this.ends, this.count * 2 + 8);
    }
    this.starts[this.count] = s;
    this.ends[this.count] = e;
    this.count++;
  }
}
