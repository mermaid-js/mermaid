/**
 * ZenUML recursive-descent parser: produces {@link ZenumlModel}, typed AST
 * ({@link ZenumlDocument}), symbol occurrences, statement spans and diagnostics with
 * statement-level error recovery.
 */
import { Kind, STOP } from '@mermaid-js/core/parser-kit';
import type { ParseResult, Range } from '@mermaid-js/core/parser-kit';
import { ZENUML_INCOMPLETE, ZENUML_UNCLOSED_BLOCK, ZENUML_UNEXPECTED_CLOSER } from '../codes.ts';
import type {
  ZenumlAsyncMessage,
  ZenumlCreateMessage,
  ZenumlModel,
  ZenumlReturnMessage,
  ZenumlStatement,
  ZenumlSyncMessage,
} from '../model.ts';
import type {
  ZenumlAsyncNode,
  ZenumlCreateNode,
  ZenumlDocument,
  ZenumlReturnNode,
  ZenumlStatementNode,
  ZenumlSyncNode,
} from './ast.ts';
import { decodeString, isReturnAnnotator, isStarterAnnotator } from './builder.ts';
import {
  parseIfFragment,
  parseRefStatement,
  parseSingleSectionFragment,
  parseTryFragment,
} from './fragments.ts';
import type { FragmentContext, FragmentHost } from './fragments.ts';
import { STMT_END, STMT_START, ZenumlParserBase } from './parser-base.ts';
import type { ParsedBlock, ZenumlParseOptions } from './parser-base.ts';
import { T, unmatchedClosingBraces } from './tokens.ts';

export type { ZenumlParseOptions } from './parser-base.ts';

export type ZenumlParseResult = ParseResult<ZenumlModel, ZenumlDocument>;

interface AssignmentInfo {
  readonly assignee?: string;
  readonly assigneeType?: string;
  readonly start?: number;
}

interface CallContext {
  readonly caller: string | undefined;
  readonly assign: AssignmentInfo;
  readonly depth: number;
  readonly outStmts: ZenumlStatement[];
  readonly outAst: ZenumlStatementNode[];
}

interface CallFinishSpec {
  readonly targetsVirtualStarter?: boolean;
  readonly kind: 'sync' | 'create';
  readonly from: string;
  readonly to: string;
  readonly method?: string;
  readonly args?: string;
  readonly assign: AssignmentInfo;
  readonly comment?: string;
  readonly start: number;
  readonly initialEnd: number;
  readonly depth: number;
  readonly markCreated?: boolean;
  readonly coreCreationLabel?: string;
}

interface ReturnEmit {
  readonly ast: string;
  readonly from: string;
  readonly to: string;
  readonly label: string;
  readonly explicitArrow?: boolean;
  readonly comment?: string;
  readonly range: Range;
}

function callOptionals(
  args: string | undefined,
  assign: AssignmentInfo,
  comment: string | undefined
): {
  readonly args?: string;
  readonly assignee?: string;
  readonly assigneeType?: string;
  readonly comment?: string;
} {
  return {
    ...(args !== undefined ? { args } : {}),
    ...(assign.assignee !== undefined ? { assignee: assign.assignee } : {}),
    ...(assign.assigneeType !== undefined ? { assigneeType: assign.assigneeType } : {}),
    ...(comment !== undefined ? { comment } : {}),
  };
}

/** Parse a ZenUML diagram. Never throws: problems are reported as diagnostics. */
export function parseZenuml(src: string, options: ZenumlParseOptions = {}): ZenumlParseResult {
  return new ZenumlParser(src, options).parse();
}

