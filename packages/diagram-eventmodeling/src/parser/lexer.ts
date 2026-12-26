/**
 * Event modeling lexer: the token rules of v12's Chevrotain lexer (`@mermaid-js/parser@2.0.1`,
 * built from `event-modeling.langium`, which does not import `common.langium`), in its order, as
 * dumped from the 2.0.1 runtime (parser-method Ãƒâ€šÃ‚Â§1, D213):
 *
 *   the keywords, longest first (`eventmodeling` ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ `rf`, with `->>`, `[[`, `]]`, the backtick and `.`
 *   among them), EM_ID, EM_FID, EM_DATA_INLINE, EM_DATA_BLOCK, EM_ACC_DESCR, EM_ACC_TITLE,
 *   EM_TITLE, EM_WS (skipped), EM_YAML, EM_DIRECTIVE, EM_SINGLE_LINE_COMMENT, EM_ML_COMMENT,
 *   EM_SL_COMMENT (hidden).
 *
 * Chevrotain facts it reproduces: the first rule in order wins, except that every word keyword
 * has EM_ID as its longer alternative, so a word is a keyword only as a whole `[_a-zA-Z]\w*`
 * run (`tf01`, `evtA` are names) and a keyword can never be a name. `eventmodeling` is a keyword
 * only before `%%`, a `\s` character or the end (`eventmodeling-beta` is the name
 * `eventmodeling`, then an error). EM_ID comes before the title and accessibility rules, so they
 * match only where blanks start them: `title` after a line break (which EM_WS takes, with the
 * blanks after it) is a name, `title` after a blank on its line is EM_TITLE, which takes
 * `title` alone before any other character (`a titleBar` is `a`, ` title`, `Bar`). Blanks
 * before `%%`, `/*` and `//` are EM_WS's, so those images never start with blanks. #8653
 * replaces the two data rules ahead of the oracle bump: braced inline data balances nested
 * groups (two inner levels at most), quotes inside braces are indivisible when they close
 * without a `{`, and standalone quoted data ends at its closing quote, taking valid braced
 * groups as units. A data block balances the same way and its outer `}` is the first
 * non-blank character of its line. LF and CR end inline data; U+2028 and U+2029 are ordinary
 * characters in its negated classes. `\s` is JS's; `\w` is ASCII. Where no rule matches it writes
 * one `Error` token over the characters up to the next offset where one does, as Chevrotain
 * skips them.
 *
 * Like treemap's and wardley's lexers it lexes the text v12 lexed (pitfall 1): the source view
 * (`eventModelingView`) cuts the directives v12 removed (v12 kept the comment lines for this
 * type, which lex as EM_SINGLE_LINE_COMMENT), and marks the tag quotes it turned into `'`; every token maps back to its range in the source, which is never
 * rewritten, and each removed span is a trivia token in source order. v12 turned CRLF and CR
 * into LF; here a CRLF is one line break and a lone CR is one, as LF would be.
 *
 * Every scan is linear in the text (R-PARSE-7, pitfall 5). Braced groups are memoized by
 * start and nesting depth, so overlapping data scans do not recurse over the same group twice;
 * comment and line-end searches serve every later start before what they found.
 */
// cspell:words accdescr acctitle eventmodeling
import {
  APOSTROPHE,
  BACKSLASH,
  BACKTICK,
  CR,
  DASH,
  DOT,
  DQUOTE,
  isBlank,
  isDigit,
  isLetter,
  isLineEnd,
  isSpace,
  isWord,
  Kind,
  LBRACE,
  LBRACKET,
  LF,
  PERCENT,
  RBRACE,
  RBRACKET,
  SLASH,
  STAR,
  UNDERSCORE,
} from '@mermaid-js/core/parser-kit';
import { RuleLexer, SKIP, UNSET } from '@mermaid-js/shared/parser/rule';
import type { RuleLexerOptions } from '@mermaid-js/shared/parser/rule';
import type { SourceView, TokenStream } from '@mermaid-js/core/parser-kit';
import { KEYWORDS, T } from './tokens.ts';

const HEADER = 'eventmodeling';
/** Braced data nests to two inner levels, as #8653's terminal regexes cap it. */
const MAX_DATA_NESTING = 3;

