// JSON diagram parser (spec #1519, D793): recursive descent over the `lex` tokens, producing a
// `JsonModel`, the typed AST, statement spans and diagnostics (DESIGN §4.2). `grammar/json.ebnf`
// is the normative form:
//
//     json   = { NEWLINE } Header { NEWLINE { NEWLINE } line } { NEWLINE } EOF
//     line   = statement | value          (one value at most)
//     statement = Direction | ClassDef | Class | Style | Fold | AccTitle | AccDescr
//     Direction = DIRECTION DIRECTION_VALUE
//     ClassDef  = CLASS_DEF CLASS_NAMES STYLES
//     Class     = CLASS PATHS CLASS_NAME
//     Style     = STYLE PATH STYLES
//     Fold      = FOLD_PATH FOLD_DATA      (`fruits[2]@{ view: collapsed }` or `expanded`)
//     AccTitle  = ACC_TITLE                (`accTitle: …`)
//     AccDescr  = ACC_DESCR                (`accDescr: …` or `accDescr { … }`)
//     value  = Object | Array | STRING | NUMBER | TRUE | FALSE | NULL
//     Object = LBRACE [ Member { COMMA Member } ] RBRACE
//     Member = STRING COLON value
//     Array  = LBRACKET [ value { COMMA value } ] RBRACKET
//
// The document is strict RFC 8259 JSON: no comments, no trailing commas, no unquoted keys. The
// first problem in it is one `JSON_PARSE` error at its line and column, and the parse of the
// document stops there: what follows a broken value cannot be read reliably. A repeated key is
// kept, in source order. A statement (`direction`, `classDef`, `class`, `style`, a fold,
// `accTitle`, `accDescr`) stands on a line of its own, before or after the value (#1524, #1525,
// #1527). Paths are resolved once the value
// is read (`styles.ts`).
import type { Dir } from '@mermaid-js/core/layout';
import {
  AstIds,
  Kind,
  kindSet,
  ParseState,
  ProbeCursor,
  STOP,
  TokenCursor,
} from '@mermaid-js/core/parser-kit';
import type {
  ParseOptions,
  ParseResult,
  Probe,
  Range,
  StatementSpan,
} from '@mermaid-js/core/parser-kit';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';
import { accDescrValue, accTitleValue } from '@mermaid-js/shared/parser/common-values';
import { foldView } from '@mermaid-js/shared/parser/fold';
import { parsePreamble } from '@mermaid-js/shared/parser/preamble';
import { JSON_DUPLICATE_KEY, JSON_PARSE } from '../codes.ts';
import type { JsonArray, JsonMember, JsonModel, JsonObject, JsonValue } from '../model.ts';
import type {
  JsonAccessibilityNode,
  JsonArrayNode,
  JsonDirectionNode,
  JsonDocument,
  JsonFoldNode,
  JsonMemberNode,
  JsonStyleNode,
  JsonObjectNode,
  JsonValueNode,
} from './ast.ts';
import { lex } from './lexer.ts';
import { indexPath, keyPath, readPath, ROOT_PATH } from './path.ts';
import { StyleStatements } from './styles.ts';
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
const STYLE_STATEMENTS = [T.ClassDef, T.Class, T.Style];
const STATEMENT_START = [
  T.Direction,
  ...STYLE_STATEMENTS,
  T.FoldPath,
  T.AccTitle,
  T.AccDescr,
  ...LINE_END,
];
const LINE_START = [...VALUE_START, ...STATEMENT_START];
const DIRECTION_VALUE = [T.DirectionValue];
/** A class name: what `classDef` defines and `class` applies. */
const CLASS_NAME = /^[A-Za-z_][\w-]*$/;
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
  [T.ClassDef]: '`classDef`',
  [T.Class]: '`class`',
  [T.Style]: '`style`',
  [T.ClassNames]: 'a class name',
  [T.Paths]: 'a path',
  [T.Path]: 'a path',
  [T.ClassName]: 'a class name',
  [T.Styles]: 'styles',
  [T.FoldPath]: 'a path',
  [T.FoldData]: '`@{ … }`',
  [T.AccTitle]: '`accTitle`',
  [T.AccDescr]: '`accDescr`',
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
  /** The last `accTitle` and `accDescr` values. */
  private accTitle = '';
  private accDescr = '';
  private readonly styles = new StyleStatements();
  /** The end of the last token a statement's part consumed. */
  private lastEnd = 0;

  constructor(
    private readonly src: string,
    private readonly options: JsonParseOptions
  ) {
    const { pre, probe } = parsePreamble(src, options, this.st, PROBE_FOLLOWS);
    this.pre = pre;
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
    let stopped = true;
    try {
      const header = this.header();
      children.push({ id: 'header', type: 'Header', range: header });
      st.statement('header', header);
      const read = this.document();
      root = read.value;
      // An object or an array has its own span, opened in `open`.
      if (read.value.type !== 'object' && read.value.type !== 'array') {
        st.statement('value', read.node.range);
      }
      stopped = false;
    } catch (error) {
      if (error !== STOP) throw error;
      c.recovering();
    }
    const title = pre.frontMatter?.title;
    // After an error, what the paths name is unknown: they are not reported.
    const { classDefs, styled, folded, expanded } = this.styles.resolve(
      root,
      stopped ? undefined : st.diagnostics
    );
    const model: JsonModel = {
      ...(root === undefined ? {} : { root }),
      ...(title === undefined ? {} : { title }),
      direction: this.direction,
      classDefs,
      styled,
      folded,
      expanded,
      accTitle: this.accTitle,
      accDescr: this.accDescr,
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
   * stand between them. Returns the value; a diagram without one is an error (D816).
   */
  private document(): Read {
    const { c } = this;
    let read: Read | undefined;
    for (;;) {
      this.blankLines(read ? STATEMENT_START : LINE_START);
      if (c.at(Kind.EOF)) return read ?? this.expected('a JSON value');
      const statement = this.statement();
      if (!statement) read = this.rootValue(read);
      this.lineEnd(statement);
    }
  }

  /** Line breaks, with `start` tested before each line. */
  private blankLines(start: readonly number[]): void {
    const { c } = this;
    c.tested(start);
    while (c.eat(Kind.Newline)) c.tested(start);
  }

  /** The value of the document; `read`, when set, is one already read before it. */
  private rootValue(read: Read | undefined): Read {
    if (read) this.afterValue();
    const value = this.value({ path: ROOT_PATH, ast: ROOT_PATH, depth: 0 });
    this.children.push(value.node);
    return value;
  }

  /** The line break or the end of the text after a statement or the value. */
  private lineEnd(statement: boolean): void {
    const { c } = this;
    c.tested(LINE_END);
    if (c.at(Kind.Newline) || c.at(Kind.EOF)) return;
    if (!statement) this.afterValue();
    this.expected('the end of the line after the statement');
  }

  /** The statement at the cursor, if one starts there; says whether one did. */
  private statement(): boolean {
    const { c } = this;
    if (c.at(T.Direction)) this.directionStatement();
    else if (STYLE_STATEMENTS.includes(c.kind)) this.styleStatement();
    else if (c.at(T.FoldPath)) this.foldStatement();
    else if (c.at(T.AccTitle) || c.at(T.AccDescr)) this.accessibilityStatement();
    else return false;
    return true;
  }

  /**
   * `ACC_TITLE` or `ACC_DESCR`: `accTitle: …`, `accDescr: …` or `accDescr { … }`, the SVG's
   * `<title>` and `<desc>`. The last one of each wins. An `accDescr {` with no `}` ran to the
   * end of the text: an error.
   */
  private accessibilityStatement(): void {
    const { c } = this;
    const title = c.at(T.AccTitle);
    const kind = title ? 'accTitle' : 'accDescr';
    const image = c.text;
    const range = c.range;
    if (!title && !image.endsWith('}') && /^accDescr[\t ]*\{/.test(image)) {
      this.fail('the `accDescr {` has no closing `}`', {
        start: range.start,
        end: range.start + kind.length,
      });
    }
    const text = title ? accTitleValue(image) : accDescrValue(image);
    c.next();
    const node: JsonAccessibilityNode = {
      id: this.ids.statement(kind),
      type: title ? 'AccTitle' : 'AccDescr',
      range,
      text,
    };
    this.children.push(node);
    this.st.statement(kind, range);
    if (title) this.accTitle = text;
    else this.accDescr = text;
  }

  private afterValue(): never {
    return this.fail(`unexpected ${this.found()} after the JSON value; ${ONE_VALUE}`);
  }

  /** `DIRECTION DIRECTION_VALUE`: the last one wins; `TD` is `TB` (D825). */
  private directionStatement(): void {
    const { c } = this;
    const start = c.start;
    c.next();
    c.tested(DIRECTION_VALUE);
    if (!c.at(T.DirectionValue)) this.expected('`TB`, `TD`, `BT`, `LR` or `RL` after `direction`');
    // `TD` means `TB`, as in flowchart (D825).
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

  /**
   * `FOLD_PATH FOLD_DATA` (#1527, D796): `path@{ view: collapsed }`, the syntax of folded blocks.
   * What the path names is resolved once the value is read.
   */
  private foldStatement(): void {
    const { c } = this;
    const text = c.text;
    const pathRange = c.range;
    const path = readPath(text);
    if (typeof path !== 'string') this.problem(path);
    c.next();
    c.tested([T.FoldData]);
    const view = foldView(c.text, ['collapsed', 'expanded']);
    if (view === undefined) {
      this.fail(
        '`@{ … }` in a JSON diagram takes only `view: collapsed` or `view: expanded`, which fold or open a subtree'
      );
    }
    const range = { start: pathRange.start, end: c.end };
    c.next();
    this.styles.fold({ path, text, range: pathRange, view });
    const node: JsonFoldNode = { id: this.ids.statement('fold'), type: 'Fold', range, path };
    this.children.push(node);
    this.st.statement('fold', range);
  }

  /**
   * `CLASS_DEF CLASS_NAMES STYLES`, `CLASS PATHS CLASS_NAME` or `STYLE PATH STYLES` (#1525):
   * what it names is resolved once the value is read.
   */
  private styleStatement(): void {
    const { c } = this;
    const kind = c.kind;
    const start = c.start;
    c.next();
    if (kind === T.ClassDef) {
      const names = this.classNames(T.ClassNames);
      const styles = this.styleList();
      this.styles.define(names, styles);
      this.endStyleStatement('ClassDef', 'classDef', start);
      return;
    }
    const paths = this.paths(kind === T.Class ? T.Paths : T.Path);
    if (kind === T.Class) {
      const [className] = this.classNames(T.ClassName);
      for (const p of paths) this.styles.name({ ...p, className: className! });
      this.endStyleStatement('Class', 'class', start);
    } else {
      const styles = this.styleList();
      for (const p of paths) this.styles.name({ ...p, styles });
      this.endStyleStatement('Style', 'style', start);
    }
  }

  private endStyleStatement(type: JsonStyleNode['type'], kind: string, start: number): void {
    const range = { start, end: this.lastEnd };
    this.children.push({ id: this.ids.statement(kind), type, range });
    this.st.statement(kind, range);
  }

  /** The class names of the token `kind` at the cursor, which it consumes: `hot` or `hot,cold`. */
  private classNames(kind: number): string[] {
    const { c } = this;
    c.tested([kind]);
    if (!c.at(kind)) this.expected('a class name');
    const names = kind === T.ClassName ? [c.text] : c.text.split(',');
    for (const name of names) {
      if (!CLASS_NAME.test(name)) {
        this.fail(
          `\`${name}\` is not a class name; a class name is letters, digits, \`_\` and \`-\`, starting with a letter or \`_\``
        );
      }
    }
    this.lastEnd = c.end;
    c.next();
    return names;
  }

  /**
   * The paths of the token `kind` at the cursor, which it consumes: a `class` takes a list, a
   * `style` one path.
   */
  private paths(kind: number): { path: string; text: string; range: Range }[] {
    const { c } = this;
    c.tested([kind]);
    if (!c.at(kind)) this.expected('a path');
    const token = c.text;
    const out: { path: string; text: string; range: Range }[] = [];
    let from = 0;
    while (from <= token.length) {
      const end = kind === T.Paths ? listEnd(token, from) : token.length;
      if (kind === T.Path && listEnd(token, from) < token.length) {
        this.fail('`style` names one path; use `class` and a `classDef` for several');
      }
      const text = token.slice(from, end);
      const path = readPath(text);
      if (typeof path !== 'string') this.problem({ ...path, at: path.at + from });
      const start = c.start + from;
      out.push({ path, text, range: { start, end: start + text.length } });
      from = end + 1;
    }
    this.lastEnd = c.end;
    c.next();
    return out;
  }

  /** The styles at the cursor, split at each comma, which it consumes. */
  private styleList(): string[] {
    const { c } = this;
    c.tested([T.Styles]);
    if (!c.at(T.Styles)) this.expected('the styles, such as `fill:#f96,stroke:#333`');
    const styles = c.text.split(',').map((s) => s.trim());
    this.lastEnd = c.end;
    c.next();
    return styles;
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
      this.fail(`the value is nested deeper than ${MAX_JSON_DEPTH} levels`);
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
    // Under a repeated key the ids go through its `@n`, so no two values share one.
    const id = keyPath(place.ast, key);
    const ast = n === 1 ? id : `${id}@${n}`;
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
        const ast = indexPath(place.ast, items.length);
        const read = this.value({ path, ast, depth: place.depth + 1 });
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

/** Where the path that starts at `from` of a `class` list ends: at a comma outside a quoted key. */
function listEnd(token: string, from: number): number {
  let quoted = false;
  for (let j = from; j < token.length; j++) {
    const ch = token[j];
    if (quoted && ch === '\\') j++;
    else if (ch === '"') quoted = !quoted;
    else if (ch === ',' && !quoted) return j;
  }
  return token.length;
}
