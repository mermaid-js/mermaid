/**
 * Fragment (`if`/`else`, loops, `opt`, `par`, `try`/`catch`/`finally`, `critical`, `section`)
 * and `ref` statement parsers for ZenUML.
 */
import { Kind } from '@mermaid-js/core/parser-kit';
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
import { STMT_END, STMT_START } from './parser-base.ts';
import type { NameRead, ParsedBlock } from './parser-base.ts';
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
  emojiBefore(): string | undefined;
  leadingLabelEmoji(): string;
  readStringToken(): NameRead;
  readParenText(
    what: string,
    rejectOpenAtEof?: boolean
  ): { readonly text: string; readonly end: number };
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

function readOptionalFragmentLabel(host: FragmentHost, kw: string): string | undefined {
  const { c } = host;
  if (c.at(T.LParen)) return host.readParenText(`\`${kw}\` label`).text;
  if (c.at(T.String))
    return [host.leadingLabelEmoji(), host.readStringToken().name].filter(Boolean).join(' ');
  if (c.at(T.Ident)) {
    const prefix = host.leadingLabelEmoji();
    const start = c.start;
    let end = c.end;
    c.next();
    while (c.at(T.Ident) || c.at(T.Number)) {
      end = c.end;
      c.next();
    }
    const label = host.src.slice(start, end).trim();
    return prefix ? `${prefix} ${label}` : label;
  }
  return undefined;
}

function appendSection(
  host: FragmentHost,
  sections: ZenumlFragmentSection[],
  nodes: ZenumlFragmentSectionNode[],
  info: {
    readonly kind: string;
    readonly label?: string;
    readonly start: number;
    readonly block: ParsedBlock;
  }
): number {
  const ast = host.builder.stmtAstId();
  const labelProp = info.label !== undefined ? { label: info.label } : {};
  sections.push({ kind: info.kind, ...labelProp, statements: info.block.statements, ast });
  nodes.push({
    id: ast,
    type: 'ZenumlFragmentSection',
    range: { start: info.start, end: info.block.end },
    kind: info.kind,
    ...labelProp,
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
  const label =
    isElseIf && c.at(T.LParen) ? host.readParenText('`else if` condition').text : undefined;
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
  const cond = c.at(T.LParen)
    ? host.readParenText('`if` condition', ctx.depth > 0).text
    : undefined;
  // ZenUML needs `(` after `if`; only `if()` and `if(x)` may have their body still to come.
  if (cond === undefined && !c.at(T.LBrace)) {
    host.error(`Expected \`(\` after \`if\`, got ${host.found()}.`);
  }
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
    label: cond,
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
  const anonymous = c.at(T.LBrace);
  const kw = anonymous ? 'section' : c.text;
  if (!anonymous) c.next();
  const label = anonymous ? undefined : readOptionalFragmentLabel(host, kw);
  host.skipNewlines();
  const block = host.parseBlock(ctx.caller, ctx.parentCaller, ctx.depth, kind, start);
  const sections: ZenumlFragmentSection[] = [];
  const children: ZenumlFragmentSectionNode[] = [];
  const end = appendSection(host, sections, children, { kind: kw, label, start, block });
  emitFragment(host, ctx, {
    fragment: kind,
    label,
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
    const label = c.at(T.LParen) ? host.readParenText('`catch` parameter').text : undefined;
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
): { readonly names: NameRead[]; readonly end: number } {
  const { c } = host;
  const names: NameRead[] = [];
  if (!c.eat(T.LParen)) return { names, end: initialEnd };
  host.skipNewlines();
  while (!c.at(T.RParen) && !c.at(Kind.EOF)) {
    const emoji = host.emojiBefore();
    if (emoji !== undefined) {
      host.error(`Expected a participant name in \`ref(...)\`, got \`${emoji}\`.`);
    }
    names.push(host.readName('a participant name in `ref(...)`'));
    host.skipNewlines();
    if (!c.eat(T.Comma)) break;
    host.skipNewlines();
  }
  if (c.at(T.RParen)) {
    const end = c.end;
    c.next();
    return { names, end };
  }
  host.error(`Expected \`)\` after \`ref\` participants, got ${host.found()}.`);
  return { names, end: initialEnd };
}

// A following statement can share the line with a ref in Core. Reserve the
// suffix for legacy labels when its prefix does not form a statement.
function startsRefSibling(c: TokenCursor): boolean {
  if (c.at(T.Ident) || c.at(T.String)) {
    const next = c.peek();
    return (
      next === T.Dot ||
      next === T.LParen ||
      next === T.LBrace ||
      next === T.Arrow ||
      next === T.ReturnArrow ||
      next === T.Colon ||
      next === T.Equals
    );
  }
  return STMT_START.includes(c.kind);
}

function readRefLabel(
  host: FragmentHost,
  initialEnd: number
): { readonly label?: string; readonly end: number } {
  const { c } = host;
  if (STMT_END[c.kind] === 1 || startsRefSibling(c)) return { end: initialEnd };
  const prefix = host.leadingLabelEmoji();
  if (c.at(T.String)) {
    const s = host.readStringToken();
    return { label: [prefix, s.name].filter(Boolean).join(' '), end: s.range.end };
  }
  const labelStart = c.start;
  let end = initialEnd;
  let labelEnd = labelStart;
  while (STMT_END[c.kind] !== 1) {
    labelEnd = c.end;
    end = c.end;
    c.next();
  }
  return {
    label: [prefix, host.src.slice(labelStart, labelEnd).trim()].filter(Boolean).join(' '),
    end,
  };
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
  const argsRead = readRefParticipants(host, initEnd);
  const labelRead = readRefLabel(host, argsRead.end);
  // ZenUML's `ref(Title, A, B)`: without a quoted label after `)`, the first argument is the
  // title of the box and only the rest are participants.
  const titled = labelRead.label === undefined && argsRead.names.length > 0;
  const covered = titled ? argsRead.names.slice(1) : argsRead.names;
  for (const read of covered) host.builder.refParticipant(read.name, read.range);
  const participants = covered.map((read) => read.name);
  const label = titled ? argsRead.names[0]!.name : (labelRead.label ?? '');
  const range = { start, end: labelRead.end };
  const ast = host.builder.refAstId();
  const commentProp = comment !== undefined ? { comment } : {};
  const stmt: ZenumlRef = {
    kind: 'ref',
    ast,
    participants,
    label,
    ...(labelRead.label === undefined ? {} : { explicitLabel: true }),
    ...commentProp,
  };
  outStmts.push(stmt);
  const node: ZenumlRefNode = {
    id: ast,
    type: 'ZenumlRef',
    range,
    participants,
    label,
    ...commentProp,
  };
  outAst.push(node);
  host.st.statement('ref', range);
}