class ZenumlParser extends ZenumlParserBase {
  private static readonly STATEMENT_HANDLERS: Readonly<
    Record<number, (p: ZenumlParser, ctx: FragmentContext) => void>
  > = {
    [T.Title]: (p, ctx) => p.parseTitle(ctx.outAst),
    [T.AccTitle]: (p, ctx) => p.parseAccTitle(ctx.outAst),
    [T.AccDescr]: (p, ctx) => p.parseAccDescr(ctx.outAst),
    [T.Divider]: (p, ctx) => p.parseDivider(ctx.outStmts, ctx.outAst),
    [T.Group]: (p, ctx) => p.parseGroup(ctx.depth, ctx.outAst),
    [T.If]: (p, ctx) => parseIfFragment(p.fragmentHost, ctx),
    [T.While]: (p, ctx) => parseSingleSectionFragment(p.fragmentHost, ctx, true),
    [T.For]: (p, ctx) => parseSingleSectionFragment(p.fragmentHost, ctx, true),
    [T.ForEach]: (p, ctx) => parseSingleSectionFragment(p.fragmentHost, ctx, true),
    [T.Loop]: (p, ctx) => parseSingleSectionFragment(p.fragmentHost, ctx, true),
    [T.Opt]: (p, ctx) => parseSingleSectionFragment(p.fragmentHost, ctx, false),
    [T.Par]: (p, ctx) => parseSingleSectionFragment(p.fragmentHost, ctx, false),
    [T.Critical]: (p, ctx) => parseSingleSectionFragment(p.fragmentHost, ctx, false),
    [T.LBrace]: (p, ctx) => parseSingleSectionFragment(p.fragmentHost, ctx, false),
    [T.Section]: (p, ctx) => parseSingleSectionFragment(p.fragmentHost, ctx, false),
    [T.Try]: (p, ctx) => parseTryFragment(p.fragmentHost, ctx),
    [T.Ref]: (p, ctx) => parseRefStatement(p.fragmentHost, ctx.outStmts, ctx.outAst),
    [T.Return]: (p, ctx) => p.parseReturn(ctx.caller, ctx.parentCaller, ctx.outStmts, ctx.outAst),
    [T.New]: (p, ctx) => p.parseCreate({ ...ctx, assign: {} }),
    [T.Annotator]: (p, ctx) => p.parseAnnotatorStatement(ctx.outStmts, ctx.outAst),
    [T.Stereotype]: (p, ctx) => {
      p.parseParticipantDecl(undefined, ctx.outAst);
    },
    [T.Modifier]: (p, ctx) => p.parseModifierStatement(ctx),
    [T.Ident]: (p, ctx) => p.parseIdentOrStringStatement(ctx),
    [T.String]: (p, ctx) => p.parseIdentOrStringStatement(ctx),
  };

  private readonly fragmentHost: FragmentHost;
  private explicitStarterEndsHead = false;

  constructor(src: string, options: ZenumlParseOptions) {
    super(src, options);
    this.fragmentHost = {
      src: this.src,
      c: this.c,
      st: this.st,
      builder: this.builder,
      found: () => this.found(),
      error: (msg, range, code) => this.error(msg, range, code),
      fail: (msg) => this.fail(msg),
      takeComment: () => this.takeComment(),
      skipNewlines: () => this.skipNewlines(),
      readName: (what, participant) => this.readName(what, participant),
      emojiBefore: () => this.emojiBefore(),
      readStringToken: () => this.readStringToken(),
      leadingLabelEmoji: () => this.leadingLabelEmoji(),
      readParenText: (what, rejectOpenAtEof) => this.readParenText(what, rejectOpenAtEof),
      parseBlock: (bc, bp, d, sk, ss) => this.parseBlock(bc, bp, d, sk, ss),
    };
  }

  parse(): ZenumlParseResult {
    this.parseHeader();
    this.parseStatements(undefined, undefined, 0, this.topStmts, this.topAst, false);
    const model = this.builder.build(this.topStmts, this.pre.frontMatter?.title);
    const doc: ZenumlDocument = {
      id: 'doc',
      type: 'ZenumlDocument',
      range: { start: this.pre.bodyStart, end: this.src.length },
      children: this.topAst,
    };
    const out = this.st.result(model, doc, this.c.tokens, this.options, this.probe);
    out.edgeCount = this.builder.edgeCount;
    return out;
  }

