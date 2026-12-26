/**
 * Base recursive-descent parser for ZenUML: cursor navigation, error recovery, header,
 * title/accessibility, dividers, participants and groups.
 */
import { DEFAULT_LIMITS, LIMIT_CODES } from '@mermaid-js/core/limits';
import type { Limits } from '@mermaid-js/core/limits';
import { Kind, kindSet, ParseState, STOP } from '@mermaid-js/core/parser-kit';
import type { ParseOptions, Probe, Range, TokenCursor } from '@mermaid-js/core/parser-kit';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';
import { accDescrValue, accTitleValue } from '@mermaid-js/shared/parser/common-values';
import { parsePreamble, tokenCursor } from '@mermaid-js/shared/parser/preamble';
import { foundText } from '@mermaid-js/shared/parser/support';
import {
  ZENUML_INCOMPLETE,
  ZENUML_INVALID_WIDTH,
  ZENUML_PARSE,
  ZENUML_INVALID_GROUP_COLOR,
  ZENUML_UNCLOSED_BLOCK,
} from '../codes.ts';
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
  T.LBrace,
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

/** Tokens that start a participant declaration: several may share a line (`A B C`). */
const PARTICIPANT_START = /* @__PURE__ */ kindSet(T.Ident, T.String, T.Annotator, T.Stereotype);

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

  /** Whether the current statement reaches the end, allowing trailing blank lines. */
  protected atEditableEnd(pos = this.c.pos): boolean {
    const { tokens } = this.c;
    for (let i = pos; i < tokens.length; i++) {
      const kind = tokens.kind[i] ?? Kind.EOF;
      if (kind === Kind.EOF) return true;
      if (kind !== Kind.Newline && ZENUML_TRIVIA[kind] !== 1) return false;
    }
    return true;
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

  /** The `[emoji]` token right before the current token (spaces allowed between), as written. */
  protected emojiBefore(): string | undefined {
    const { tokens, pos } = this.c;
    let idx = pos - 1;
    while (idx >= 0 && tokens.kind[idx] === Kind.Space) idx--;
    if (idx < 0 || tokens.kind[idx] !== T.Emoji) return undefined;
    return tokens.source.slice(tokens.start[idx] ?? 0, tokens.end[idx] ?? 0);
  }

  /** Preserves source shortcodes skipped as trivia without adding skipped comments to a label. */
  protected leadingLabelEmoji(): string {
    const { tokens, pos } = this.c;
    const glyphs: string[] = [];
    for (let i = pos - 1; i >= 0 && ZENUML_TRIVIA[tokens.kind[i]!] === 1; i--) {
      if (tokens.kind[i] === T.Emoji) {
        glyphs.push(this.src.slice(tokens.start[i], tokens.end[i]));
      }
    }
    return glyphs.reverse().join(' ');
  }

  /** Reads a name; a `[emoji]` before it is recorded for a participant unless `participant` is false. */
  protected readName(what: string, participant = true): NameRead {
    const { c } = this;
    const emoji = this.emojiBefore();
    let read: NameRead;
    if (c.at(T.Ident)) {
      read = { name: c.text, range: c.range };
      c.next();
    } else if (c.at(T.String)) {
      read = this.readStringToken();
    } else {
      return this.fail(`Expected ${what}, got ${this.found()}.`);
    }
    if (participant && emoji !== undefined)
      this.builder.noteEmoji(read.name, emoji.slice(1, -1).trim());
    return read;
  }

  protected readMethodName(): string {
    const { c } = this;
    if (METHOD_NAME_ALLOWED[c.kind] !== 1) {
      this.fail(`Expected a method name after \`.\`, got ${this.found()}.`);
    }
    const emoji = this.emojiBefore() ?? '';
    if (c.at(T.String)) return emoji + this.readStringToken().name;
    const name = c.text;
    c.next();
    return emoji + name;
  }

  private matchedParens?: Set<number>;
  private hasClosingParen(open: number): boolean {
    if (!this.matchedParens) {
      const stack: number[] = [];
      this.matchedParens = new Set();
      const { tokens } = this.c;
      for (let i = open; i < tokens.length; i++) {
        if (tokens.kind[i] === T.LParen) stack.push(i);
        if (tokens.kind[i] === T.RParen && stack.length) this.matchedParens.add(stack.pop()!);
      }
    }
    return this.matchedParens.has(open);
  }
  protected readParenText(
    what: string,
    rejectOpenAtEof = false
  ): { readonly text: string; readonly end: number } {
    const { c } = this;
    if (!c.at(T.LParen)) this.fail(`Expected \`(\` for ${what}, got ${this.found()}.`);
    const matched = this.hasClosingParen(c.pos);
    const openEnd = c.end;
    const openRange = c.range;
    c.next();
    let depth = 1;
    let firstLineBreak: number | undefined;
    while (!c.at(Kind.EOF) && depth > 0) {
      if (c.at(Kind.Newline) && !matched) {
        firstLineBreak = c.pos;
        break;
      }
      if (c.at(T.RParen) && depth === 1) {
        const closeStart = c.start;
        const closeEnd = c.end;
        c.next();
        return { text: this.src.slice(openEnd, closeStart).trim(), end: closeEnd };
      }
      depth += this.argumentParenDelta();
      c.next();
    }
    // A missing closing parenthesis cannot consume all subsequent statements.
    if (firstLineBreak !== undefined) c.pos = firstLineBreak;
    const message = `Unclosed \`(\` in ${what}; expected \`)\`.`;
    if (rejectOpenAtEof && firstLineBreak === undefined) {
      this.error(message, openRange);
    } else {
      this.st.diagnostics.warning(ZENUML_INCOMPLETE, message, openRange);
    }
    return { text: this.src.slice(openEnd, c.start).trim(), end: c.start };
  }

  private argumentParenDelta(): number {
    const { c } = this;
    if (c.at(T.LParen)) return 1;
    if (c.at(T.RParen)) return -1;
    if (c.at(T.String) && decodeString(c.text).unclosed) this.builder.reportUnclosedString(c.range);
    return 0;
  }

  protected readAsyncLabel(): { readonly label: string; readonly end: number } {
    const { c } = this;
    let end = c.start;
    if (!c.at(T.Colon)) return { label: '', end };
    end = c.end;
    c.next();
    if (c.at(T.AsyncText)) {
      const label = c.text.trim();
      end = c.end;
      c.next();
      return { label, end };
    }
    return { label: '', end };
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
    };
    outAst.push(node);
    this.st.statement('divider', range);
  }

  protected parseStarterCall(outAst: ZenumlStatementNode[]): void {
    this.clearComments();
    const { c } = this;
    const start = c.start;
    c.next(); // @Starter
    c.next(); // (
    this.skipNewlines();
    const target = this.readName('a starter participant name');
    let end = target.range.end;
    this.skipNewlines();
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
    outAst: ZenumlStatementNode[],
    allowAnonymousSection = false
  ): string {
    this.clearComments();
    const start = this.c.start;
    const prefixes = this.readParticipantPrefixes();
    const nameRead = this.readName('a participant name');
    const aliasRead = this.c.eat(T.As) ? this.readAliasOrIncomplete() : undefined;
    const { style, end } = this.readParticipantStyle(aliasRead?.end ?? nameRead.range.end);

    if (this.c.text === '-' && this.atEditableEnd(this.c.pos + 1)) {
      this.st.diagnostics.warning(ZENUML_INCOMPLETE, 'Incomplete message arrow.', this.c.range);
      this.c.next();
    }
    if (PARTICIPANT_START[this.c.kind] !== 1 && !(allowAnonymousSection && this.c.at(T.LBrace))) {
      this.assertStmtEnd('participant declaration');
    }
    const attrs = { ...prefixes, ...style };
    const after =
      groupId === undefined && outAst === this.topAst ? this.topStmts.at(-1) : undefined;
    const lateAlias =
      after && aliasRead && !attrs.isStarter && Object.keys(style).length === 0
        ? { after: after.ast, previous: this.builder.participantBeforeDeclaration(nameRead.name) }
        : undefined;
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
    };
    outAst.push(node);
    if (lateAlias && aliasRead) {
      this.builder.lateAliases.push({
        ...lateAlias,
        ast: decl.ast,
        name: nameRead.name,
        label: aliasRead.text,
      });
    }
    this.st.statement('participant', range);
    return nameRead.name;
  }

  /** `A as` at the end of the text: the alias is still being typed, so `A` is declared as is. */
  private readAliasOrIncomplete(): { readonly text: string; readonly end: number } | undefined {
    if (!this.atEditableEnd()) return this.readAlias();
    this.st.diagnostics.warning(
      ZENUML_INCOMPLETE,
      `Expected a participant alias after \`as\`, got ${this.found()}.`,
      this.c.range
    );
    return undefined;
  }

  private readAlias(): { readonly text: string; readonly end: number } {
    const { c } = this;
    if (c.at(T.String)) {
      const s = this.readStringToken();
      return { text: s.name, end: s.range.end };
    }
    if (!c.at(T.Ident)) {
      this.fail(`Expected a participant alias after \`as\`, got ${this.found()}.`);
    }
    const text = c.text;
    const end = c.end;
    c.next();
    return { text, end };
  }

  private readGroupHeader(): { readonly label?: string; readonly color?: string } {
    const { c } = this;
    const header: { label?: string; color?: string } = {};
    while (c.at(T.Ident) || c.at(T.String) || c.at(T.Color) || c.text === '#') {
      if (c.at(T.Color) || c.text === '#') {
        const color = this.readGroupColor();
        if (color !== undefined) header.color = color;
      } else {
        const emoji = this.emojiBefore();
        const read = this.readName('a group name', false);
        const part = emoji === undefined ? read.name : `${emoji} ${read.name}`;
        header.label = header.label === undefined ? part : `${header.label} ${part}`;
      }
    }
    return header;
  }

  private readGroupColor(): string | undefined {
    const { c } = this;
    const start = c.start;
    let end = c.end;
    c.next();
    while (c.start === end && (c.at(T.Ident) || c.at(T.Number))) {
      end = c.end;
      c.next();
    }
    const color = this.src.slice(start, end);
    if (/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(color)) {
      return color;
    }
    this.st.diagnostics.warning(
      ZENUML_INVALID_GROUP_COLOR,
      'invalid group color: expected a CSS hex color',
      { start, end }
    );
    return undefined;
  }

  private parseGroupBody(
    groupId: string,
    openRange: Range,
    depth: number,
    recovered: ZenumlStatementNode[]
  ): {
    readonly participants: string[];
    readonly children: ZenumlParticipantNode[];
    readonly end: number;
    readonly closed: boolean;
  } {
    const { c } = this;
    const participants: string[] = [];
    const children: ZenumlParticipantNode[] = [];
    const nested = this.parseGroupMembers(groupId, depth, recovered, participants, children);
    if (c.at(T.RBrace)) {
      if (nested)
        this.st.diagnostics.warning(
          ZENUML_INCOMPLETE,
          'Participant groups cannot nest. Recovered the nested declaration as a separate group.',
          c.range
        );
      const end = c.end;
      c.next();
      return { participants, children, end, closed: !nested };
    }
    this.st.diagnostics.warning(
      ZENUML_INCOMPLETE,
      'Unclosed `group` block; expected `}`.',
      openRange
    );
    return { participants, children, end: c.start, closed: false };
  }

  private parseGroupMembers(
    groupId: string,
    depth: number,
    recovered: ZenumlStatementNode[],
    participants: string[],
    children: ZenumlParticipantNode[]
  ): boolean {
    const { c } = this;
    let nested = false;
    for (;;) {
      this.skipSeparators(false);
      if (c.at(Kind.EOF) || c.at(T.RBrace)) break;
      const group = c.at(T.Group);
      nested ||= group;
      try {
        if (group) this.parseGroup(depth + 1, recovered);
        else this.addGroupParticipant(nested ? undefined : groupId, children, participants);
      } catch (err) {
        if (err !== STOP) throw err;
        this.recoverStatement();
      }
    }
    return nested;
  }

  private addGroupParticipant(
    groupId: string | undefined,
    children: ZenumlParticipantNode[],
    participants: string[]
  ): void {
    const id = this.parseParticipantDecl(groupId, children);
    if (groupId !== undefined) participants.push(id);
  }

  protected parseGroup(depth: number, outAst: ZenumlStatementNode[]): void {
    this.clearComments();
    const { c } = this;
    const start = c.start;
    c.next(); // group
    const header = this.readGroupHeader();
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
    const recovered: ZenumlStatementNode[] = [];
    const { participants, children, end, closed } = this.parseGroupBody(
      groupId,
      openRange,
      depth,
      recovered
    );
    this.st.endStatement(span, end);
    if (closed || participants.length > 0) {
      this.builder.addGroup({ id: groupId, ...header, participants, ast: groupId });
    }
    const node: ZenumlGroupNode = {
      id: groupId,
      type: 'ZenumlGroup',
      range: { start, end },
      ...header,
      children,
    };
    if (closed || participants.length > 0) outAst.push(node);
    outAst.push(...recovered);
  }
}