/** A first-match search memo: the search from `from` found `at` (-1: none). */
interface Found {
  from: number;
  at: number;
}

/** The shared terminals' kinds, and about how many characters one token takes. */
const OPTIONS: RuleLexerOptions = {
  accDescr: T.AccDescr,
  accTitle: T.AccTitle,
  title: T.Title,
  yaml: T.Yaml,
  charsPerToken: 4,
  // v12 lexed `withComments`, which it never trimmed: EM_WS takes leading blanks.
  trim: false,
};

/**
 * Lex the event modeling body `src[fromÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦]`. `view` comes from `eventModelingView` (core's
 * view with the comment lines kept).
 */
export function lex(src: string, from: number, view: SourceView): TokenStream {
  return new EventModelingLexer(src, from, view, OPTIONS).run();
}

/** One lex. Offsets are into {@link text}; {@link emit} maps them to the source. */
class EventModelingLexer extends RuleLexer {
  // Memos that keep failed or repeated scans linear.
  /** Inline data's lines end only at LF or CR: its regex classes take U+2028 and U+2029. */
  private readonly dataLineEnds: Found = { from: -1, at: UNSET };
  /** Braced group ends by start and depth (`start * 4 + depth`), inline and block. */
  private readonly inlineBraces = new Map<number, number>();
  private readonly blockBraces = new Map<number, number>();
  private readonly failedInline = new Set<number>();
  /** Quoted unit ends by start and multiline bit (`start * 2 + mode`), avoiding O(nÃƒâ€šÃ‚Â²) `\"` rescans. */
  private readonly quotedEnds = new Map<number, number>();
  private readonly commentEnds: Found = { from: -1, at: UNSET };

  /** The end of the rule that matches at `p` (its kind in {@link kind}), or -1. */
  protected scan(p: number): number {
    const c = this.text.charCodeAt(p);
    if (isLetter(c) || c === UNDERSCORE) return this.word(p);
    const e = this.symbol(p, c);
    if (e !== UNSET) return e;
    if (isSpace(c)) {
      const t = isBlank(c) ? this.accessibility(p) : -1;
      return t >= 0 ? t : this.match(SKIP, this.spaces(p));
    }
    return this.hidden(p, c);
  }

  /**
   * The keywords that are symbols, EM_FID and the data rules, at `p` (`c`): the end, -1 when the
   * character starts one of them and none matches, or {@link UNSET} when it starts none.
   */
  private symbol(p: number, c: number): number {
    const { text } = this;
    if (c === DASH) {
      return text.startsWith('->>', p) ? this.match(T.Arrow, p + 3) : this.yaml(p);
    }
    if (c === LBRACKET || c === RBRACKET) {
      if (text.charCodeAt(p + 1) !== c) return -1;
      return this.match(c === LBRACKET ? T.OpenRef : T.CloseRef, p + 2);
    }
    if (c === BACKTICK) return this.match(T.Backtick, p + 1);
    if (c === DOT) return this.match(T.Dot, p + 1);
    if (isDigit(c)) return this.frameId(p);
    return this.dataSymbol(p, c);
  }

  private frameId(p: number): number {
    const { text } = this;
    let j = p + 1;
    while (j < p + 3 && isDigit(text.charCodeAt(j))) j++;
    return this.match(T.FrameId, j);
  }

  private dataSymbol(p: number, c: number): number {
    if (c === LBRACE) {
      const block = this.block(p);
      return block >= 0 ? block : this.inline(p);
    }
    return c === DQUOTE || c === APOSTROPHE ? this.inline(p) : UNSET;
  }

  /** The hidden rules after EM_WS: EM_YAML is {@link symbol}'s, then `%%` and `/` comments. */
  private hidden(p: number, c: number): number {
    const d = this.text.charCodeAt(p + 1);
    if (c === PERCENT && d === PERCENT) {
      const e = this.directive(p);
      return e >= 0 ? e : this.match(Kind.Comment, this.lineEnd(p + 2));
    }
    if (c !== SLASH) return -1;
    if (d === STAR) return this.blockComment(p);
    return d === SLASH ? this.match(T.LineComment, this.lineEnd(p + 2)) : -1;
  }

