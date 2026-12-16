/**
 * Fragment (`if`/`else`, loops, `opt`, `par`, `try`/`catch`/`finally`, `critical`, `section`)
 * and `ref` statement parsers for ZenUML.
 */
import { Kind, labelRangeIn } from '@mermaid-js/core/parser-kit';
import type { ParseState, Range, TokenCursor } from '@mermaid-js/core/parser-kit';
import type {
  ZenumlFragment,
  ZenumlFragmentKind,
  ZenumlFragmentSection,
  ZenumlRef,
  ZenumlStatement,
} from '../model.ts';
import type {
  ZenumlFragmentNode,
  ZenumlFragmentSectionNode,
  ZenumlRefNode,
  ZenumlStatementNode,
} from './ast.ts';
import type { ZenumlBuilder } from './builder.ts';
import { labelProp, STMT_END } from './parser-base.ts';
import type { LabelRead, NameRead, ParsedBlock } from './parser-base.ts';
import { T } from './tokens.ts';

export interface FragmentHost {
  readonly src: string;
  readonly c: TokenCursor;
  readonly st: ParseState;
  readonly builder: ZenumlBuilder;
  found(): string;
  error(message: string, range?: Range, code?: string): void;
  takeComment(): string | undefined;
  skipNewlines(): void;
  readName(what: string): NameRead;
  readStringToken(): NameRead;
  readParenText(what: string): LabelRead;
  parseBlock(
    blockCaller: string | undefined,
    blockParent: string | undefined,
    depth: number,
    spanKind: string,
    spanStart?: number
  ): ParsedBlock;
}

export interface FragmentContext {
  readonly caller: string | undefined;
  readonly parentCaller: string | undefined;
  readonly depth: number;
  readonly outStmts: ZenumlStatement[];
  readonly outAst: ZenumlStatementNode[];
}

interface FragmentEmit {
  readonly fragment: ZenumlFragmentKind;
  readonly label?: string;
  readonly labelRange?: Range;
  readonly comment?: string;
  readonly sections: readonly ZenumlFragmentSection[];
  readonly children: ZenumlFragmentSectionNode[];
  readonly range: Range;
}

function fragmentKindOf(tokenKind: number): ZenumlFragmentKind {
  switch (tokenKind) {
    case T.Opt:
      return 'opt';
    case T.Par:
      return 'par';
    case T.Critical:
      return 'critical';
    default:
      return 'section';
  }
}

/** A fragment's label: `(text)`, a string or words, with its label range (D944). */
interface FragmentLabel {
  readonly text?: string;
  readonly labelRange?: Range;
}

function readOptionalFragmentLabel(host: FragmentHost, kw: string): FragmentLabel {
  const { c } = host;
  if (c.at(T.LParen)) return host.readParenText(`\`${kw}\` label`);
  if (c.at(T.String)) {
    const s = host.readStringToken();
    return { text: s.name, labelRange: labelRangeIn(host.src, s.range) };
  }
  if (c.at(T.Ident)) {
    const start = c.start;
    let end = c.end;
    c.next();
    while (c.at(T.Ident) || c.at(T.Number)) {
      end = c.end;
      c.next();
    }
    return { text: host.src.slice(start, end).trim(), labelRange: { start, end } };
  }
  return {};
}

/** A paren label (`if (…)`, `catch (…)`) when one follows, else none. */
function readOptionalParen(host: FragmentHost, what: string, when = true): FragmentLabel {
  return when && host.c.at(T.LParen) ? host.readParenText(what) : {};
}

function appendSection(
  host: FragmentHost,
  sections: ZenumlFragmentSection[],
  nodes: ZenumlFragmentSectionNode[],
  info: {
    readonly kind: string;
    readonly label?: FragmentLabel;
    readonly start: number;
    readonly block: ParsedBlock;
  }
): number {
  const ast = host.builder.stmtAstId();
  const text = info.label?.text;
  const textProp = text !== undefined ? { label: text } : {};
  sections.push({ kind: info.kind, ...textProp, statements: info.block.statements, ast });
  nodes.push({
    id: ast,
    type: 'ZenumlFragmentSection',
    range: { start: info.start, end: info.block.end },
    kind: info.kind,
    ...textProp,
    ...labelProp(text ? info.label.labelRange : undefined),
    children: info.block.children,
  });
  return info.block.end;
}

