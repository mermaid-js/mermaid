/**
 * Base recursive-descent parser for ZenUML: cursor navigation, error recovery, header,
 * title/accessibility, dividers, participants and groups.
 */
import { DEFAULT_LIMITS, LIMIT_CODES } from '@mermaid-js/core/limits';
import type { Limits } from '@mermaid-js/core/limits';
import { Kind, kindSet, labelRangeIn, ParseState, STOP } from '@mermaid-js/core/parser-kit';
import type { ParseOptions, Probe, Range, TokenCursor } from '@mermaid-js/core/parser-kit';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';
import { accDescrValue, accTitleValue } from '@mermaid-js/shared/parser/common-values';
import { parsePreamble, tokenCursor } from '@mermaid-js/shared/parser/preamble';
import { foundText } from '@mermaid-js/shared/parser/support';
import { ZENUML_INVALID_WIDTH, ZENUML_PARSE, ZENUML_UNCLOSED_BLOCK } from '../codes.ts';
import type { ZenumlDivider, ZenumlParticipantKind, ZenumlStatement } from '../model.ts';
import type {
  ZenumlDividerNode,
  ZenumlGroupNode,
  ZenumlParticipantNode,
  ZenumlStatementNode,
} from './ast.ts';
import {
  annotatorKind,
  decodeComment,
  decodeDivider,
  decodeString,
  ZenumlBuilder,
} from './builder.ts';
import { lex } from './lexer.ts';
import { T, ZENUML_TRIVIA } from './tokens.ts';

export interface ZenumlParseOptions
  extends ParseOptions,
    Partial<Pick<Limits, 'maxEdges' | 'maxNodes' | 'maxDepth'>> {}

export interface NameRead {
  readonly name: string;
  readonly range: Range;
}

/** Text read up to `end`, and the range of its label (D944), if it has one. */
export interface LabelRead {
  readonly text: string;
  readonly end: number;
  readonly labelRange?: Range;
}

/** The `labelRange` property of an AST node, or none. */
export const labelProp = (labelRange: Range | undefined): { labelRange?: Range } =>
  labelRange ? { labelRange } : {};

export interface ParsedBlock {
  readonly statements: ZenumlStatement[];
  readonly children: ZenumlStatementNode[];
  readonly end: number;
}

/** Upper bound for an explicit participant width (`A 120`), preventing unbounded layout or Infinity coordinates. */
const MAX_PARTICIPANT_WIDTH = 2000;

export const HEAD_START = [T.Header, Kind.Newline];

export const STMT_START = [
  T.Title,
  T.AccTitle,
  T.AccDescr,
  T.Divider,
  T.Group,
  T.If,
  T.While,
  T.For,
  T.ForEach,
  T.Loop,
  T.Opt,
  T.Par,
  T.Try,
  T.Critical,
  T.Section,
  T.Ref,
  T.Return,
  T.New,
  T.Annotator,
  T.Stereotype,
  T.Modifier,
  T.Ident,
  T.String,
];

const PROBE_FOLLOWS = /* @__PURE__ */ kindSet(
  T.LBrace,
  T.RBrace,
  T.LParen,
  T.RParen,
  T.Dot,
  T.Comma,
  T.Colon,
  T.Semi,
  T.Equals,
  T.Arrow,
  T.ReturnArrow
);

export const STMT_END = /* @__PURE__ */ kindSet(
  Kind.Newline,
  T.Semi,
  T.RBrace,
  Kind.EOF,
  T.ZenComment
);

const METHOD_NAME_ALLOWED = /* @__PURE__ */ kindSet(
  T.Ident,
  T.String,
  T.As,
  T.Group,
  T.New,
  T.Return,
  T.If,
  T.Else,
  T.While,
  T.For,
  T.ForEach,
  T.Loop,
  T.Opt,
  T.Par,
  T.Try,
  T.Catch,
  T.Finally,
  T.Critical,
  T.Section,
  T.Ref,
  T.Modifier,
  T.Literal,
  T.Header
);