  // --- Rules --------------------------------------------------------------------------------

  /**
   * A word run from a letter or `_`: the keyword it equals, else EM_ID (every keyword's longer
   * alternative). `eventmodeling` needs `(?:(?=%%)|(?!\S))` after it.
   */
  private word(p: number): number {
    const { text } = this;
    let j = p + 1;
    while (isWord(text.charCodeAt(j))) j++;
    const word = text.slice(p, j);
    if (word === HEADER) {
      const c = text.charCodeAt(j);
      const ok = j >= this.n || isSpace(c) || (c === PERCENT && text.charCodeAt(j + 1) === PERCENT);
      return this.match(ok ? T.Header : T.Id, j);
    }
    return this.match(KEYWORDS.get(word) ?? T.Id, j);
  }

  /**
   * EM_DATA_INLINE: balanced braced data, or a quoted value, on one line. Quotes inside
   * braces are indivisible when they close, and a valid braced group inside a quoted value
   * hides its quotes (#8653).
   */
  private inline(p: number): number {
    const c = this.text.charCodeAt(p);
    if (c === LBRACE) {
      const end = this.bracedInline(p, 1);
      return end < 0 ? -1 : this.match(T.DataInline, end);
    }
    return this.quotedInline(p, c);
  }

  /** A quoted inline value from its opening quote `q`, or -1. */
  private quotedInline(p: number, q: number): number {
    const end = this.dataLineEndOf(p + 1);
    // A failed suffix stays failed for the same delimiter, including after an escaped quote.
    const visited: number[] = [];
    let j = p + 1;
    while (j < end) {
      const c = this.text.charCodeAt(j);
      if (c === q) return this.match(T.DataInline, j + 1);
      const key = j * 2 + Number(q === DQUOTE);
      if (this.failedInline.has(key)) break;
      visited.push(key);
      j = this.quotedStep(j, c, end);
      if (j < 0) break;
    }
    for (const key of visited) this.failedInline.add(key);
    return -1;
  }

  private quotedStep(j: number, c: number, end: number): number {
    if (c === BACKSLASH) return this.afterEscape(j, end);
    if (c !== LBRACE) return j + 1;
    const group = this.bracedInline(j, 1);
    return group >= 0 ? group : j + 1;
  }

  private afterEscape(j: number, end: number): number {
    return j + 1 >= end || isLineEnd(this.text.charCodeAt(j + 1)) ? -1 : j + 2;
  }

  /**
   * The end of the balanced braced group at `p` (`depth` is its nesting level), before the
   * line end, or -1. Nested groups are memoized and skipped whole, so overlapping scans stay
   * linear. A quote closes as a unit only when it has no `{`; otherwise it is a literal.
   */
  private bracedInline(p: number, depth: number): number {
    const key = p * 4 + depth;
    const cached = this.inlineBraces.get(key);
    if (cached !== undefined) return cached;
    const end = this.dataLineEndOf(p + 1);
    let out = -1;
    let j = p + 1;
    while (j < end) {
      const c = this.text.charCodeAt(j);
      if (c === RBRACE) {
        out = j + 1;
        break;
      }
      const next = this.inlineUnit(j, depth);
      if (next < 0) break;
      j = next;
    }
    this.inlineBraces.set(key, out);
    return out;
  }

  /** The next offset after one inline-data unit at `p`, or -1 when its group is unclosed. */
  private inlineUnit(p: number, depth: number): number {
    const c = this.text.charCodeAt(p);
    if (c === DQUOTE || c === APOSTROPHE) {
      const quoted = this.quotedUnit(p, c, false);
      return quoted >= 0 ? quoted : p + 1;
    }
    if (c !== LBRACE) return p + 1;
    return depth >= MAX_DATA_NESTING ? -1 : this.bracedInline(p, depth + 1);
  }

