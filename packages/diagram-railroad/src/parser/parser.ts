// cspell:words accdescr betax
/**
 * What the four railroad parsers share (D511, pitfall 6): one class per notation
 * (`ir/parser.ts`, `ebnf/parser.ts`, `abnf/parser.ts`, `peg/parser.ts`) extends
 * {@link RailroadParser}, which reads the part every v12 grammar has the same:
 *
 *     entry: HEADER (TITLE | ACC_TITLE | ACC_DESCR)* Rule*
 *     Rule:  NAME <define> <definition> ';'
 *
 * (`railroad{,-ebnf,-abnf,-peg}.langium`), and each subclass reads its notation's definition
 * into a {@link Draft} with v12's mappings. Recursive descent over the significant tokens of the
 * gated lexers (#608), producing the {@link RailroadModel}, the AST, `rule` symbols, statement
 * spans and diagnostics (DESIGN §4.2).
 *
 * It accepts and rejects what v12's parsers do. Unlike v12 it does not stop at the first error:
 * it reports it and resumes at the next rule (R-PARSE-4): after the next `;`, or at a name
 * followed by the notation's `=` (a rule whose `;` is missing). A rule that does not parse is
 * left out of the model.
 */
import { DEFAULT_LIMITS, LIMIT_CODES } from '@mermaid-js/core/limits';
import { Kind, kindSet, labelRanges, setLabel, trimmedRange } from '@mermaid-js/core/parser-kit';
import type { ExpectedTable, ParseOptions, ParseResult, Range } from '@mermaid-js/core/parser-kit';
import { preprocess } from '@mermaid-js/core/preprocess';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';
import { displayText } from '@mermaid-js/shared/parser/display-text';
import { RuleParser, textProbeMode, textStatements } from '@mermaid-js/shared/parser/rule';
import type { RuleGrammar, TextValues } from '@mermaid-js/shared/parser/rule';
import { STOP } from '@mermaid-js/shared/parser/support';
import type { RailroadModel, RailroadRule } from '../model.ts';
import type { RailroadDocument, RailroadStatementNode, RailroadTextNode } from './ast.ts';
import { accDescrValue, accTitleValue, stringValue, titleValue } from './convert.ts';
import { RAILROAD_HEADERS } from './detect.ts';
import { LEXERS } from './lexers.ts';
import { RAILROAD_TRIVIA, T } from './tokens.ts';
import type { RailroadNotation } from './tokens.ts';
import { build } from './tree.ts';
import type { Draft } from './tree.ts';

export interface RailroadParseOptions extends ParseOptions {
  /**
   * The notation to read the text as; by default the one its header names (`detectRailroad`),
   * IR when it names none.
   */
  notation?: RailroadNotation;
  /**
   * How deep expressions may nest (core `DEFAULT_LIMITS.maxDepth`, R-SEC-5): the levels of a
   * rule's tree, a rule's definition being level 1.
   */
  maxDepth?: number;
  /**
   * For the language service (#616): a rule that fails to parse keeps the symbols of what was
   * read of it, once its name and `=` were (its name still defines the rule while it is being
   * edited), and the names in the text skipped to the next rule are recorded as references. A
   * name the parser can only guess at there (an IR name outside `nonterminal("…")`) is recorded
   * with the character before it, a range that does not hold the name, so a rename is refused
   * rather than missing it. The model and the AST are unchanged: the rule is still left out.
   */
  keepFailedRules?: boolean;
}

export type RailroadParseResult = ParseResult<RailroadModel, RailroadDocument>;

/** `rule` symbols' kind (D517). */
export const RULE_SYMBOL = 'rule';

const TEXT = [T.Title, T.AccTitle, T.AccDescr];
/** What ends an alternative: found where an element should start, the alternative is empty. */
const EMPTY_ENDS = [T.Pipe, T.Slash, T.Semi, T.RParen, T.RBracket, T.RBrace];

/** What a token before a missing element needs, where it is not an alternative's start. */
const OPERAND: Readonly<Record<number, string>> = {
  [T.Minus]: '`-` needs an element after it',
  [T.Comma]: '`,` needs an element after it',
  [T.Repeat]: 'a repeat needs an element after it',
  [T.ExactRepeat]: 'a repeat needs an element after it',
  [T.Amp]: '`&` needs an element after it',
  [T.Bang]: '`!` needs an element after it',
};

/**
 * Groups and calls the parser reads inside one another before it stops: a guard for the stack,
 * apart from `maxDepth`, since a group that draws nothing (`((a))`) adds no level to the model.
 * Node's default stack holds about 1,500 PEG groups (the deepest recursion of the four), so
 * this leaves room for smaller stacks (workers, browsers).
 */