const FOUND_LABELS: Readonly<Record<number, string>> = {
  [Kind.EOF]: 'the end of the text',
  [Kind.Newline]: 'a line break',
  [T.LBrace]: '`{`',
  [T.RBrace]: '`}`',
  [T.LParen]: '`(`',
  [T.RParen]: '`)`',
  [T.Dot]: '`.`',
  [T.Comma]: '`,`',
  [T.Colon]: '`:`',
  [T.Semi]: '`;`',
  [T.Equals]: '`=`',
  [T.Arrow]: '`->`',
  [T.ReturnArrow]: '`-->`',
};

interface MutableParticipantPrefix {
  kind: ZenumlParticipantKind;
  annotator?: string;
  stereotype?: string;
  isStarter?: boolean;
}

interface ParticipantStyle {
  readonly color?: string;
  readonly width?: number;
}

function applyAnnotator(out: MutableParticipantPrefix, raw: string): void {
  const mapped = annotatorKind(raw);
  if (mapped === 'starter') {
    out.isStarter = true;
    if (out.kind === 'participant') out.kind = 'starter';
  } else {
    out.kind = mapped;
    out.annotator = raw;
  }
}

export abstract class ZenumlParserBase {
  protected readonly pre: PreprocessResult;
  protected readonly st = new ParseState();
  protected readonly c: TokenCursor;
  protected readonly probe: Probe | undefined;
  protected readonly builder: ZenumlBuilder;
  protected readonly maxDepth: number;
  protected readonly topAst: ZenumlStatementNode[] = [];
  protected readonly topStmts: ZenumlStatement[] = [];
  protected depthReported = false;
  private pendingComments: string[] = [];

  protected constructor(
    protected readonly src: string,
    protected readonly options: ZenumlParseOptions
  ) {
    const { pre, probe } = parsePreamble(src, options, this.st, PROBE_FOLLOWS);
    this.pre = pre;
    this.probe = probe;
    const tokens = lex(
      src,
      pre.bodyStart,
      pre.directives.map((d) => d.range),
      probe
    );
    this.c = tokenCursor(tokens, probe, ZENUML_TRIVIA);
    this.builder = new ZenumlBuilder(this.st, options.maxNodes, options.maxEdges);
    this.maxDepth = options.maxDepth ?? DEFAULT_LIMITS.maxDepth;
  }

  protected found(): string {
    const k = this.c.kind;
    return FOUND_LABELS[k] ?? foundText(k, this.c.text);
  }

  protected error(message: string, range: Range = this.c.range, code = ZENUML_PARSE): void {
    this.st.diagnostics.error(code, message, range);
  }

  protected fail(message: string, range: Range = this.c.range, code = ZENUML_PARSE): never {
    this.error(message, range, code);
    throw STOP;
  }

  protected takeComment(): string | undefined {
    if (this.pendingComments.length === 0) return undefined;
    const joined = this.pendingComments.join('\n');
    this.pendingComments = [];
    return joined;
  }

  protected clearComments(): void {
    this.pendingComments = [];
  }

  protected peekKind(offset: number): number {
    const { tokens } = this.c;
    let idx = this.c.pos;
    let remaining = offset;
    while (remaining > 0 && idx < tokens.length - 1) {
      idx++;
      while (idx < tokens.length - 1 && ZENUML_TRIVIA[tokens.kind[idx] ?? 0] === 1) idx++;
      remaining--;
    }
    return tokens.kind[idx] ?? Kind.EOF;
  }

  protected skipSeparators(collectComments: boolean, expected?: readonly number[]): void {
    const { c } = this;
    for (;;) {
      if (expected) c.tested(expected);
      if (c.at(Kind.Newline) || c.at(T.Semi)) {
        c.next();
      } else if (c.at(T.ZenComment)) {
        if (collectComments) this.pendingComments.push(decodeComment(c.text));
        c.next();
      } else if (c.at(T.Wrapper)) {
        c.next();
      } else {
        break;
      }
    }
  }