  private rootClosers: number[] | undefined;
  private nextRootCloser = 0;

  /** A surviving, unpaired closer is evidence of a deleted opening brace. */
  private canRecoverRootBlock(): boolean {
    const closers = (this.rootClosers ??= unmatchedClosingBraces(this.c.tokens, this.c.pos));
    while (this.nextRootCloser < closers.length && closers[this.nextRootCloser]! < this.c.pos) {
      this.nextRootCloser++;
    }
    const next = closers[this.nextRootCloser];
    return next !== undefined && this.c.tokens.kind[next] === T.RBrace;
  }

  private parseStatements(
    caller: string | undefined,
    parentCaller: string | undefined,
    depth: number,
    outStmts: ZenumlStatement[],
    outAst: ZenumlStatementNode[],
    stopAtRBrace: boolean
  ): void {
    const { c } = this;
    for (;;) {
      this.skipSeparators(true, STMT_START);
      if (c.at(Kind.EOF)) break;
      if (c.at(T.RBrace)) {
        if (stopAtRBrace) break;
        this.error('Unexpected `}` with no matching `{`.', c.range, ZENUML_UNEXPECTED_CLOSER);
        c.next();
        continue;
      }
      this.parseOneStatement({ caller, parentCaller, depth, outStmts, outAst });
    }
    this.clearComments();
  }

  private parseOneStatement(ctx: FragmentContext): void {
    try {
      this.dispatchStatement(ctx);
    } catch (err) {
      if (err !== STOP) throw err;
      this.clearComments();
      this.recoverStatement();
    }
  }

  private dispatchStatement(ctx: FragmentContext): void {
    const handler = ZenumlParser.STATEMENT_HANDLERS[this.c.kind];
    if (!handler) this.fail(`Unexpected ${this.found()}.`);
    handler(this, ctx);
  }

  /** Sections ZenUML rejects without a `{ … }` body, unlike `if(x)` or `par`. */
  private static readonly BODY_REQUIRED: ReadonlySet<string> = new Set(['try', 'catch', 'finally']);

  private parseBlock(
    blockCaller: string | undefined,
    blockParent: string | undefined,
    depth: number,
    spanKind: string,
    spanStart?: number
  ): ParsedBlock {
    const { c } = this;
    const hasOpener = c.at(T.LBrace);
    if (
      !hasOpener &&
      !(depth === 0 && ZenumlParser.BODY_REQUIRED.has(spanKind) && this.canRecoverRootBlock())
    ) {
      return this.missingBlock(spanKind, spanStart);
    }
    const openRange = c.range;
    const span = this.st.beginStatement(spanKind, spanStart ?? openRange.start);
    if (hasOpener) c.next();
    else this.reportMissingOpener();
    if (depth + 1 > this.maxDepth) {
      this.reportDepthLimit(depth + 1, openRange);
      const end = this.skipBalancedBlock();
      this.st.endStatement(span, end);
      return { statements: [], children: [], end };
    }
    const statements: ZenumlStatement[] = [];
    const children: ZenumlStatementNode[] = [];
    this.parseStatements(blockCaller, blockParent, depth + 1, statements, children, true);
    if (c.at(T.RBrace)) {
      if (!hasOpener) {
        this.st.diagnostics.warning(
          ZENUML_UNEXPECTED_CLOSER,
          'Recovered `}` after a missing block opener.',
          c.range
        );
      }
      const end = c.end;
      c.next();
      this.st.endStatement(span, end);
      return { statements, children, end };
    }
    this.st.diagnostics.warning(
      ZENUML_UNCLOSED_BLOCK,
      'Unclosed `{` block; expected `}`.',
      openRange
    );
    const end = c.start;
    this.st.endStatement(span, end);
    return { statements, children, end };
  }

