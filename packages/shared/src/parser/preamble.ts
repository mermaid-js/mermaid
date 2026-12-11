/**
 * The start the hand-written parsers share (JSON, ER, XY chart, quadrant, ishikawa, sankey, venn,
 * block): the preprocess result, with its diagnostics kept when the parser ran it itself (D677),
 * the source view, the token cursor and probe (R-LANG-7, D95), and the table-parser base for
 * parsers that keep outer token ranges.
 */
import {
  Kind,
  LineIndex,
  ParseState,
  Probe,
  ProbeCursor,
  sourceView,
  syncTo,
  TokenCursor,
} from '@mermaid-js/core/parser-kit';
import type {
  AstNode,
  KindSet,
  ParseOptions,
  Range,
  SourceView,
  TokenStream,
} from '@mermaid-js/core/parser-kit';
import { preprocess } from '@mermaid-js/core/preprocess';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';
import { foundText, STOP } from './support.ts';

/** What a parse starts from. */
export interface ParsePreamble {
  readonly pre: PreprocessResult;
  readonly probe: Probe | undefined;
}

/**
 * The preprocess result for `src` (`options.preprocessed`, or a run whose diagnostics go to
 * `st`) and, when `options.probe` is set, its probe, which follows the kinds of `follows`.
 */
export function parsePreamble(
  src: string,
  options: { readonly preprocessed?: PreprocessResult; readonly probe?: number },
  st: ParseState,
  follows: KindSet
): ParsePreamble {
  const pre = options.preprocessed ?? preprocess(src);
  if (!options.preprocessed) st.diagnostics.list.push(...pre.diagnostics);
  const probe = options.probe === undefined ? undefined : new Probe(src, options.probe, follows);
  if (probe && pre.frontMatter && probe.offset < pre.bodyStart) probe.outside('frontMatter');
  return { pre, probe };
}

/** The body `SourceView` of `src` starting at `pre.bodyStart` with its directives cut out. */
export function bodySourceView(
  src: string,
  pre: Pick<PreprocessResult, 'bodyStart' | 'directives'>
): SourceView {
  return sourceView(
    src,
    pre.bodyStart,
    pre.directives.map((d) => d.range)
  );
}

/** A {@link TokenCursor} over `tokens`, or a {@link ProbeCursor} when `probe` is set. */
export function tokenCursor(
  tokens: TokenStream,
  probe: Probe | undefined,
  skipped?: KindSet
): TokenCursor {
  return probe === undefined
    ? new TokenCursor(tokens, skipped)
    : new ProbeCursor(tokens, probe, skipped);
}

const OTHER_BREAK = /\r\n?|[\u2028\u2029]/g;

function trimSpan(src: string, start: number, end: number): Range {
  let s = start;
  let e = end;
  while (s < e && /\s/.test(src[s] ?? '')) s++;
  while (e > s && /\s/.test(src[e - 1] ?? '')) e--;
  return s < e ? { start: s, end: e } : { start, end };
}

/** Configuration for {@link TableParser}: lexer tables, token value reader and outer ranges. */
export interface TableParserConfig<L extends { readonly tokens: TokenStream }> {
  readonly skipped: KindSet;
  readonly comments: KindSet;
  readonly probeFollows: KindSet;
  readonly resume: KindSet;
  readonly end: KindSet;
  readonly eofKind: number;
  readonly spaceKind?: number;
  readonly strKinds: readonly number[];
  readonly quoteBacktick?: boolean;
  lex(src: string, pre: PreprocessResult, probe: Probe | undefined): L;
  ranges(lexed: L): readonly [Uint32Array, Uint32Array];
  value(lexed: L, i: number): string;
}

/**
 * Base for table-lexer recursive-descent parsers (`quadrant`, `xychart`) that track outer
 * token ranges (quotes, braces, `]`) and recover across unclosed strings.
 */
export abstract class TableParser<S extends AstNode, L extends { readonly tokens: TokenStream }> {
  protected readonly pre: PreprocessResult;
  protected readonly lexed: L;
  protected readonly st = new ParseState();
  protected readonly c: TokenCursor;
  protected readonly probe: Probe | undefined;
  protected readonly children: S[] = [];
  protected readonly outerStart: Uint32Array;
  protected readonly outerEnd: Uint32Array;
  protected last = 0;
  protected hint: string | undefined;
  protected reported = -1;
  private lines: LineIndex | undefined;

