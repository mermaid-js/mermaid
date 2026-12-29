/**
 * The scaffolding the recursive-descent parsers of the langium-family diagrams share: the
 * source view, lex and probe set-up, the token cursor, probe bookkeeping, AST ids counted by
 * base name, statement-level error recovery and the end of a parse. A diagram's parser extends
 * {@link RuleParser} and writes its rules; its `fail` is {@link RuleParser.unexpected} unless it
 * overrides it. The tables of `unexpected`, `lineEnd` and `textStatement` come from its
 * {@link RuleGrammar}.
 */
import {
  type AstId,
  cook,
  type AstNode,
  type Diagnostic,
  type ExpectedTable,
  Kind,
  type KindSet,
  kindSet,
  type ParseOptions,
  type ParseResult,
  ParseState,
  Probe,
  type Range,
  setLabel,
  significantTokens,
  skipTo,
  sourceView,
  type SourceView,
  type TokenStream,
  type TokenView,
  trimmedRange,
} from '@mermaid-js/core/parser-kit';
import { unclosedLabel, withoutIndent, textValue } from './rule-text.ts';
import type { TextStatement, TextValues } from './rule-text.ts';
import {
  type DocumentNode,
  finishDocument,
  mentionId,
  parseWarnings,
  probeTested,
  TokenParser,
  tokenRange,
} from './document.ts';
import { foundText, STOP } from './support.ts';

export type { DocumentNode } from './document.ts';

/** What {@link RuleParser} reads of a preprocess result (core's `PreprocessResult` fits). */
export interface RuleParserPre {
  readonly bodyStart: number;
  readonly frontMatter?: { readonly title?: string };
  readonly directives: readonly { readonly range: Range }[];
  readonly diagnostics: readonly Diagnostic[];
}

/**
 * One diagram's lexer and tables, as {@link RuleParser} uses them. `Pre` is the preprocess
 * result the parser reads (see {@link RuleGrammar.view}).
 */
export interface RuleGrammar<Pre extends RuleParserPre = RuleParserPre> {
  /**
   * The source view the lexer reads `src` through. Optional: by default core's `sourceView`
   * of the body with the directives cut. A diagram whose v12 lexer read other text (event
   * modeling keeps the `%%` comment lines) makes its own.
   */
  view?(src: string, pre: Pre): SourceView;
  lex(src: string, from: number, view: SourceView): TokenStream;
  /** The kinds the parser never sees. */
  readonly trivia: KindSet;
  /**
   * The token view the rules see (`t`), made from every token and {@link RuleGrammar.trivia}.
   * Optional: by default core's `significantTokens`. A diagram that also needs to know where
   * lines start (treemap reads `lineTokens`) makes its own, and narrows `t` to its type.
   */
  tokens?(full: TokenStream, trivia: KindSet): TokenView;
  /** Where {@link RuleParser.recover} stops (default: a line break or the end). */
  readonly boundary?: KindSet;
  /** The kinds a probe at the end of a token still belongs to (see `Probe`). */
  readonly probeFollows?: KindSet;
  /** The lexer mode at offset `o`, for a probe. */
  probeMode(src: string, tokens: TokenStream, o: number): string;
  /** What `unexpected` names for the kinds it expected (R-ERR-2, R-ERR-5). */
  readonly expected?: ExpectedTable;
  /**
   * The kinds that start a statement, and the hint `lineEnd` gives when one follows another on
   * its line.
   */
  readonly statements?: readonly number[];
  readonly onePerLine?: string;
}

/** A `title`, `accTitle` or `accDescr` statement's AST node, as `textStatement` makes it. */
export interface TextNode extends AstNode<TextStatement['type']> {
  text: string;
}

/**
 * The header fields of a model: the text statements' values and the warnings. `finish` fills
 * them in; a model that a parser builds itself extends this type.
 */
export interface TextModelFields {
  /** The in-text `title` if non-empty, else the front-matter `title` (D218); absent when neither. */
  readonly title?: string;
  readonly accTitle: string;
  readonly accDescr: string;
  /** Warning diagnostics of the parse (also in `ParseResult.diagnostics`). */
  readonly warnings: readonly Diagnostic[];
}

const LINE_BOUNDARY = /* @__PURE__ */ kindSet(Kind.Newline, Kind.EOF);
const LINE_END: readonly number[] = /* @__PURE__ */ Object.freeze([Kind.Newline, Kind.EOF]);

export abstract class RuleParser<Pre extends RuleParserPre = RuleParserPre> extends TokenParser {
  protected readonly view: SourceView;
  /** Every token, trivia included. */
  protected readonly full: TokenStream;
  /** The tokens the rules see. */
  protected readonly tokens: TokenView;
  protected readonly t: TokenView;
  protected readonly st = new ParseState();
  protected readonly probe: Probe | undefined;
  /** How many times each AST id base was handed out. */
  protected readonly mentions = new Map<string, number>();
  private readonly boundary: KindSet;
  private readonly grammar: RuleGrammar;

