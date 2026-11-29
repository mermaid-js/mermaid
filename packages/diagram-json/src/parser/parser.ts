// JSON diagram parser (spec #1519, D793): recursive descent over the `lex` tokens, producing a
// `JsonModel`, the typed AST, statement spans and diagnostics (DESIGN §4.2). `grammar/json.ebnf`
// is the normative form:
//
//     json   = { NEWLINE } Header { NEWLINE { NEWLINE } line } { NEWLINE } EOF
//     line   = Direction | value          (one value at most)
//     Direction = DIRECTION DIRECTION_VALUE
//     value  = Object | Array | STRING | NUMBER | TRUE | FALSE | NULL
//     Object = LBRACE [ Member { COMMA Member } ] RBRACE
//     Member = STRING COLON value
//     Array  = LBRACKET [ value { COMMA value } ] RBRACKET
//
// The document is strict RFC 8259 JSON: no comments, no trailing commas, no unquoted keys. The
// first problem in it is one `JSON_PARSE` error at its line and column, and the parse of the
// document stops there: what follows a broken value cannot be read reliably. A repeated key is
// kept, in source order. A statement (`direction`) stands on a line of its own, before or after
// the value (#1524).
import type { Dir } from '@mermaid-js/core/layout';
import {
  AstIds,
  Kind,
  kindSet,
  ParseState,
  Probe,
  ProbeCursor,
  STOP,
  TokenCursor,
} from '@mermaid-js/core/parser-kit';
import type { ParseOptions, ParseResult, Range, StatementSpan } from '@mermaid-js/core/parser-kit';
import { preprocess } from '@mermaid-js/core/preprocess';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';
import { JSON_DUPLICATE_KEY, JSON_PARSE } from '../codes.ts';
import type { JsonArray, JsonMember, JsonModel, JsonObject, JsonValue } from '../model.ts';
import type {
  JsonArrayNode,
  JsonDirectionNode,
  JsonDocument,
  JsonMemberNode,
  JsonObjectNode,
  JsonValueNode,
} from './ast.ts';
import { lex } from './lexer.ts';
import { indexPath, keyPath, ROOT_PATH } from './path.ts';
import { numberProblem, readString, type TextProblem } from './text.ts';
import { JSON_TRIVIA, T } from './tokens.ts';

export type JsonParseOptions = ParseOptions;

export type JsonParseResult = ParseResult<JsonModel, JsonDocument>;

/**
 * How deep objects and arrays may nest. The parser recurses once per level, so a document of
 * nothing but `[` would otherwise overflow the stack.
 */
export const MAX_JSON_DEPTH = 256;

/** What may start a value. */
const VALUE_START = [T.LBrace, T.LBracket, T.String, T.Number, T.True, T.False, T.Null];
const HEAD = [T.Header, Kind.Newline];
const LINE_END = [Kind.Newline, Kind.EOF];
const STATEMENT_START = [T.Direction, ...LINE_END];
const LINE_START = [...VALUE_START, ...STATEMENT_START];
const DIRECTION_VALUE = [T.DirectionValue];
/** Kinds a probe's cursor follows rather than extends when the token ends at the offset. */
const PROBE_FOLLOWS = kindSet(T.LBrace, T.RBrace, T.LBracket, T.RBracket, T.Colon, T.Comma);

/** What an error message calls each kind when it is found where it does not belong. */
const FOUND: Readonly<Record<number, string>> = {
  [T.Header]: 'the header',
  [T.LBrace]: '`{`',
  [T.RBrace]: '`}`',
  [T.LBracket]: '`[`',
  [T.RBracket]: '`]`',
  [T.Colon]: '`:`',
  [T.Comma]: '`,`',
  [T.String]: 'a string',
  [T.Number]: 'a number',
  [T.True]: '`true`',
  [T.False]: '`false`',
  [T.Null]: '`null`',
  [T.Direction]: '`direction`',
  [T.DirectionValue]: 'a direction',
  [Kind.Newline]: 'a line break',
  [Kind.EOF]: 'the end of the text',
};