  /**
   * A quoted unit inside braced data: the first unescaped matching quote, unless a `{` or a
   * line end it may not cross comes first. Block data's quoted units may span lines.
   */
  private quotedUnit(p: number, q: number, multiline: boolean): number {
    const mode = multiline ? 1 : 0;
    const key = p * 2 + mode;
    const cached = this.quotedEnds.get(key);
    if (cached !== undefined) return cached;
    const end = multiline ? this.n : this.dataLineEndOf(p + 1);
    const skipped: number[] = [];
    const out = this.scanQuotedUnit(p + 1, q, end, skipped);
    this.quotedEnds.set(key, out);
    for (const s of skipped) this.quotedEnds.set(s * 2 + mode, out);
    return out;
  }

  private scanQuotedUnit(j: number, q: number, end: number, skipped: number[]): number {
    while (j < end) {
      const c = this.text.charCodeAt(j);
      if (c === q) return j + 1;
      if (c === LBRACE) return -1;
      if (c === BACKSLASH) {
        const next = this.afterEscape(j, end);
        if (next < 0) break;
        if (this.text.charCodeAt(j + 1) === q) {
          skipped.push(j + 1);
        }
        j = next;
        continue;
      }
      j++;
    }
    return -1;
  }

  /**
   * EM_DATA_BLOCK: `{`, blanks and a line break, then balanced data whose outer `}` is the
   * first non-blank character of its line. The closer's line break is part of the token.
   */
  private block(p: number): number {
    const b = this.blanks(p + 1);
    if (this.newline(b) === 0) return -1;
    const end = this.bracedBlock(p, 1);
    if (end < 0) return -1;
    const close = this.closer(end);
    return close < 0 ? -1 : this.match(T.DataBlock, close);
  }

  /** The end of the balanced braced block group at `p` (`depth` is its nesting level), or -1. */
  private bracedBlock(p: number, depth: number): number {
    const key = p * 4 + depth;
    const cached = this.blockBraces.get(key);
    if (cached !== undefined) return cached;
    let out = -1;
    let lineBlank = false;
    let j = p + 1;
    while (j < this.n) {
      const c = this.text.charCodeAt(j);
      if (c === RBRACE) {
        if (depth === 1 && !lineBlank) break;
        out = j + 1;
        break;
      }
      if (c === LF || c === CR) lineBlank = true;
      else if (!isBlank(c)) {
        const next = this.blockUnit(j, depth);
        if (next < 0) break;
        j = next;
        lineBlank = false;
        continue;
      }
      j++;
    }
    this.blockBraces.set(key, out);
    return out;
  }

  /** The next offset after one block-data unit at `p`, or -1 when its group is unclosed. */
  private blockUnit(p: number, depth: number): number {
    const c = this.text.charCodeAt(p);
    if (c === DQUOTE || c === APOSTROPHE) {
      const quoted = this.quotedUnit(p, c, true);
      return quoted >= 0 ? quoted : p + 1;
    }
    if (c !== LBRACE) return p + 1;
    return depth >= MAX_DATA_NESTING ? -1 : this.bracedBlock(p, depth + 1);
  }

  /** EM_ML_COMMENT: `/\*[\s\S]*?\*\/` from `p`. */
  private blockComment(p: number): number {
    const close = this.search(this.commentEnds, p + 2, (from) => this.text.indexOf('*/', from));
    return close < 0 ? -1 : this.match(T.BlockComment, close + 2);
  }

  // --- Scans --------------------------------------------------------------------------------

  /**
   * A search for the first position at or after `q` that `find` finds, which holds for every
   * start: one search serves every later start up to what it found.
   */
  private search(memo: Found, q: number, find: (from: number) => number): number {
    const { at } = memo;
    if (at !== UNSET && q >= memo.from && (at === -1 || q <= at)) return at;
    memo.from = q;
    memo.at = find(q);
    return memo.at;
  }

  private dataLineEndOf(q: number): number {
    return this.search(this.dataLineEnds, q, (from) => {
      let j = from;
      while (j < this.n) {
        const c = this.text.charCodeAt(j);
        if (c === LF || c === CR) break;
        j++;
      }
      return j;
    });
  }

  /**
   * The length of the line break at `q` (`\r?\n` or a lone CR, which v12 read as LF), or 0. A
   * CR that ends the source is one break on its own, not a CRLF with the appended line break.
   */
  protected override newline(q: number): number {
    return this.newlineInSource(q);
  }
}