  /**
   * @param own - `pre` was made for this parse (not handed in): its diagnostics are reported.
   * @param probeAt - The probe's offset, when the parse is probed.
   */
  constructor(
    src: string,
    protected readonly pre: Pre,
    own: boolean,
    grammar: RuleGrammar<Pre>,
    probeAt: number | undefined
  ) {
    super(src);
    if (own) this.st.diagnostics.list.push(...pre.diagnostics);
    this.view = grammar.view
      ? grammar.view(src, pre)
      : sourceView(
          src,
          pre.bodyStart,
          pre.directives.map((d) => d.range)
        );
    this.full = grammar.lex(src, pre.bodyStart, this.view);
    this.tokens = this.t = (grammar.tokens ?? significantTokens)(this.full, grammar.trivia);
    this.boundary = grammar.boundary ?? LINE_BOUNDARY;
    this.grammar = grammar;
    if (probeAt !== undefined) {
      const probe = (this.probe = new Probe(src, probeAt, grammar.probeFollows));
      if (pre.frontMatter && probe.offset < pre.bodyStart) probe.outside('frontMatter');
      else probe.trivia(this.full);
      probe.lexed(probe.offset, probe.offset, grammar.probeMode(src, this.full, probe.offset));
    }
  }

  // --- Cursor -------------------------------------------------------------------------------

  protected range(j = this.i): Range {
    return tokenRange(this.t, j);
  }

  /** Convert token `j` through `convert(src, start, end, view)`. */
  protected readToken(
    j: number,
    convert: (src: string, start: number, end: number, view: SourceView) => string
  ): string {
    const { start, end } = this.range(j);
    return convert(this.src, start, end, this.view);
  }

  /** Token `j`'s text as v12's lexer read it. */
  protected raw(j = this.i): string {
    return this.readToken(j, cook);
  }

  /** Record that the rules test for `kinds` at token `j`, when the probe is there. */
  protected tested(kinds: readonly number[], j = this.i): void {
    probeTested(this.probe, this.t, j, kinds, this.pre.bodyStart);
  }

  /** Consume a token of `kind` (its index), or fail. */
  protected expect(kind: number, hint?: string): number {
    // A plain parse builds no probe list.
    if (this.probe !== undefined) this.tested([kind]);
    if (this.kind() !== kind) this.fail([kind], hint);
    return this.i++;
  }

  /** `base`, then `base@2`, `base@3`, … for later mentions. */
  protected id(base: string): AstId {
    return mentionId(this.mentions, base);
  }

  // --- Errors and recovery ------------------------------------------------------------------

  /** What the current token is, for "got …". */
  protected found(): string {
    const k = this.kind();
    return foundText(k, k === Kind.EOF || k === Kind.Newline ? '' : this.raw());
  }

  /**
   * Report what was found where one of `want` was expected, then stop the statement. By default
   * {@link unexpected}, which a diagram tunes through its {@link unmatched} and
   * {@link failHint} hooks; a diagram whose errors read otherwise overrides it.
   */
  protected fail(want: readonly number[], hint?: string): never {
    return this.unexpected(want, hint);
  }

  /**
   * The default {@link fail}: report what was found where one of `want` was expected, then stop
   * the statement. `names` are what is reported as expected: the grammar's `expected` table
   * names `want` by default. Text no token rule matched goes to {@link unmatched} first, and
   * `hint` defaults to {@link failHint}.
   */
  protected unexpected(
    want: readonly number[],
    hint?: string,
    names = this.grammar.expected?.names(want) ?? [],
    where = this.range()
  ): never {
    if (this.kind() === Kind.Error) this.unmatched(where, want);
    this.st.diagnostics.unexpected(
      'UNEXPECTED',
      where,
      names,
      this.found(),
      undefined,
      hint ?? this.failHint(want)
    );
    throw STOP;
  }

  /**
   * {@link unexpected}'s hook for an error token (text no token rule matched) at `where`,
   * where one of `want` was expected: report it and throw {@link STOP}, or return to report it as
   * unexpected.
   */
  protected unmatched(_where: Range, _want: readonly number[]): void {
    // By default it is reported as an unexpected token.
  }

  /** Report `this.raw()` as an unclosed string at `where` if it starts with a quote, then stop. */
  protected unclosedString(where: Range, noun?: string): void {
    if (unclosedLabel(this.st.diagnostics, this.raw(), where, noun)) {
      throw STOP;
    }
  }

  /** Report `text` as `UNEXPECTED_CHARACTER` at `where` with optional `why`, then stop. */
  protected unexpectedChar(where: Range, text: string, why = ''): never {
    const shown = text.length > 24 ? `${text.slice(0, 24)}…` : text;
    this.st.diagnostics.error(
      'UNEXPECTED_CHARACTER',
      `Unexpected character \`${shown}\`${why}.`,
      where
    );
    throw STOP;
  }