const NESTING_GUARD = 500;

/**
 * Not a token: what the parser expects where a rule starts (a name, then `=`), for the
 * expected tables, which name it apart from a name inside an expression.
 */
export const RULE_START = -1;

/** Each header statement by token kind: its AST type and its keyword, also its probe mode. */
const TEXTS = /* @__PURE__ */ textStatements(T.Title, T.AccTitle, T.AccDescr);

/**
 * Kinds a probe's cursor follows rather than extends: punctuation and strings (right after
 * `(` or `"a"` the parser expects what comes next, not more of the same token).
 */
const PROBE_FOLLOWS = kindSet(
  T.Equals,
  T.Semi,
  T.LParen,
  T.RParen,
  T.Comma,
  T.Define,
  T.Pipe,
  T.LBracket,
  T.RBracket,
  T.LBrace,
  T.RBrace,
  T.Question,
  T.Star,
  T.Plus,
  T.Minus,
  T.Slash,
  T.Arrow,
  T.Amp,
  T.Bang,
  T.Dot,
  T.String,
  T.Special
);

/**
 * The probe's mode at `o` (R-LANG-7). The lexers have no modes (Langium's have none), so the
 * mode names what the offset is in: `title`, `accTitle` or `accDescr` past that keyword,
 * `string` inside a string (closed or not), else `INITIAL` (code).
 */
const probeMode = /* @__PURE__ */ textProbeMode({
  texts: TEXTS,
  accDescr: T.AccDescr,
  string: T.String,
});

/** The notation's lexer and tables, as the shared rule parser uses them. */
function grammar(notation: RailroadNotation): RuleGrammar {
  return {
    lex: LEXERS[notation],
    trivia: RAILROAD_TRIVIA,
    probeFollows: PROBE_FOLLOWS,
    probeMode,
  };
}

/**
 * One parse of one notation. Each grammar rule is a method that returns what it read; a rule
 * that fails records a diagnostic and throws {@link STOP}, and the rule loop recovers.
 */
export abstract class RailroadParser extends RuleParser<PreprocessResult> {
  private readonly children: RailroadStatementNode[] = [];
  private readonly rules: RailroadRule[] = [];
  /** Rules per name so far, for the ids' `@n` and duplicate warnings, and the first's range. */
  private readonly named = new Map<string, { count: number; range: Range }>();
  private readonly maxDepth: number;
  /** Groups and calls open around the current token, for {@link NESTING_GUARD}. */
  private nest = 0;
  /** Whether the rule being read has its name and `=` read. */
  private defined = false;
  /** Whether the next recovery skips the rest of a failed rule whose symbols are kept. */
  private skipNames = false;
  /** The last value of each (Langium's assignments: the last one wins, an empty one too). */
  private readonly texts: TextValues = { title: '', accTitle: '', accDescr: '' };

  /** The notation's header keyword (`railroad-beta`, …). */
  protected readonly headerWord: string;
  /** What follows a rule's name: `=` (IR, ABNF), `=` or `::=` (EBNF), `<-` (PEG). */
  protected abstract readonly defines: readonly number[];
  /** Human names for what the parser expects, by token kind (R-ERR-2, R-ERR-5). */
  protected abstract readonly expected: ExpectedTable;

  constructor(
    src: string,
    protected readonly notation: RailroadNotation,
    private readonly options: RailroadParseOptions,
    /**
     * The text's preprocess result when the caller computed it for detection: used in place of
     * computing it again, and its diagnostics reported as if the parser had.
     */
    computed?: PreprocessResult
  ) {
    super(
      src,
      options.preprocessed ?? computed ?? preprocess(src),
      !options.preprocessed,
      grammar(notation),
      options.probe
    );
    this.headerWord = RAILROAD_HEADERS.find(([n]) => n === notation)?.[1] ?? 'railroad';
    this.maxDepth = options.maxDepth ?? DEFAULT_LIMITS.maxDepth;
  }

  parse(): RailroadParseResult {
    this.statement(() => this.header());
    this.headerStatements();
    this.ruleList();
    return this.finish(
      { notation: this.notation, rules: Object.freeze(this.rules) },
      this.texts,
      this.children,
      this.options
    );
  }

  /** The rule's definition, after its `=` (`::=`, `<-`), up to its `;`. */
  protected abstract definition(): Draft;

  // ---- tokens -------------------------------------------------------------------------

  protected span(from: number, to: number): Range {
    return { start: this.range(from).start, end: this.range(to).end };
  }