function emitFragment(host: FragmentHost, ctx: FragmentContext, info: FragmentEmit): void {
  const ast = host.builder.fragmentAstId(info.fragment);
  const optionals = {
    ...(info.label !== undefined ? { label: info.label } : {}),
    ...(info.comment !== undefined ? { comment: info.comment } : {}),
  };
  const stmt: ZenumlFragment = {
    kind: 'fragment',
    ast,
    fragment: info.fragment,
    ...optionals,
    sections: info.sections,
  };
  ctx.outStmts.push(stmt);
  const node: ZenumlFragmentNode = {
    id: ast,
    type: 'ZenumlFragment',
    range: info.range,
    fragment: info.fragment,
    ...optionals,
    ...labelProp(info.label ? info.labelRange : undefined),
    children: info.children,
  };
  ctx.outAst.push(node);
}

function parseElseBranch(
  host: FragmentHost,
  ctx: FragmentContext,
  sections: ZenumlFragmentSection[],
  nodes: ZenumlFragmentSectionNode[]
): { readonly end: number; readonly more: boolean } {
  const { c } = host;
  const secStart = c.start;
  c.next();
  const isElseIf = c.eat(T.If);
  const kind = isElseIf ? 'else if' : 'else';
  const label = readOptionalParen(host, '`else if` condition', isElseIf);
  host.skipNewlines();
  const block = host.parseBlock(ctx.caller, ctx.parentCaller, ctx.depth, kind, secStart);
  const end = appendSection(host, sections, nodes, { kind, label, start: secStart, block });
  return { end, more: isElseIf };
}

export function parseIfFragment(host: FragmentHost, ctx: FragmentContext): void {
  const comment = host.takeComment();
  const { c } = host;
  const start = c.start;
  c.next();
  const cond = readOptionalParen(host, '`if` condition');
  host.skipNewlines();
  const firstBlock = host.parseBlock(ctx.caller, ctx.parentCaller, ctx.depth, 'if', start);
  const sections: ZenumlFragmentSection[] = [];
  const sectionNodes: ZenumlFragmentSectionNode[] = [];
  let end = appendSection(host, sections, sectionNodes, {
    kind: 'if',
    label: cond,
    start,
    block: firstBlock,
  });

  for (;;) {
    host.skipNewlines();
    if (!c.at(T.Else)) break;
    const branch = parseElseBranch(host, ctx, sections, sectionNodes);
    end = branch.end;
    if (!branch.more) break;
  }

  emitFragment(host, ctx, {
    fragment: 'alt',
    ...(cond.text !== undefined ? { label: cond.text } : {}),
    ...labelProp(cond.labelRange),
    comment,
    sections,
    children: sectionNodes,
    range: { start, end },
  });
}

export function parseSingleSectionFragment(
  host: FragmentHost,
  ctx: FragmentContext,
  isLoop: boolean
): void {
  const comment = host.takeComment();
  const { c } = host;
  const start = c.start;
  const kind: ZenumlFragmentKind = isLoop ? 'loop' : fragmentKindOf(c.kind);
  const kw = c.text;
  c.next();
  const label = readOptionalFragmentLabel(host, kw);
  host.skipNewlines();
  const block = host.parseBlock(ctx.caller, ctx.parentCaller, ctx.depth, kind, start);
  const sections: ZenumlFragmentSection[] = [];
  const children: ZenumlFragmentSectionNode[] = [];
  const end = appendSection(host, sections, children, { kind: kw, label, start, block });
  emitFragment(host, ctx, {
    fragment: kind,
    ...(label.text !== undefined ? { label: label.text } : {}),
    ...labelProp(label.labelRange),
    comment,
    sections,
    children,
    range: { start, end },
  });
}