  /** {@link unexpected}'s hint about the current token, when the caller gives none. */
  protected failHint(_want?: readonly number[]): string | undefined {
    return undefined;
  }

  /** Consume leading or trailing newlines, recording `expected` at each. */
  protected skipNewlines(expected: readonly number[]): void {
    for (;;) {
      this.tested(expected);
      if (this.kind() !== Kind.Newline) return;
      this.i++;
    }
  }

  /** Read statements until `EOF`, skipping blank lines and recording `expected` at each line start. */
  protected eachLine(expected: readonly number[], body: (kind: number) => void): void {
    for (;;) {
      this.tested(expected);
      const k = this.kind();
      if (k === Kind.EOF) return;
      if (k === Kind.Newline) {
        this.i++;
        continue;
      }
      this.statement(() => body(k));
    }
  }

  /**
   * `EOL: NEWLINE+ | EOF` (the statement loop takes the line breaks after the first). A statement
   * of the grammar's `statements` here gets its `onePerLine` hint.
   */
  protected lineEnd(): void {
    this.tested(LINE_END);
    const k = this.kind();
    if (k === Kind.EOF) return;
    if (k !== Kind.Newline) {
      const { statements, onePerLine } = this.grammar;
      this.fail(LINE_END, statements?.includes(k) ? onePerLine : undefined);
    }
    this.i++;
  }

  /**
   * `(ACC_DESCR | ACC_TITLE | TITLE) EOL`: the current token is the statement `s`. Its value goes
   * to `values` (the last one wins, as v12's Langium assignments) and its node to `children`.
   */
  /** Record a `Title`/`AccTitle`/`AccDescr` AST node and statement span, setting `Title`'s label span. */
  protected recordTextNode(
    s: TextStatement,
    range: Range,
    text: string,
    children: { push(node: TextNode): unknown }
  ): AstId {
    const { type, word } = s;
    const id = this.id(word);
    const node: TextNode = { id, type, range, text };
    if (type === 'Title') setTitleLabel(node, this.src, range, word.length);
    children.push(node);
    this.st.statement(word, range);
    return id;
  }

  protected textStatement(
    s: TextStatement,
    values: TextValues,
    children: { push(node: TextNode): unknown }
  ): void {
    const j = this.i++;
    const range = withoutIndent(this.src, this.range(j));
    const text = (values[s.word] = textValue(s.type, this.raw(j)));
    this.recordTextNode(s, range, text, children);
    this.lineEnd();
  }

  /** Skip to the end of the statement. */
  protected recover(): void {
    this.probe?.freeze();
    this.i = skipTo(this.t, this.i, this.boundary);
  }

  /** Run one statement's rule; a failure inside it recovers. */
  protected statement(rule: () => void): void {
    try {
      rule();
    } catch (error) {
      if (error !== STOP) throw error;
      this.recover();
    }
  }

  // --- Result -------------------------------------------------------------------------------

  /**
   * Wrap `model` and `children` in a `Document` AST node over the body and build the parse result.
   */
  protected finishModel<M, C extends AstNode>(
    model: M,
    children: C[],
    options: Pick<ParseOptions, 'keepTokens'>
  ): ParseResult<M, DocumentNode<C>> {
    return finishDocument(
      this.st,
      model,
      { start: this.pre.bodyStart, end: this.src.length, children },
      this.full,
      options,
      this.probe
    );
  }

  /**
   * The end of a parse: the model is `fields`, then the text statements' `values` and the
   * warnings so far, frozen. Its `title` is the in-text one if non-empty, else the front-matter
   * one, and absent when neither (D218). The AST is a `Document` node over the body that holds
   * `children`.
   */
  protected finish<F extends object, C extends AstNode>(
    fields: F,
    values: TextValues,
    children: C[],
    options: Pick<ParseOptions, 'keepTokens'>
  ): ParseResult<Readonly<F & TextModelFields>, DocumentNode<C>> {
    const { st, pre } = this;
    const warnings = parseWarnings(st);
    const title = values.title || pre.frontMatter?.title;
    const model = Object.freeze({
      ...fields,
      ...(title ? { title } : {}),
      accTitle: values.accTitle,
      accDescr: values.accDescr,
      warnings: Object.freeze(warnings),
    });
    return this.finishModel(model, children, options);
  }
}

/** Set `labelRange` on a `Title` AST node after its keyword prefix (D966). */
export function setTitleLabel(
  node: AstNode,
  src: string,
  range: Range,
  prefixLen = 'title'.length
): void {
  const lr = trimmedRange(src, {
    start: Math.min(range.start + prefixLen, range.end),
    end: range.end,
  });
  if (lr) setLabel(node, lr);
}