  protected skipNewlines(): void {
    const { c } = this;
    while (c.at(Kind.Newline) || c.at(T.Wrapper)) c.next();
  }

  protected recoverStatement(): void {
    const { c } = this;
    c.recovering();
    while (!c.at(Kind.Newline) && !c.at(T.Semi) && !c.at(T.RBrace) && !c.at(Kind.EOF)) {
      c.next();
    }
    if (c.at(Kind.Newline) || c.at(T.Semi)) c.next();
  }

  protected readStringToken(): NameRead {
    const { c } = this;
    const range = c.range;
    const decoded = decodeString(c.text);
    if (decoded.unclosed) this.builder.reportUnclosedString(range);
    c.next();
    return { name: decoded.value, range };
  }

  protected readName(what: string): NameRead {
    const { c } = this;
    if (c.at(T.Ident)) {
      const range = c.range;
      const name = c.text;
      c.next();
      return { name, range };
    }
    if (c.at(T.String)) return this.readStringToken();
    return this.fail(`Expected ${what}, got ${this.found()}.`);
  }

  protected readMethodName(): string {
    const { c } = this;
    if (METHOD_NAME_ALLOWED[c.kind] !== 1) {
      this.fail(`Expected a method name after \`.\`, got ${this.found()}.`);
    }
    if (c.at(T.String)) return this.readStringToken().name;
    const name = c.text;
    c.next();
    return name;
  }

  /** The text between `(` and its `)`; its label range is that text without its blanks. */
  protected readParenText(what: string): LabelRead {
    const { c } = this;
    if (!c.at(T.LParen)) this.fail(`Expected \`(\` for ${what}, got ${this.found()}.`);
    const openEnd = c.end;
    const openRange = c.range;
    c.next();
    let depth = 1;
    while (!c.at(Kind.EOF) && depth > 0) {
      if (c.at(T.LParen)) {
        depth++;
      } else if (c.at(T.RParen)) {
        depth--;
        if (depth === 0) {
          const closeStart = c.start;
          const closeEnd = c.end;
          c.next();
          const labelRange = labelRangeIn(this.src, { start: openEnd, end: closeStart });
          return { text: this.src.slice(openEnd, closeStart).trim(), end: closeEnd, labelRange };
        }
      } else if (c.at(T.String)) {
        const decoded = decodeString(c.text);
        if (decoded.unclosed) this.builder.reportUnclosedString(c.range);
      }
      c.next();
    }
    this.error(`Unclosed \`(\` in ${what}; expected \`)\`.`, openRange);
    return { text: this.src.slice(openEnd, c.start).trim(), end: c.start };
  }

  protected readAsyncLabel(): LabelRead {
    const { c } = this;
    let end = c.start;
    if (!c.at(T.Colon)) return { text: '', end };
    end = c.end;
    c.next();
    if (c.at(T.AsyncText)) {
      const text = c.text.trim();
      const labelRange = labelRangeIn(this.src, c.range);
      end = c.end;
      c.next();
      return { text, end, labelRange };
    }
    return { text: '', end };
  }

  protected assertStmtEnd(what: string): void {
    if (STMT_END[this.c.kind] !== 1) {
      this.fail(`Unexpected ${this.found()} after ${what}.`);
    }
  }

  protected skipBalancedBlock(): number {
    const { c } = this;
    let open = 1;
    while (!c.at(Kind.EOF) && open > 0) {
      if (c.at(T.LBrace)) open++;
      else if (c.at(T.RBrace)) open--;
      const end = c.end;
      c.next();
      if (open === 0) return end;
    }
    return c.start;
  }

  protected reportDepthLimit(depth: number, range: Range): void {
    if (this.depthReported) return;
    this.depthReported = true;
    this.error(
      `The diagram is nested ${depth} deep here, over the limit of ${this.maxDepth}. The limit is set by the page or app that renders the diagram.`,
      range,
      LIMIT_CODES.maxDepth
    );
  }