  /**
   * Token `j`'s text as a terminal, nonterminal or rule name draws it, which is as written (D710,
   * amending D563): each `#name;` code is its character, as v12 drew it, and an `&name;` the
   * author typed stays as written. `convert` is a string's value conversion.
   */
  protected written(j = this.i, convert?: (cooked: string) => string): string {
    const { start, end } = this.range(j);
    return displayText(this.src, start, end, this.view, convert);
  }

  /** Whether token `j` is a name followed by the notation's `=`: the start of a rule. */
  protected startsRule(j = this.i): boolean {
    return this.kind(j) === T.Id && this.defines.includes(this.kind(j + 1));
  }

  /**
   * `d`, unless its tree is deeper than `maxDepth` levels: then the limit's error, and stop the
   * rule (so each rule that is too deep has its own error).
   */
  protected deep(d: Draft): Draft {
    if (d.height <= this.maxDepth) return d;
    this.st.diagnostics.error(
      LIMIT_CODES.maxDepth,
      `Expressions are nested ${d.height} deep here, over the limit of ${this.maxDepth}. The limit is set by the page or app that renders the diagram.`,
      d.range
    );
    throw STOP;
  }

  /**
   * Read a nested expression with `read` (a group's or a call's contents). Only the levels the
   * model draws count towards `maxDepth` ({@link deep}); the groups open are counted against a
   * stack guard (the larger of `maxDepth` and {@link NESTING_GUARD}) before reading, so deep
   * nesting never exhausts the stack.
   */
  protected nested<R>(at: Range, read: () => R): R {
    this.nest++;
    try {
      const guard = Math.max(this.maxDepth, NESTING_GUARD);
      if (this.nest > guard) {
        this.st.diagnostics.error(
          LIMIT_CODES.maxDepth,
          `Groups are nested more than ${guard} deep here, more than the parser reads.`,
          at
        );
        throw STOP;
      }
      return read();
    } finally {
      this.nest--;
    }
  }

  /**
   * Where an element should start: the current token, unless it starts the next rule, which
   * cut this one short. Then report the missing element where it goes, after the last token.
   */
  protected startElement(want: readonly number[]): void {
    this.tested(want);
    if (this.startsRule() || this.kind() === Kind.EOF) this.fail(want, undefined, this.gap());
  }

  /** Zero-width, right after the last token read. */
  private gap(): Range {
    const at = this.range(this.i - 1).end;
    return { start: at, end: at };
  }

  /** A nonterminal's name: a reference to the rule of that name (D517). */
  protected reference(name: string, range: Range): void {
    this.st.symbol(name, RULE_SYMBOL, range, 'ref');
  }

  // ---- errors and recovery ------------------------------------------------------------

  /**
   * Report what was found where one of `want` was expected, then stop the rule. `where` is the
   * current token, or the gap after the last one where the rule was cut short.
   */
  protected override fail(
    want: readonly number[],
    hint?: string,
    where: Range = this.range()
  ): never {
    if (this.kind() === Kind.Error) this.badCharacters(this.range());
    const d = this.st.diagnostics.unexpected(
      'UNEXPECTED',
      where,
      this.expected.names(want),
      this.found()
    );
    const why = hint ?? this.explain(want);
    if (why) d.message = `${d.message.slice(0, -1)}; ${why}.`;
    throw STOP;
  }

  /**
   * Why the current token cannot go where the parser is, when there is more to say than what
   * it expected: a rule that starts without its `;` before it, a header statement among the
   * rules, a name that starts with `title`. Subclasses add their notation's own.
   */
  protected explain(want: readonly number[]): string | undefined {
    const k = this.kind();
    if (want.includes(T.Semi) && this.startsRule()) return 'every rule ends with `;`';
    if (
      k === T.Title &&
      this.kind(this.i + 1) === T.Id &&
      this.range(this.i + 1).start === this.range().end
    ) {
      return `a name that starts with \`title\` reads as a \`title\` line, so \`${this.raw()}${this.raw(this.i + 1)}\` cannot be a name; rename it`;
    }
    // Where EBNF, ABNF and PEG expect an element (IR expects a keyword there).
    if (want.includes(T.String) && want.includes(T.Id)) {
      const before = this.kind(this.i - 1);
      const operand = OPERAND[before];
      if (operand) return operand;
      if (this.defines.includes(before))
        return `a rule needs a definition after \`${this.raw(this.i - 1)}\``;
      if (EMPTY_ENDS.includes(k) || this.startsRule()) return 'an alternative cannot be empty';
    }
    if (TEXT.includes(k)) {
      return `\`${TEXTS[k]?.word ?? 'title'}\` goes on its own line after \`${this.headerWord}\`, before the rules`;
    }
    if (k === T.Header) return `a diagram has one \`${this.headerWord}\`, at its start`;
    return undefined;
  }