const A_VALUE = 'a value: a string, a number, an object, an array, `true`, `false` or `null`';
const NO_TRAILING_COMMA = '; JSON allows no comma after the last entry';
const ONE_VALUE = 'a JSON diagram holds one JSON value after its header';

/** A value read: its model and its AST node. */
interface Read<M extends JsonValue = JsonValue, A extends JsonValueNode = JsonValueNode> {
  readonly value: M;
  readonly node: A;
}

/** Where a value sits: its path, its AST id and how deep it nests. */
interface Place {
  readonly path: string;
  readonly ast: string;
  readonly depth: number;
}

/** Parse a JSON diagram. Never throws: problems are error diagnostics. */
export function parseJson(src: string, options: JsonParseOptions = {}): JsonParseResult {
  return new JsonParser(src, options).parse();
}

/**
 * One parse. Each grammar rule is a method that returns what it read; a rule that fails
 * records the `JSON_PARSE` diagnostic and throws {@link STOP}.
 */
class JsonParser {
  private readonly pre: PreprocessResult;
  private readonly st = new ParseState();
  private readonly c: TokenCursor;
  private readonly probe: Probe | undefined;
  private readonly ids = new AstIds();
  private readonly children: JsonDocument['children'] = [];
  private direction: Dir = 'LR';

  constructor(
    private readonly src: string,
    private readonly options: JsonParseOptions
  ) {
    const pre = (this.pre = options.preprocessed ?? preprocess(src));
    if (!options.preprocessed) this.st.diagnostics.list.push(...pre.diagnostics);
    const probe =
      options.probe === undefined ? undefined : new Probe(src, options.probe, PROBE_FOLLOWS);
    if (probe && pre.frontMatter && probe.offset < pre.bodyStart) probe.outside('frontMatter');
    const tokens = lex(
      src,
      pre.bodyStart,
      pre.directives.map((d) => d.range),
      probe
    );
    // With a probe, the cursor marks an offset inside a comment or directive as outside code.
    this.c = probe
      ? new ProbeCursor(tokens, probe, JSON_TRIVIA)
      : new TokenCursor(tokens, JSON_TRIVIA);
    this.probe = probe;
  }

  parse(): JsonParseResult {
    const { st, pre, src, c, children } = this;
    let root: JsonValue | undefined;
    try {
      const header = this.header();
      children.push({ id: 'header', type: 'Header', range: header });
      st.statement('header', header);
      const read = this.document();
      if (read) {
        root = read.value;
        // An object or an array has its own span, opened in `open`.
        if (read.value.type !== 'object' && read.value.type !== 'array') {
          st.statement('value', read.node.range);
        }
      }
    } catch (error) {
      if (error !== STOP) throw error;
      c.recovering();
    }
    const title = pre.frontMatter?.title;
    const model: JsonModel = {
      ...(root === undefined ? {} : { root }),
      ...(title === undefined ? {} : { title }),
      direction: this.direction,
      accTitle: '',
      accDescr: '',
      warnings: st.diagnostics.list.filter((d) => d.severity === 'warning'),
    };
    const range = { start: pre.bodyStart, end: src.length };
    return st.result(
      model,
      { id: 'doc', type: 'Document', range, children },
      c.tokens,
      this.options,
      this.probe
    );
  }

  // ---- errors ---------------------------------------------------------------------------

  /** How an error message names the token at the cursor. */
  private found(): string {
    const { c } = this;
    if (c.kind !== Kind.Error) return FOUND[c.kind] ?? 'this text';
    const text = c.text;
    return `\`${text.length > 24 ? `${text.slice(0, 24)}…` : text}\``;
  }

  /**
   * Report the first problem and stop the parse. Its range gives the line and the column, which
   * the pipeline's error and an editor show (`MermaidError.line`, `.column`).
   */
  private fail(message: string, range: Range = this.c.range): never {
    this.st.diagnostics.error(JSON_PARSE, `Invalid JSON: ${message}.`, range);
    throw STOP;
  }