  protected constructor(
    protected readonly src: string,
    options: ParseOptions,
    private readonly cfg: TableParserConfig<L>
  ) {
    const { pre, probe } = parsePreamble(src, options, this.st, cfg.probeFollows);
    this.pre = pre;
    this.probe = probe;
    this.lexed = cfg.lex(src, pre, probe);
    this.c = tokenCursor(this.lexed.tokens, probe, cfg.skipped);
    [this.outerStart, this.outerEnd] = cfg.ranges(this.lexed);
  }

  protected in(kinds: readonly number[]): boolean {
    this.c.tested(kinds);
    return kinds.includes(this.c.kind);
  }

  /** Consume the current token; its text as v12 read it. */
  protected take(): string {
    const text = this.cfg.value(this.lexed, this.c.pos);
    this.last = this.c.next();
    return text;
  }

  /** Consume a token of one of `kinds` and return its text, or fail. */
  protected expect(kinds: readonly number[], names: string[]): string {
    if (!this.in(kinds)) this.fail(names);
    return this.take();
  }

  /** The range from token `first` to the last token consumed, outer glue included. */
  protected span(first: number): Range {
    return trimSpan(this.src, this.outerStart[first] ?? 0, this.outerEnd[this.last] ?? 0);
  }

  /** The kind of the next token after `i` that is not a comment. */
  protected kindAfter(i: number): number {
    const { kind, length } = this.lexed.tokens;
    let j = i + 1;
    while (j < length - 1 && this.cfg.comments[kind[j] ?? 0] === 1) j++;
    return kind[j] ?? Kind.EOF;
  }

  protected lineOf(at: number): number {
    return (this.lines ??= new LineIndex(this.src)).position(at).line + 1;
  }

  /** The current token's range, without the blanks a padded keyword takes. */
  protected here(): Range {
    return trimSpan(this.src, this.c.start, this.c.end);
  }

  /** How an error message names the current token: at most 24 characters of one line. */
  protected found(): string {
    const k = this.c.kind;
    if (k === this.cfg.eofKind) return 'the end of the text';
    if (k === this.cfg.spaceKind) return 'a blank';
    const r = this.here();
    const t =
      this.src.slice(r.start, r.end).trim() || this.cfg.value(this.lexed, this.c.pos).trim();
    // A quoted label may span lines: quote its first, whatever line break ends it.
    return foundText(k, t.replaceAll(OTHER_BREAK, '\n'));
  }

  /** Report what was found where `names` were expected, then stop the statement. */
  protected fail(names: string[]): never {
    const { st, c, cfg } = this;
    if (cfg.strKinds.includes(c.kind)) this.closed(c.kind);
    const where = this.here();
    if (c.kind === Kind.Error) this.failCharacter(where, names);
    st.diagnostics.unexpected(
      'UNEXPECTED',
      where,
      names,
      this.found(),
      undefined,
      this.explain() ?? this.hint
    );
    throw STOP;
  }

  private failCharacter(where: Range, names: string[]): never {
    const { st, c, cfg } = this;
    const ch = this.src.slice(c.start, c.end);
    const shown = ch === '`' && cfg.quoteBacktick ? '`` ` ``' : `\`${ch}\``;
    const what = ch === '' ? 'Unexpected end of the line' : `Unexpected character ${shown}`;
    const why = (ch === '' ? undefined : this.explainCharacter(ch)) ?? this.hint;
    st.diagnostics.error('UNEXPECTED_CHARACTER', `${what}${why ? `; ${why}` : ''}.`, where, {
      expected: names,
    });
    throw STOP;
  }

  protected abstract explain(): string | undefined;
  protected abstract explainCharacter(ch: string): string | undefined;
  protected abstract unclosed(k: number): boolean;

  /** A string at the cursor must be closed. */
  protected closed(k: number): void {
    if (this.unclosed(k)) throw STOP;
  }

  /** Run one statement rule; on failure, skip to the end of the statement. */
  protected statement(rule: () => void): void {
    this.hint = undefined;
    try {
      rule();
    } catch (error) {
      if (error !== STOP) throw error;
      this.recover();
    }
    this.hint = undefined;
  }

  /** Skip to the end of the statement, reporting an unclosed string on the way. */
  protected recover(): void {
    const { c, cfg } = this;
    for (;;) {
      syncTo(c, cfg.resume);
      if (!cfg.strKinds.includes(c.kind)) return;
      if (this.unclosed(c.kind)) return void syncTo(c, cfg.end);
      c.next();
    }
  }

  /** Add a node, and its span, to the document. */
  protected add(node: S, kind: string): void {
    this.st.statement(kind, node.range);
    this.children.push(node);
  }
}