export function parseTryFragment(host: FragmentHost, ctx: FragmentContext): void {
  const comment = host.takeComment();
  const { c } = host;
  const start = c.start;
  c.next();
  host.skipNewlines();
  const tryBlock = host.parseBlock(ctx.caller, ctx.parentCaller, ctx.depth, 'try', start);
  const sections: ZenumlFragmentSection[] = [];
  const sectionNodes: ZenumlFragmentSectionNode[] = [];
  let end = appendSection(host, sections, sectionNodes, { kind: 'try', start, block: tryBlock });

  for (;;) {
    host.skipNewlines();
    if (!c.at(T.Catch)) break;
    const secStart = c.start;
    c.next();
    const label = readOptionalParen(host, '`catch` parameter');
    host.skipNewlines();
    const block = host.parseBlock(ctx.caller, ctx.parentCaller, ctx.depth, 'catch', secStart);
    end = appendSection(host, sections, sectionNodes, {
      kind: 'catch',
      label,
      start: secStart,
      block,
    });
  }

  host.skipNewlines();
  if (c.at(T.Finally)) {
    const secStart = c.start;
    c.next();
    host.skipNewlines();
    const block = host.parseBlock(ctx.caller, ctx.parentCaller, ctx.depth, 'finally', secStart);
    end = appendSection(host, sections, sectionNodes, {
      kind: 'finally',
      start: secStart,
      block,
    });
  }

  emitFragment(host, ctx, {
    fragment: 'try',
    comment,
    sections,
    children: sectionNodes,
    range: { start, end },
  });
}

function readRefParticipants(
  host: FragmentHost,
  initialEnd: number
): { readonly participants: string[]; readonly end: number } {
  const { c } = host;
  const participants: string[] = [];
  if (!c.eat(T.LParen)) return { participants, end: initialEnd };
  while (!c.at(T.RParen) && !c.at(Kind.EOF)) {
    const read = host.readName('a participant name in `ref(...)`');
    host.builder.refParticipant(read.name, read.range);
    participants.push(read.name);
    if (!c.eat(T.Comma)) break;
  }
  if (c.at(T.RParen)) {
    const end = c.end;
    c.next();
    return { participants, end };
  }
  host.error(`Expected \`)\` after \`ref\` participants, got ${host.found()}.`);
  return { participants, end: initialEnd };
}

function readRefLabel(
  host: FragmentHost,
  initialEnd: number
): { readonly label: string; readonly end: number; readonly labelRange?: Range } {
  const { c } = host;
  if (c.at(T.String)) {
    const s = host.readStringToken();
    return { label: s.name, end: s.range.end, labelRange: labelRangeIn(host.src, s.range) };
  }
  if (STMT_END[c.kind] === 1) return { label: '', end: initialEnd };
  const labelStart = c.start;
  let end = initialEnd;
  let labelEnd = labelStart;
  while (STMT_END[c.kind] !== 1) {
    labelEnd = c.end;
    end = c.end;
    c.next();
  }
  const labelRange = labelRangeIn(host.src, { start: labelStart, end: labelEnd });
  return { label: host.src.slice(labelStart, labelEnd).trim(), end, labelRange };
}

export function parseRefStatement(
  host: FragmentHost,
  outStmts: ZenumlStatement[],
  outAst: ZenumlStatementNode[]
): void {
  const comment = host.takeComment();
  const { c } = host;
  const start = c.start;
  const initEnd = c.end;
  c.next();
  const partRead = readRefParticipants(host, initEnd);
  const labelRead = readRefLabel(host, partRead.end);
  const range = { start, end: labelRead.end };
  const ast = host.builder.refAstId();
  const commentProp = comment !== undefined ? { comment } : {};
  const stmt: ZenumlRef = {
    kind: 'ref',
    ast,
    participants: partRead.participants,
    label: labelRead.label,
    ...commentProp,
  };
  outStmts.push(stmt);
  const node: ZenumlRefNode = {
    id: ast,
    type: 'ZenumlRef',
    range,
    participants: partRead.participants,
    label: labelRead.label,
    ...commentProp,
    ...labelProp(labelRead.label ? labelRead.labelRange : undefined),
  };
  outAst.push(node);
  host.st.statement('ref', range);
}