  private reportMissingOpener(): void {
    this.error(`Expected \`{\` to open a block, got ${this.found()}.`);
  }

  private missingBlock(spanKind: string, spanStart: number | undefined): ParsedBlock {
    const end = this.c.start;
    const range = { start: spanStart ?? end, end };
    if (ZenumlParser.BODY_REQUIRED.has(spanKind)) {
      this.reportMissingOpener();
    } else {
      this.st.diagnostics.warning(
        ZENUML_INCOMPLETE,
        `\`${spanKind}\` has no \`{ … }\` body yet; it is drawn empty.`,
        range
      );
    }
    this.st.statement(spanKind, range);
    return { statements: [], children: [], end };
  }

  private parseAnnotatorStatement(
    outStmts: ZenumlStatement[],
    outAst: ZenumlStatementNode[]
  ): void {
    const { c } = this;
    if (isReturnAnnotator(c.text)) {
      return this.parseAnnotatedReturn(outStmts, outAst);
    }
    if (isStarterAnnotator(c.text) && this.peekKind(1) === T.LParen) {
      this.explicitStarterEndsHead = true;
      return this.parseStarterCall(outAst);
    }
    this.parseParticipantDecl(undefined, outAst);
  }

  private skipOptionalAwait(): void {
    if (this.c.at(T.Modifier) && this.c.text === 'await') this.c.next();
  }

  private parseModifierStatement(ctx: FragmentContext): void {
    const { c } = this;
    const start = c.start;
    const mod = c.text;
    c.next();
    if (mod === 'await') {
      return this.parseCallRhs({ ...ctx, assign: { start } });
    }
    const first = this.readName('a variable name');
    let assignee = first.name;
    let assigneeType: string | undefined;
    if (c.at(T.Ident) && this.peekKind(1) === T.Equals) {
      assigneeType = first.name;
      assignee = c.text;
      c.next();
    }
    if (!c.eat(T.Equals)) {
      this.fail(`Expected \`=\` in variable assignment, got ${this.found()}.`);
    }
    this.skipOptionalAwait();
    this.parseCallRhs({ ...ctx, assign: { assignee, assigneeType, start } });
  }

  private parseIdentOrStringStatement(ctx: FragmentContext): void {
    const k1 = this.peekKind(1);
    if (k1 === T.Arrow) return this.parseArrowStatement(ctx.depth, ctx.outStmts, ctx.outAst);
    if (k1 === T.ReturnArrow) return this.parseReturnArrow(ctx.outStmts, ctx.outAst);
    if (k1 === T.Colon) return this.parseImpliedAsync(ctx);
    if (k1 === T.Dot) return this.parseSyncCall({ ...ctx, assign: {} });
    if (k1 === T.LParen) return this.parseSelfSyncCall({ ...ctx, assign: {} });
    if (this.tryParseAssignment(ctx, k1)) return;
    if (this.startsParticipantDecl(k1, ctx.depth)) {
      this.parseParticipantDecl(undefined, ctx.outAst, ctx.depth === 0);
    } else {
      this.parseBareSelfCall({ ...ctx, assign: {} });
    }
  }

  private startsParticipantDecl(next: number, depth: number): boolean {
    // Alias and styling syntax make the declaration explicit even after a message.
    return (
      next === T.As ||
      next === T.Color ||
      next === T.Number ||
      (depth === 0 && !this.explicitStarterEndsHead && this.topStmts.length === 0)
    );
  }

  /** `doWork` or `doWork { … }`: a self call written without parentheses. */
  private parseBareSelfCall(callCtx: CallContext): void {
    const comment = this.takeComment();
    const emoji = this.emojiBefore() ?? '';
    const name = this.readName('a method name', false);
    const active = callCtx.caller ?? this.builder.topLevelCaller();
    this.finishCall(
      {
        kind: 'sync',
        from: active,
        to: active,
        targetsVirtualStarter: callCtx.depth === 0 && this.explicitStarterEndsHead,
        method: emoji + name.name,
        assign: callCtx.assign,
        comment,
        start: name.range.start,
        initialEnd: name.range.end,
        depth: callCtx.depth,
      },
      callCtx.outStmts,
      callCtx.outAst
    );
  }

