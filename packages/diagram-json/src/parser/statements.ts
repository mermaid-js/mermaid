import type { Dir } from '@mermaid-js/core/layout';
import { AstIds, Kind, STOP } from '@mermaid-js/core/parser-kit';
import type { ParseState, Range, TokenCursor } from '@mermaid-js/core/parser-kit';
import { accDescrValue, accTitleValue } from '@mermaid-js/shared/parser/common-values';
import { foldView } from '@mermaid-js/shared/parser/fold';
import { JSON_PARSE } from '../codes.ts';
import type { JsonModel, JsonValue } from '../model.ts';
import type {
  JsonAccessibilityNode,
  JsonDirectionNode,
  JsonDocument,
  JsonFoldNode,
  JsonStyleNode,
} from './ast.ts';
import { readPath } from './path.ts';
import { StyleStatements } from './styles.ts';
import type { TextProblem } from './text.ts';
import { T } from './tokens.ts';

export const LINE_END = [Kind.Newline, Kind.EOF];
const STYLE_STATEMENTS = [T.ClassDef, T.Class, T.Style];
export const STATEMENT_START = [
  T.Direction,
  ...STYLE_STATEMENTS,
  T.FoldPath,
  T.AccTitle,
  T.AccDescr,
  ...LINE_END,
];
const DIRECTION_VALUE = [T.DirectionValue];
/** A class name: what `classDef` defines and `class` applies. */
const CLASS_NAME = /^[A-Za-z_][\w-]*$/;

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

/**
 * Shared statement parser for `json` and `yaml` diagrams: `direction`, `classDef`, `class`,
 * `style`, `<path>@{ view: … }`, `accTitle` and `accDescr`, plus error reporting and model
 * assembly via {@link StyleStatements}.
 */
export class StatementParser {
  readonly ids = new AstIds();
  readonly styles = new StyleStatements();
  direction: Dir = 'LR';
  accTitle = '';
  accDescr = '';
  private lastEnd = 0;

  constructor(
    readonly c: TokenCursor,
    readonly st: ParseState,
    readonly children: JsonDocument['children'],
    private readonly errorPrefix: string,
    private readonly diagramLabel: string
  ) {}

  /** How an error message names the token at the cursor. */
  found(): string {
    const { c } = this;
    if (c.kind !== Kind.Error) return FOUND[c.kind] ?? 'this text';
    const text = c.text;
    return `\`${text.length > 24 ? `${text.slice(0, 24)}…` : text}\``;
  }

  /**
   * Report the first problem and stop the parse. Its range gives the line and the column, which
   * the pipeline's error and an editor show (`MermaidError.line`, `.column`).
   */
  fail(message: string, range: Range = this.c.range): never {
    this.st.diagnostics.error(JSON_PARSE, `${this.errorPrefix}: ${message}.`, range);
    throw STOP;
  }

  expected(what: string, hint = ''): never {
    return this.fail(`expected ${what}, got ${this.found()}${hint}`);
  }

  /** A problem inside the token at the cursor. */
  problem(p: TextProblem): never {
    const start = this.c.start + p.at;
    return this.fail(p.message, { start, end: start + p.length });
  }

  /** Line breaks, with `start` tested before each line. */
  blankLines(start: readonly number[]): void {
    const { c } = this;
    c.tested(start);
    while (c.eat(Kind.Newline)) c.tested(start);
  }

  /** The line break or the end of the text after a statement or the value. */
  lineEnd(statement: boolean, onValueTrailing?: () => never): void {
    const { c } = this;
    c.tested(LINE_END);
    if (c.at(Kind.Newline) || c.at(Kind.EOF)) return;
    if (!statement && onValueTrailing) onValueTrailing();
    this.expected('the end of the line after the statement');
  }

  /** Parse all statements before a YAML body (up to `Kind.EOF` or `stopAt` where the body starts). */
  parseBeforeBody(stopAt = Infinity): void {
    const { c } = this;
    for (;;) {
      this.blankLines(STATEMENT_START);
      if (c.at(Kind.EOF) || c.start >= stopAt) return;
      const ok = this.statement();
      if (!ok) this.expected('a statement');
      this.lineEnd(true);
      if (!c.eat(Kind.Newline)) return;
    }
  }

  /** The statement at the cursor, if one starts there; says whether one did. */
  statement(): boolean {
    const { c } = this;
    if (c.at(T.Direction)) this.directionStatement();
    else if (STYLE_STATEMENTS.includes(c.kind)) this.styleStatement();
    else if (c.at(T.FoldPath)) this.foldStatement();
    else if (c.at(T.AccTitle) || c.at(T.AccDescr)) this.accessibilityStatement();
    else return false;
    return true;
  }

  /**
   * Resolve collected styles and folds against `root` (skipping path warnings when parsing failed)
   * and build the shared `JsonModel`.
   */
  model(root: JsonValue | undefined, title: string | undefined): JsonModel {
    const { classDefs, styled, folded, expanded } = this.styles.resolve(
      root,
      root === undefined ? undefined : this.st.diagnostics
    );
    return {
      ...(root === undefined ? {} : { root }),
      ...(title === undefined ? {} : { title }),
      direction: this.direction,
      classDefs,
      styled,
      folded,
      expanded,
      accTitle: this.accTitle,
      accDescr: this.accDescr,
      warnings: this.st.diagnostics.list.filter((d) => d.severity === 'warning'),
    };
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

  /** `DIRECTION DIRECTION_VALUE`: the last one wins; `TD` is `TB` (D846). */
  private directionStatement(): void {
    const { c } = this;
    const start = c.start;
    c.next();
    c.tested(DIRECTION_VALUE);
    if (!c.at(T.DirectionValue)) this.expected('`TB`, `TD`, `BT`, `LR` or `RL` after `direction`');
    // `TD` means `TB`, as in flowchart (D846).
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
        `\`@{ … }\` in a ${this.diagramLabel} diagram takes only \`view: collapsed\` or \`view: expanded\`, which fold or open a subtree`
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
      this.endStyleStatement('ClassDef', 'classDef', start, {
        classes: names,
        declarations: styles,
      });
      return;
    }
    const paths = this.paths(kind === T.Class ? T.Paths : T.Path);
    const targets = paths.map((p) => p.path);
    if (kind === T.Class) {
      const [className] = this.classNames(T.ClassName);
      for (const p of paths) this.styles.name({ ...p, className: className! });
      this.endStyleStatement('Class', 'class', start, { targets, classes: [className!] });
    } else {
      const styles = this.styleList();
      for (const p of paths) this.styles.name({ ...p, styles });
      this.endStyleStatement('Style', 'style', start, { targets, declarations: styles });
    }
  }

  private endStyleStatement(
    type: JsonStyleNode['type'],
    kind: string,
    start: number,
    styleSource: JsonStyleNode['styleSource']
  ): void {
    const range = { start, end: this.lastEnd };
    this.children.push({ id: this.ids.statement(kind), type, range, styleSource });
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