  private isHeaderSkip(): boolean {
    const { c } = this;
    return c.at(Kind.Newline) || c.at(T.ZenComment) || c.at(T.Wrapper);
  }

  private isHeaderEnd(): boolean {
    const { c } = this;
    return c.at(Kind.Newline) || c.at(T.Semi) || c.at(Kind.EOF) || c.at(T.ZenComment);
  }

  protected parseHeader(): void {
    const { c } = this;
    for (;;) {
      c.tested(HEAD_START);
      if (!this.isHeaderSkip()) break;
      c.next();
    }
    if (!c.at(T.Header)) {
      this.error(`Expected \`zenuml\` to start the diagram, got ${this.found()}.`);
      return;
    }
    const range = c.range;
    c.next();
    this.topAst.push({ id: 'header', type: 'ZenumlHeader', range });
    this.st.statement('header', range);
    if (!this.isHeaderEnd()) {
      this.error(`Expected a line break after \`zenuml\`, got ${this.found()}.`);
      this.recoverStatement();
    }
  }

  protected parseTitle(outAst: ZenumlStatementNode[]): void {
    this.clearComments();
    const { c } = this;
    const start = c.start;
    let end = c.end;
    c.next();
    let text = '';
    if (c.at(T.TitleText)) {
      text = c.text.trim();
      end = c.end;
      c.next();
    }
    this.builder.title = text;
    const range = { start, end };
    outAst.push({ id: this.builder.stmtAstId(), type: 'ZenumlTitle', range, text });
    this.st.statement('title', range);
  }

  protected parseAccTitle(outAst: ZenumlStatementNode[]): void {
    this.clearComments();
    const range = this.c.range;
    const text = accTitleValue(this.c.text);
    this.c.next();
    this.builder.accTitle = text;
    outAst.push({ id: this.builder.stmtAstId(), type: 'ZenumlAccTitle', range, text });
    this.st.statement('accTitle', range);
  }