  private expected(what: string, hint = ''): never {
    return this.fail(`expected ${what}, got ${this.found()}${hint}`);
  }

  /** A problem inside the token at the cursor. */
  private problem(p: TextProblem): never {
    const start = this.c.start + p.at;
    return this.fail(p.message, { start, end: start + p.length });
  }

  // ---- rules ----------------------------------------------------------------------------

  /** `{ NEWLINE } Header`, then a line break or the end of the text. */
  private header(): Range {
    const { c } = this;
    c.tested(HEAD);
    while (c.eat(Kind.Newline)) c.tested(HEAD);
    if (!c.at(T.Header)) this.expected('`json` or `json-beta`');
    const range = c.range;
    c.next();
    c.tested(LINE_END);
    if (!c.at(Kind.Newline) && !c.at(Kind.EOF)) {
      this.fail(
        `the header stands alone on its line; start the JSON document on the next line, not with ${this.found()} here`
      );
    }
    return range;
  }

  /**
   * The lines after the header, each a statement or the value, then `EOF`. Blank lines may
   * stand between them. Returns the value.
   */
  private document(): Read | undefined {
    const { c } = this;
    let read: Read | undefined;
    for (;;) {
      const start = read ? STATEMENT_START : LINE_START;
      c.tested(start);
      while (c.eat(Kind.Newline)) c.tested(start);
      if (c.at(Kind.EOF)) return read;
      const statement = c.at(T.Direction);
      if (statement) this.directionStatement();
      else if (read) this.afterValue();
      else {
        read = this.value({ path: ROOT_PATH, ast: ROOT_PATH, depth: 0 });
        this.children.push(read.node);
      }
      c.tested(LINE_END);
      if (!c.at(Kind.Newline) && !c.at(Kind.EOF)) {
        if (!statement) this.afterValue();
        this.expected('the end of the line after the statement');
      }
    }
  }

  private afterValue(): never {
    return this.fail(`unexpected ${this.found()} after the JSON value; ${ONE_VALUE}`);
  }

  /** `DIRECTION DIRECTION_VALUE`: the last one wins; `TD` is `TB` (D804). */
  private directionStatement(): void {
    const { c } = this;
    const start = c.start;
    c.next();
    c.tested(DIRECTION_VALUE);
    if (!c.at(T.DirectionValue)) this.expected('`TB`, `TD`, `BT`, `LR` or `RL` after `direction`');
    // `TD` means `TB`, as in flowchart (D804).
    const direction = (c.text === 'TD' ? 'TB' : c.text) as Dir;
    const range = { start, end: c.end };
    c.next();
    const node: JsonDirectionNode = {
      id: this.ids.statement('direction'),
      type: 'Direction',
      range,
      direction,
    };
    this.children.push(node);
    this.st.statement('direction', range);
    this.direction = direction;
  }

  private value(place: Place): Read {
    const { c } = this;
    c.tested(VALUE_START);
    const { path, ast } = place;
    const range = c.range;
    switch (c.kind) {
      case T.LBrace:
        return this.object(place);
      case T.LBracket:
        return this.array(place);
      case T.String: {
        const value = this.string();
        return {
          value: { type: 'string', value, path, ast, range },
          node: { id: ast, type: 'String', range },
        };
      }
      case T.Number: {
        const text = c.text;
        const problem = numberProblem(text);
        if (problem) this.problem(problem);
        c.next();
        return {
          value: { type: 'number', text, path, ast, range },
          node: { id: ast, type: 'Number', range },
        };
      }
      case T.True:
      case T.False: {
        const value = c.kind === T.True;
        c.next();
        return {
          value: { type: 'boolean', value, path, ast, range },
          node: { id: ast, type: 'Boolean', range },
        };
      }
      case T.Null:
        c.next();
        return {
          value: { type: 'null', path, ast, range },
          node: { id: ast, type: 'Null', range },
        };
      default:
        return this.expected(A_VALUE);
    }
  }