  /**
   * Text no token rule matched: an unclosed string or comment, an `accDescr {` with no `}`, or
   * stray characters.
   */
  private badCharacters(where: Range): never {
    const { st } = this;
    const text = this.raw();
    const q = text[0];
    // ABNF strings take `"` only.
    if (q === '"' || (q === "'" && this.notation !== 'railroadAbnf')) {
      st.diagnostics.error(
        'UNCLOSED_STRING',
        `Unclosed string: the \`${q}\` has no closing \`${q}\`. Add \`${q}\` after the text.`,
        where,
        { expected: [`\`${q}\``] }
      );
      throw STOP;
    }
    const open = this.src.slice(where.start, where.start + 2);
    if (open === '/*') {
      st.diagnostics.error(
        'UNCLOSED_COMMENT',
        'Unclosed comment: the `/*` has no closing `*/`.',
        where,
        { expected: ['`*/`'] }
      );
      throw STOP;
    }
    const shown = text.length > 24 ? `${text.slice(0, 24)}…` : text;
    st.diagnostics.error(
      'UNEXPECTED_CHARACTER',
      `Unexpected character \`${shown}\`${this.characterHint(text)}.`,
      where
    );
    throw STOP;
  }

  /** What to add after "Unexpected character `…`": `; ` and a hint, or nothing. */
  protected characterHint(_text: string): string {
    return '';
  }

  /**
   * Skip to where the next rule can start (R-PARSE-4): past the next `;`, or at a name followed
   * by `=` (the rule before it lacks its `;`), or the end.
   */
  protected override recover(): void {
    this.probe?.freeze();
    const names = this.skipNames;
    this.skipNames = false;
    for (;;) {
      const k = this.kind();
      if (k === Kind.EOF || this.startsRule()) return;
      if (names) this.skippedName();
      this.i++;
      if (k === T.Semi) return;
    }
  }

  /**
   * A name in the skipped rest of a failed rule ({@link RailroadParseOptions.keepFailedRules}):
   * a name (EBNF, ABNF, PEG) or the string of `nonterminal("…")` (IR) is a reference; an IR name
   * anywhere else is recorded over the character before it too, so the service cannot rename it.
   */
  private skippedName(): void {
    const k = this.kind();
    const r = this.range();
    if (this.notation !== 'railroad') {
      if (k === T.Id) this.reference(this.written(), r);
    } else if (k === T.String) {
      if (this.kind(this.i - 1) === T.LParen && this.kind(this.i - 2) === T.KwNonterminal)
        this.reference(
          this.written(this.i, (s) => stringValue('railroad', s)),
          {
            start: r.start + 1,
            end: Math.max(r.start + 1, r.end - 1),
          }
        );
    } else if (k === T.Id) {
      this.reference(this.written(), { start: Math.max(0, r.start - 1), end: r.end });
    }
  }

  // ---- rules --------------------------------------------------------------------------

  /** The header keyword. One that is misspelt or in the wrong case is reported and skipped. */
  private header(): void {
    this.tested([T.Header]);
    const k = this.kind();
    if (k === T.Header) {
      const range = this.range(this.i++);
      this.st.statement('header', range);
      this.children.push({ id: 'railroad', type: 'Header', range });
      return;
    }
    const word = this.headerWord;
    const text = this.raw();
    const found = this.found();
    const where = this.range();
    const lower = text.toLowerCase();
    if (k === Kind.EOF || (!this.startsRule() && lower.startsWith(word))) {
      // A header in another case, or glued to more text (`railroad-betax`): skip it.
      if (k !== Kind.EOF) this.i++;
      let why = `put a blank or a line break after \`${word}\``;
      if (this.isWrongCaseHeader(text, lower, word)) {
        why = `mermaid@12 detects the diagram whatever the case, then its parser reads the keyword in lower case only: write \`${word}\``;
      } else if (k === Kind.EOF) why = `a diagram starts with \`${word}\``;
      this.st.diagnostics.error(
        'UNEXPECTED',
        `Expected \`${word}\`, got ${found}; ${why}.`,
        where,
        { expected: [`\`${word}\``] }
      );
      return;
    }
    // No header: report it, skip what stands in its place (another notation's header), and
    // read the rest as header statements and rules.
    if (!this.startsRule() && !TEXT.includes(k)) this.i++;
    this.st.diagnostics.error(
      'UNEXPECTED',
      `Expected \`${word}\`, got ${found}; a diagram starts with \`${word}\`.`,
      where,
      { expected: [`\`${word}\``] }
    );
  }