  private tryParseAssignment(ctx: FragmentContext, k1: number): boolean {
    if (k1 === T.Equals) {
      const start = this.c.start;
      const assignee = this.readName('a variable name').name;
      this.c.next();
      this.skipOptionalAwait();
      this.parseCallRhs({ ...ctx, assign: { assignee, start } });
      return true;
    }
    if (this.c.at(T.Ident) && k1 === T.Ident && this.peekKind(2) === T.Equals) {
      const start = this.c.start;
      const assigneeType = this.c.text;
      this.c.next();
      const assignee = this.c.text;
      this.c.next();
      this.c.next();
      this.skipOptionalAwait();
      this.parseCallRhs({ ...ctx, assign: { assignee, assigneeType, start } });
      return true;
    }
    return false;
  }

  private parseCallRhs(callCtx: CallContext): void {
    const { c } = this;
    if (c.at(T.New)) return this.parseCreate(callCtx);
    if (c.at(T.Ident) || c.at(T.String)) {
      const k1 = this.peekKind(1);
      if (k1 === T.Arrow) return this.parseArrowCallRhs(callCtx);
      if (k1 === T.Dot) return this.parseSyncCall(callCtx);
      if (k1 === T.LParen) return this.parseSelfSyncCall(callCtx);
      if (STMT_END[k1] === 1) return this.parseBareSelfCall(callCtx);
    }
    this.fail(`Expected a method call or \`new\` expression, got ${this.found()}.`);
  }

  private parseArrowCallRhs(callCtx: CallContext): void {
    const sender = this.readName('a sender participant');
    this.builder.refParticipant(sender.name, sender.range);
    this.c.next();
    const nextCtx: CallContext = {
      ...callCtx,
      caller: sender.name,
      assign: { ...callCtx.assign, start: callCtx.assign.start ?? sender.range.start },
    };
    if (this.c.at(T.New)) return this.parseCreate(nextCtx);
    this.parseSyncCall(nextCtx);
  }

  private readArrowTarget(
    sender: string,
    start: number,
    targetWhat: string
  ): { readonly to: string; readonly label: string; readonly range: Range; readonly ast: string } {
    const target = this.readName(targetWhat);
    this.builder.refParticipant(target.name, target.range);
    const { label, end: labelEnd } = this.readAsyncLabel();
    const range = { start, end: Math.max(target.range.end, labelEnd) };
    const ast = this.builder.messageAstId(sender, target.name, range);
    return { to: target.name, label, range, ast };
  }

  private finishExplicitReturn(
    sender: string,
    start: number,
    targetWhat: string,
    comment: string | undefined,
    outStmts: ZenumlStatement[],
    outAst: ZenumlStatementNode[]
  ): void {
    const target = this.readArrowTarget(sender, start, targetWhat);
    this.emitReturn({ ...target, from: sender, explicitArrow: true, comment }, outStmts, outAst);
  }

  private parseArrowStatement(
    depth: number,
    outStmts: ZenumlStatement[],
    outAst: ZenumlStatementNode[]
  ): void {
    const { c } = this;
    const sender = this.readName('a sender participant');
    this.builder.refParticipant(sender.name, sender.range);
    c.next();
    const callCtx: CallContext = {
      caller: sender.name,
      assign: { start: sender.range.start },
      depth,
      outStmts,
      outAst,
    };
    if (c.at(Kind.Newline)) {
      this.error('Expected a target participant after `->`, got a line break.', c.range);
      return;
    }
    if (c.at(T.New)) return this.parseCreate(callCtx);
    if ((c.at(T.Ident) || c.at(T.String)) && this.peekKind(1) === T.Dot) {
      return this.parseSyncCall(callCtx);
    }
    this.finishAsync(sender.name, sender.range.start, 'a target participant after `->`', {
      outStmts,
      outAst,
    });
  }