  protected parseAccDescr(outAst: ZenumlStatementNode[]): void {
    this.clearComments();
    const range = this.c.range;
    const raw = this.c.text;
    this.c.next();
    if (/^accDescr[\t ]*\{/.test(raw) && !raw.trimEnd().endsWith('}')) {
      this.st.diagnostics.error(
        ZENUML_UNCLOSED_BLOCK,
        'Unclosed `accDescr {` block: expected a closing `}`.',
        range
      );
      return;
    }
    const text = accDescrValue(raw);
    this.builder.accDescr = text;
    outAst.push({ id: this.builder.stmtAstId(), type: 'ZenumlAccDescr', range, text });
    this.st.statement('accDescr', range);
  }

  protected parseDivider(outStmts: ZenumlStatement[], outAst: ZenumlStatementNode[]): void {
    const comment = this.takeComment();
    const range = this.c.range;
    const label = decodeDivider(this.c.text);
    this.c.next();
    const ast = this.builder.dividerAstId();
    const labelRange = this.dividerLabel(range);
    const stmt: ZenumlDivider = {
      kind: 'divider',
      ast,
      label,
      ...(comment !== undefined ? { comment } : {}),
    };
    outStmts.push(stmt);
    const node: ZenumlDividerNode = {
      id: ast,
      type: 'ZenumlDivider',
      range,
      label,
      ...(comment !== undefined ? { comment } : {}),
      ...labelProp(label === '' ? undefined : labelRange),
    };
    outAst.push(node);
    this.st.statement('divider', range);
  }

  /** The label range of a divider token: {@link decodeDivider}'s text, where it stands. */
  private dividerLabel(token: Range): Range {
    let { start, end } = labelRangeIn(this.src, token);
    if (this.src.startsWith('==', start)) start += 2;
    if (end - start >= 2 && this.src.startsWith('==', end - 2)) end -= 2;
    return labelRangeIn(this.src, { start, end });
  }

  protected parseStarterCall(outAst: ZenumlStatementNode[]): void {
    this.clearComments();
    const { c } = this;
    const start = c.start;
    c.next(); // @Starter
    c.next(); // (
    const target = this.readName('a starter participant name');
    let end = target.range.end;
    if (c.at(T.RParen)) {
      end = c.end;
      c.next();
    } else {
      this.error(`Expected \`)\` after starter participant, got ${this.found()}.`);
    }
    const ast = this.builder.setStarter(target.name, target.range);
    const range = { start, end };
    outAst.push({
      id: ast,
      type: 'ZenumlStarter',
      range,
      name: target.name,
      nameRange: target.range,
    });
    this.st.statement('starter', range);
  }

  private readParticipantPrefixes(): MutableParticipantPrefix {
    const { c } = this;
    const out: MutableParticipantPrefix = { kind: 'participant' };
    while (c.at(T.Annotator) || c.at(T.Stereotype)) {
      if (c.at(T.Stereotype)) out.stereotype = c.text.slice(2, -2).trim();
      else applyAnnotator(out, c.text.slice(1));
      c.next();
    }
    return out;
  }

  private readParticipantWidth(): number | undefined {
    const { c } = this;
    const raw = Number(c.text);
    if (Number.isFinite(raw) && raw > 0 && raw <= MAX_PARTICIPANT_WIDTH) return raw;
    const shown = c.text.length > 32 ? `${c.text.slice(0, 32)}…` : c.text;
    this.st.diagnostics.warning(
      ZENUML_INVALID_WIDTH,
      `Participant width \`${shown}\` is outside the allowed range (1–${MAX_PARTICIPANT_WIDTH}) and was ignored.`,
      { start: c.start, end: c.end }
    );
    return undefined;
  }

  private readParticipantStyle(initialEnd: number): {
    readonly style: ParticipantStyle;
    readonly end: number;
  } {
    const { c } = this;
    const style: { color?: string; width?: number } = {};
    let end = initialEnd;
    while (c.at(T.Color) || c.at(T.Number)) {
      if (c.at(T.Color)) style.color = c.text;
      else {
        const width = this.readParticipantWidth();
        if (width !== undefined) style.width = width;
      }
      end = c.end;
      c.next();
    }
    return { style, end };
  }

  protected parseParticipantDecl(
    groupId: string | undefined,
    outAst: ZenumlStatementNode[]
  ): string {
    this.clearComments();
    const start = this.c.start;
    const prefixes = this.readParticipantPrefixes();
    const nameRead = this.readName('a participant name');
    const aliasRead = this.c.eat(T.As) ? this.readAlias() : undefined;
    const { style, end } = this.readParticipantStyle(aliasRead?.end ?? nameRead.range.end);

    this.assertStmtEnd('participant declaration');
    const attrs = { ...prefixes, ...style };
    const decl = this.builder.declareParticipant({
      id: nameRead.name,
      ...(aliasRead !== undefined ? { label: aliasRead.text } : {}),
      ...attrs,
      ...(groupId !== undefined ? { groupId } : {}),
      nameRange: nameRead.range,
    });

    const range = { start, end };
    const node: ZenumlParticipantNode = {
      id: decl.ast,
      type: 'ZenumlParticipant',
      range,
      name: nameRead.name,
      nameRange: nameRead.range,
      label: decl.label,
      ...attrs,
      ...labelProp(aliasRead?.labelRange),
    };
    outAst.push(node);
    this.st.statement('participant', range);
    return nameRead.name;
  }

  private readAlias(): LabelRead {
    const { c } = this;
    if (c.at(T.String)) {
      const s = this.readStringToken();
      return { text: s.name, end: s.range.end, labelRange: labelRangeIn(this.src, s.range) };
    }
    if (!c.at(T.Ident)) {
      this.fail(`Expected a participant alias after \`as\`, got ${this.found()}.`);
    }
    const start = c.start;
    let end = c.end;
    c.next();
    while (c.at(T.Ident)) {
      end = c.end;
      c.next();
    }
    return { text: this.src.slice(start, end).trim(), end, labelRange: { start, end } };
  }

  /**
   * `group` and its name words and colour. The name's label range spans its words: one word, or
   * plain words with only blanks between them (not quotes or a colour).
   */
  private readGroupHeader(): {
    readonly header: { readonly label?: string; readonly color?: string };
    readonly labelRange?: Range;
  } {
    const { c } = this;
    const header: { label?: string; color?: string } = {};
    const words: { range: Range; ident: boolean }[] = [];
    while (c.at(T.Ident) || c.at(T.String) || c.at(T.Color)) {
      if (c.at(T.Color)) {
        header.color = c.text;
        c.next();
        continue;
      }
      const ident = c.at(T.Ident);
      const read = this.readName('a group name');
      header.label = header.label === undefined ? read.name : `${header.label} ${read.name}`;
      words.push({ range: read.range, ident });
    }
    return { header, ...labelProp(this.groupNameRange(words)) };
  }

  /** The label range of a group's name words: one word, or plain words with only blanks between. */
  private groupNameRange(words: readonly { range: Range; ident: boolean }[]): Range | undefined {
    const first = words[0];
    const last = words.at(-1);
    if (!first || !last) return undefined;
    const gap = (w: { range: Range }, i: number): string =>
      this.src.slice(words[i - 1]?.range.end ?? w.range.start, w.range.start);
    const plain = words.every((w, i) => w.ident && /^\s*$/.test(gap(w, i)));
    if (words.length > 1 && !plain) return undefined;
    return labelRangeIn(this.src, { start: first.range.start, end: last.range.end });
  }

  private parseGroupBody(
    groupId: string,
    openRange: Range
  ): {
    readonly participants: string[];
    readonly children: ZenumlParticipantNode[];
    readonly end: number;
  } {
    const { c } = this;
    const participants: string[] = [];
    const children: ZenumlParticipantNode[] = [];
    for (;;) {
      this.skipSeparators(false);
      if (c.at(Kind.EOF) || c.at(T.RBrace)) break;
      try {
        participants.push(this.parseParticipantDecl(groupId, children as ZenumlStatementNode[]));
      } catch (err) {
        if (err !== STOP) throw err;
        this.recoverStatement();
      }
    }
    if (c.at(T.RBrace)) {
      const end = c.end;
      c.next();
      return { participants, children, end };
    }
    this.error('Unclosed `group` block; expected `}`.', openRange, ZENUML_UNCLOSED_BLOCK);
    return { participants, children, end: c.start };
  }

  protected parseGroup(depth: number, outAst: ZenumlStatementNode[]): void {
    this.clearComments();
    const { c } = this;
    const start = c.start;
    c.next(); // group
    const { header, labelRange } = this.readGroupHeader();
    this.skipNewlines();
    if (!c.at(T.LBrace)) {
      this.fail(`Expected \`{\` to open \`group\`, got ${this.found()}.`);
    }
    const openRange = c.range;
    const span = this.st.beginStatement('group', start);
    c.next();
    const groupId = this.builder.groupAstId();
    if (depth + 1 > this.maxDepth) {
      this.reportDepthLimit(depth + 1, openRange);
      this.st.endStatement(span, this.skipBalancedBlock());
      return;
    }
    const { participants, children, end } = this.parseGroupBody(groupId, openRange);
    this.st.endStatement(span, end);
    this.builder.addGroup({ id: groupId, ...header, participants, ast: groupId });
    const node: ZenumlGroupNode = {
      id: groupId,
      type: 'ZenumlGroup',
      range: { start, end },
      ...header,
      ...labelProp(labelRange),
      children,
    };
    outAst.push(node);
  }
}