  /** Whether `text` is the header keyword (or its `-beta` alias) written in another case. */
  private isWrongCaseHeader(text: string, lower: string, word: string): boolean {
    const beta = `${word}-beta`;
    return text !== word && text !== beta && (lower === word || lower === beta);
  }

  /** `(TITLE | ACC_TITLE | ACC_DESCR)*` after the header. */
  private headerStatements(): void {
    for (;;) {
      this.tested(TEXT);
      const k = this.kind();
      if (!TEXT.includes(k)) return;
      this.text(k);
    }
  }

  /** `(TITLE | ACC_TITLE | ACC_DESCR)`: one header statement. */
  private text(k: number): void {
    const j = this.i++;
    const image = this.raw(j);
    const type = TEXTS[k]?.type ?? 'Title';
    const range = this.range(j);
    let text: string;
    if (type === 'Title') text = this.texts.title = titleValue(this.notation, image);
    else if (type === 'AccTitle') text = this.texts.accTitle = accTitleValue(image);
    else text = this.texts.accDescr = accDescrValue(image);
    const word = TEXTS[k]?.word ?? 'title';
    const node: RailroadTextNode = { id: this.id(word), type, range, text };
    if (type === 'Title') {
      const kw = this.src.indexOf('title', range.start);
      if (kw >= 0 && kw + 5 <= range.end) {
        const lr = trimmedRange(this.src, { start: kw + 5, end: range.end });
        if (lr) setLabel(node, labelRanges(this.src, lr, { quotes: 'both' }));
      }
    }
    this.children.push(node);
    this.st.statement(word, range);
  }

  /** `Rule*` and the end of the text. */
  private ruleList(): void {
    for (;;) {
      this.tested([T.Id, Kind.EOF]);
      const k = this.kind();
      if (k === Kind.EOF) return;
      const before = this.i;
      this.statement(() => {
        if (k !== T.Id) this.fail([RULE_START, Kind.EOF]);
        this.rule();
      });
      // Never stall: a failure that recovery could not move past skips one token.
      if (this.i === before && this.kind() !== Kind.EOF) this.i++;
    }
  }

  /**
   * `NAME <define> <definition> ';'`. A rule that fails leaves no trace but its diagnostic: no
   * model rule, no AST node and no symbols (its name and references are dropped), unless
   * `keepFailedRules` keeps its symbols for the language service.
   */
  private rule(): void {
    const symbols = this.st.symbols.length;
    this.defined = false;
    try {
      this.ruleBody();
    } catch (error) {
      if (this.options.keepFailedRules && this.ruleDefined()) this.skipNames = true;
      else this.st.symbols.length = symbols;
      throw error;
    }
  }

  /** Whether the rule being read had its name and `=` read (set as `ruleBody` reads it). */
  private ruleDefined(): boolean {
    return this.defined;
  }

  private ruleBody(): void {
    const n = this.i++;
    const name = this.written(n);
    const nameRange = this.range(n);
    this.st.symbol(name, RULE_SYMBOL, nameRange, 'def');
    this.tested(this.defines);
    if (!this.defines.includes(this.kind())) this.fail(this.defines);
    this.i++;
    this.defined = true;
    const draft = this.definition();
    this.tested([T.Semi]);
    if (this.kind() !== T.Semi && (this.startsRule() || this.kind() === Kind.EOF)) {
      // The rule ends (the next rule starts, or the text) without its `;`: where it goes.
      this.fail([T.Semi], undefined, this.gap());
    }
    const semi = this.expect(T.Semi);
    const range = this.span(n, semi);
    this.st.statement('rule', range);
    const seen = this.named.get(name);
    const count = (seen?.count ?? 0) + 1;
    this.named.set(name, { count, range: seen?.range ?? nameRange });
    if (seen) {
      // D517: drawn twice, as in v12, which warned and kept both.
      this.st.diagnostics.warning(
        'RAILROAD_DUPLICATE_RULE',
        `The rule \`${name}\` is already defined: both definitions are drawn.`,
        nameRange,
        { related: [{ message: 'First defined here.', range: seen.range }] }
      );
    }
    const astId = count === 1 ? `rule:${name}` : `rule:${name}@${count}`;
    const [definition, expression] = build(draft, `${astId}/0`, this.src);
    this.rules.push(Object.freeze({ name, astId, definition, range }));
    this.children.push({ id: astId, type: 'Rule', range, name, nameRange, children: [expression] });
  }
}