  /** `C: text`: an async message from the active participant (ZenUML's implied sender). */
  private parseImpliedAsync(ctx: FragmentContext): void {
    const sender = ctx.caller ?? this.builder.topLevelCaller();
    this.finishAsync(sender, this.c.start, 'a target participant', ctx);
  }

  private finishAsync(
    sender: string,
    start: number,
    targetWhat: string,
    out: Pick<FragmentContext, 'outStmts' | 'outAst'>
  ): void {
    const comment = this.takeComment();
    const msg = this.readArrowTarget(sender, start, targetWhat);
    const commentProp = comment !== undefined ? { comment } : {};
    const stmt: ZenumlAsyncMessage = {
      kind: 'async',
      ast: msg.ast,
      from: sender,
      to: msg.to,
      label: msg.label,
      ...commentProp,
    };
    out.outStmts.push(stmt);
    const node: ZenumlAsyncNode = {
      id: msg.ast,
      type: 'ZenumlAsync',
      range: msg.range,
      from: sender,
      to: msg.to,
      label: msg.label,
      ...commentProp,
    };
    out.outAst.push(node);
    this.st.statement('async', msg.range);
  }

  private parseReturnArrow(outStmts: ZenumlStatement[], outAst: ZenumlStatementNode[]): void {
    const comment = this.takeComment();
    const sender = this.readName('a sender participant');
    this.builder.refParticipant(sender.name, sender.range);
    this.c.next();
    this.finishExplicitReturn(
      sender.name,
      sender.range.start,
      'a target participant after `-->`',
      comment,
      outStmts,
      outAst
    );
  }

  private parseAnnotatedReturn(outStmts: ZenumlStatement[], outAst: ZenumlStatementNode[]): void {
    const { c } = this;
    const start = c.start;
    c.next();
    this.skipSeparators(true);
    const comment = this.takeComment();
    if (c.at(Kind.EOF)) {
      // ZenUML rejects a bare `@return` too, so this one stays an error.
      this.error(`Expected a sender participant after \`@return\`, got ${this.found()}.`);
      throw STOP;
    }
    const sender = this.readName('a sender participant after `@return`');
    this.builder.refParticipant(sender.name, sender.range);
    if (!c.eat(T.Arrow) && !c.eat(T.ReturnArrow)) {
      this.error(`Expected \`->\` or \`-->\` in \`@return\` message, got ${this.found()}.`);
      throw STOP;
    }
    this.finishExplicitReturn(
      sender.name,
      start,
      'a target participant',
      comment,
      outStmts,
      outAst
    );
  }

  private parseReturn(
    caller: string | undefined,
    parentCaller: string | undefined,
    outStmts: ZenumlStatement[],
    outAst: ZenumlStatementNode[]
  ): void {
    const comment = this.takeComment();
    const { c } = this;
    const start = c.start;
    let end = c.end;
    c.next();
    const prefix = this.leadingLabelEmoji();
    const exprStart = c.start;
    let exprEnd = exprStart;
    while (STMT_END[c.kind] !== 1) {
      if (c.at(T.String)) {
        const decoded = decodeString(c.text);
        if (decoded.unclosed) this.builder.reportUnclosedString(c.range);
      }
      exprEnd = c.end;
      end = c.end;
      c.next();
    }
    const value = this.returnLabel(exprStart, exprEnd);
    const label = prefix && value ? `${prefix} ${value}` : prefix || value;
    const from = caller ?? this.builder.topLevelCaller();
    const to = parentCaller ?? from;
    const range = { start, end };
    const ast = this.builder.messageAstId(from, to, range);
    this.emitReturn({ ast, from, to, label, comment, range }, outStmts, outAst);
  }