  /** The text of the string at the cursor, which it consumes. */
  private string(): string {
    const text = readString(this.c.text);
    if (typeof text !== 'string') this.problem(text);
    this.c.next();
    return text;
  }

  /**
   * The opener of an object or array: checks the depth, opens the statement span the value
   * folds by and consumes the opener.
   */
  private open(place: Place, kind: 'object' | 'array'): StatementSpan {
    if (place.depth >= MAX_JSON_DEPTH) {
      this.fail(`objects and arrays nest deeper than ${MAX_JSON_DEPTH} levels here`);
    }
    const span = this.st.beginStatement(kind, this.c.start);
    this.c.next();
    return span;
  }

  /** The closer at the cursor: closes `span` and consumes it. Returns the value's range. */
  private close(span: StatementSpan): Range {
    const range = { start: span.range.start, end: this.c.end };
    this.st.endStatement(span, range.end);
    this.c.next();
    return range;
  }

  /** `LBRACE [ Member { COMMA Member } ] RBRACE`. */
  private object(place: Place): Read<JsonObject, JsonObjectNode> {
    const { c } = this;
    const span = this.open(place, 'object');
    const members: JsonMember[] = [];
    const children: JsonMemberNode[] = [];
    /** How often each key has been read: a later one takes `@n` on its AST id. */
    const seen = new Map<string, number>();
    if (!c.at(T.RBrace)) {
      do {
        const read = this.member(place, seen, members.length === 0);
        members.push(read.member);
        children.push(read.node);
      } while (c.eat(T.Comma));
      if (!c.at(T.RBrace)) this.expected('`,` or `}`');
    }
    const range = this.close(span);
    const { path, ast } = place;
    return {
      value: { type: 'object', members, path, ast, range },
      node: { id: ast, type: 'Object', range, children },
    };
  }

  /** `STRING COLON value`: a key of the object at `place` and its value. */
  private member(
    place: Place,
    seen: Map<string, number>,
    first: boolean
  ): { member: JsonMember; node: JsonMemberNode } {
    const { c } = this;
    if (!c.at(T.String)) {
      this.expected(
        first ? 'a key in double quotes or `}`' : 'a key in double quotes',
        c.at(T.RBrace) ? NO_TRAILING_COMMA : ''
      );
    }
    const keyRange = c.range;
    const key = this.string();
    if (!c.eat(T.Colon)) this.expected('`:` after the key');
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    if (n > 1) {
      this.st.diagnostics.warning(
        JSON_DUPLICATE_KEY,
        `The key "${key}" is used more than once; every row is drawn.`,
        keyRange
      );
    }
    const path = keyPath(place.path, key);
    const ast = n === 1 ? path : `${path}@${n}`;
    const read = this.value({ path, ast, depth: place.depth + 1 });
    return {
      member: { key, keyRange, value: read.value },
      node: {
        id: `key:${ast}`,
        type: 'Member',
        range: { start: keyRange.start, end: read.node.range.end },
        keyRange,
        children: [read.node],
      },
    };
  }

  /** `LBRACKET [ value { COMMA value } ] RBRACKET`. */
  private array(place: Place): Read<JsonArray, JsonArrayNode> {
    const { c } = this;
    const span = this.open(place, 'array');
    const items: JsonValue[] = [];
    const children: JsonValueNode[] = [];
    // For a probe: a value may start here, where the array may also end.
    c.tested(VALUE_START);
    if (!c.at(T.RBracket)) {
      do {
        if (c.at(T.RBracket)) this.expected('a value', NO_TRAILING_COMMA);
        const path = indexPath(place.path, items.length);
        const read = this.value({ path, ast: path, depth: place.depth + 1 });
        items.push(read.value);
        children.push(read.node);
      } while (c.eat(T.Comma));
      if (!c.at(T.RBracket)) this.expected('`,` or `]`');
    }
    const range = this.close(span);
    const { path, ast } = place;
    return {
      value: { type: 'array', items, path, ast, range },
      node: { id: ast, type: 'Array', range, children },
    };
  }
}