  /** The text of a return value; a value that is one quoted string is drawn without its quotes. */
  private returnLabel(start: number, end: number): string {
    const text = end > start ? this.src.slice(start, end).trim() : '';
    if (!/^"(?:[^"\\]|\\.|"")*"$/.test(text)) return text;
    return decodeString(text).value;
  }

  private emitReturn(
    info: ReturnEmit,
    outStmts: ZenumlStatement[],
    outAst: ZenumlStatementNode[]
  ): void {
    const optionals = {
      ...(info.explicitArrow ? { explicitArrow: true } : {}),
      ...(info.comment !== undefined ? { comment: info.comment } : {}),
    };
    const stmt: ZenumlReturnMessage = {
      kind: 'return',
      ast: info.ast,
      from: info.from,
      to: info.to,
      label: info.label,
      ...optionals,
    };
    outStmts.push(stmt);
    const node: ZenumlReturnNode = {
      id: info.ast,
      type: 'ZenumlReturn',
      range: info.range,
      from: info.from,
      to: info.to,
      label: info.label,
      ...optionals,
    };
    outAst.push(node);
    this.st.statement('return', info.range);
  }

  private readOptionalParenArgs(
    what: string,
    initialEnd: number
  ): { readonly args?: string; readonly end: number } {
    if (!this.c.at(T.LParen)) return { end: initialEnd };
    const paren = this.readParenText(what);
    return { args: paren.text, end: paren.end };
  }

  private parseOptionalCallBlock(
    blockCaller: string,
    blockParent: string,
    depth: number,
    spanKind: 'sync' | 'create',
    start: number,
    initialEnd: number
  ): ParsedBlock {
    if (this.c.at(T.LBrace)) {
      return this.parseBlock(blockCaller, blockParent, depth, spanKind, start);
    }
    this.st.statement(spanKind, { start, end: initialEnd });
    return { statements: [], children: [], end: initialEnd };
  }

  private finishCall(
    spec: CallFinishSpec,
    outStmts: ZenumlStatement[],
    outAst: ZenumlStatementNode[]
  ): void {
    const ast = this.builder.messageAstId(spec.from, spec.to, {
      start: spec.start,
      end: spec.initialEnd,
    });
    if (spec.markCreated) this.builder.markCreated(spec.to, ast);
    const hasBlock = this.c.at(T.LBrace);
    if (spec.coreCreationLabel !== undefined && !hasBlock) {
      this.builder.creationLabels.set(ast, spec.coreCreationLabel);
    }
    const block = this.parseOptionalCallBlock(
      spec.to,
      spec.from,
      spec.depth,
      spec.kind,
      spec.start,
      spec.initialEnd
    );
    const range = { start: spec.start, end: block.end };
    const base = {
      from: spec.from,
      to: spec.to,
      ...callOptionals(spec.args, spec.assign, spec.comment),
    };
    if (spec.kind === 'sync') {
      const method = spec.method ?? '';
      const stmt: ZenumlSyncMessage = {
        kind: 'sync',
        ast,
        ...base,
        method,
        ...(spec.targetsVirtualStarter ? { targetsVirtualStarter: true } : {}),
        ...(hasBlock ? { hasBlock: true } : {}),
        statements: block.statements,
      };
      outStmts.push(stmt);
      const node: ZenumlSyncNode = {
        id: ast,
        type: 'ZenumlSync',
        range,
        ...base,
        method,
        children: block.children,
      };
      outAst.push(node);
      return;
    }
    const stmt: ZenumlCreateMessage = {
      kind: 'create',
      ast,
      ...base,
      ...(hasBlock ? { hasBlock: true } : {}),
      statements: block.statements,
    };
    outStmts.push(stmt);
    const node: ZenumlCreateNode = {
      id: ast,
      type: 'ZenumlCreate',
      range,
      ...base,
      children: block.children,
    };
    outAst.push(node);
  }

  private parseSyncCall(callCtx: CallContext): void {
    const comment = this.takeComment();
    const { c } = this;
    const target = this.readName('a target participant');
    this.builder.refParticipant(target.name, target.range);
    const start = callCtx.assign.start ?? target.range.start;
    if (!c.eat(T.Dot)) this.fail(`Expected \`.\` before method name, got ${this.found()}.`);
    const { method, args, end } = this.readCallChain(target.range.end);
    const from = callCtx.caller ?? this.builder.topLevelCaller();
    this.finishCall(
      {
        kind: 'sync',
        from,
        to: target.name,
        method,
        args,
        assign: callCtx.assign,
        comment,
        start,
        initialEnd: end,
        depth: callCtx.depth,
      },
      callCtx.outStmts,
      callCtx.outAst
    );
  }

  /**
   * `m`, `m(args)` or a chain such as `m1().m2(x)`: ZenUML draws a chain as one call labelled
   * with the whole chain, so the text before the last call joins the method name.
   */
  private readCallChain(fallbackEnd: number): {
    readonly method: string;
    readonly args?: string;
    readonly end: number;
  } {
    const { c } = this;
    if (this.atEditableEnd()) {
      this.st.diagnostics.warning(ZENUML_INCOMPLETE, 'Expected a method name after `.`.', c.range);
      return { method: '', end: this.lastEnd(fallbackEnd) };
    }
    let method = this.readMethodName();
    let call = this.readOptionalParenArgs('method arguments', this.lastEnd(fallbackEnd));
    while (c.at(T.Dot)) {
      c.next();
      const head = call.args === undefined ? method : `${method}(${call.args})`;
      method = `${head}.${this.readMethodName()}`;
      call = this.readOptionalParenArgs('method arguments', this.lastEnd(fallbackEnd));
    }
    return { method, ...call };
  }

  private lastEnd(fallback: number): number {
    return this.c.tokens.end[Math.max(0, this.c.pos - 1)] ?? fallback;
  }

  private parseSelfSyncCall(callCtx: CallContext): void {
    const comment = this.takeComment();
    const start = callCtx.assign.start ?? this.c.start;
    const method = this.readMethodName();
    const paren = this.readParenText('method arguments');
    const active = callCtx.caller ?? this.builder.topLevelCaller();
    this.finishCall(
      {
        kind: 'sync',
        from: active,
        to: active,
        targetsVirtualStarter: callCtx.depth === 0 && this.explicitStarterEndsHead,
        method,
        args: paren.text,
        assign: callCtx.assign,
        comment,
        start,
        initialEnd: paren.end,
        depth: callCtx.depth,
      },
      callCtx.outStmts,
      callCtx.outAst
    );
  }

  private parseCreate(callCtx: CallContext): void {
    const comment = this.takeComment();
    const start = callCtx.assign.start ?? this.c.start;
    this.c.next();
    const emoji = this.emojiBefore();
    const target = this.readName('a participant name after `new`', false);
    // ZenUML names an assigned creation `name:Type`, so two objects of one type get two lifelines.
    const { assignee } = callCtx.assign;
    const to = assignee === undefined ? target.name : `${assignee}:${target.name}`;
    if (emoji !== undefined) this.builder.noteEmoji(to, emoji.slice(1, -1).trim());
    this.builder.refParticipant(to, target.range);
    const { args, end } = this.readOptionalParenArgs('constructor arguments', target.range.end);
    const from = callCtx.caller ?? this.builder.topLevelCaller();
    this.finishCall(
      {
        kind: 'create',
        from,
        to,
        args,
        assign: callCtx.assign,
        comment,
        start,
        initialEnd: end,
        depth: callCtx.depth,
        markCreated: true,
        ...(emoji !== undefined ? { coreCreationLabel: `${emoji} ${target.name}` } : {}),
      },
      callCtx.outStmts,
      callCtx.outAst
    );
  }
}
