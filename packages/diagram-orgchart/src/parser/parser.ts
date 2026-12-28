import { checkDepth, checkLimit } from '@mermaid-js/core/limits';
import { Kind, lineEnd, ParseState, Probe } from '@mermaid-js/core/parser-kit';
import type { ParseOptions, ParseResult, Range, TokenStream } from '@mermaid-js/core/parser-kit';
import { preprocess } from '@mermaid-js/core/preprocess';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';
import type { OrgChartModel } from '../model.ts';
import type { OrgChartDocument, OrgChartStatement } from './ast.ts';
import { lexOrgChart } from './lexer.ts';
import { T } from './tokens.ts';

export interface OrgChartParseOptions extends ParseOptions {
  readonly maxNodes?: number;
  readonly maxEdges?: number;
  readonly maxDepth?: number;
}

interface MutableNode {
  id: string;
  ast: string;
  label: string;
  labelMarkdown?: true;
  secondaryLabel?: string;
  secondaryLabelMarkdown?: true;
  kind: 'regular' | 'staff';
  children: MutableNode[];
  staff: MutableNode[];
}

interface Declaration {
  readonly id?: string;
  readonly label: string;
  readonly labelMarkdown?: true;
  readonly secondaryLabel?: string;
  readonly secondaryLabelMarkdown?: true;
  readonly kind: 'regular' | 'staff';
}

const markdownLabel = (label: string): boolean => /^`[^`]*`$/.test(label);

function secondaryLabel(tail: string): { value?: string; markdown?: true } | string {
  if (!tail) return {};
  if (!tail.startsWith('"')) return 'Expected a quoted secondary label.';
  const close = tail.indexOf('"', 1);
  if (close < 0) return 'Unterminated quoted secondary label.';
  if (tail.slice(close + 1).trim()) return 'Unexpected text after the secondary label.';
  const value = tail.slice(1, close).trim();
  return { value: value || undefined, ...(markdownLabel(value) && { markdown: true }) };
}

function secondaryQuote(rest: string): number {
  const quote = rest.indexOf('"');
  const open = rest.indexOf('[');
  if (open < 0 || (quote >= 0 && open >= quote)) return quote;
  const close = rest.indexOf(']', open + 1);
  return close < 0 ? quote : rest.indexOf('"', close + 1);
}

function labels(
  rest: string
):
  | { primary: string; markdown?: true; secondaryLabel?: string; secondaryMarkdown?: true }
  | string {
  let primary: string;
  let tail: string;
  if (rest.startsWith('"')) {
    const close = rest.indexOf('"', 1);
    if (close < 0) return 'Unterminated quoted label.';
    primary = rest.slice(1, close);
    tail = rest.slice(close + 1).trim();
  } else {
    const quote = secondaryQuote(rest);
    primary = (quote < 0 ? rest : rest.slice(0, quote)).trim();
    tail = quote < 0 ? '' : rest.slice(quote).trim();
  }
  const secondary = secondaryLabel(tail);
  if (typeof secondary === 'string') return secondary;
  return {
    primary,
    ...(rest.startsWith('"') && markdownLabel(primary.trim()) && { markdown: true }),
    secondaryLabel: secondary.value,
    secondaryMarkdown: secondary.markdown,
  };
}

function declaration(text: string): Declaration | string {
  let rest = text.trim();
  const isStaff = /^staff(?:[\t ]|$)/.test(rest);
  if (isStaff) rest = rest.slice(5).trimStart();
  if (!rest) return 'A node needs a label; quote "staff" to use it as a label.';
  const parsed = labels(rest);
  if (typeof parsed === 'string') return parsed;
  let id: string | undefined;
  let label = parsed.primary.trim();
  if (!rest.startsWith('"') && (label.includes('[') || label.includes(']'))) {
    const match = /^([^\s"[\]]+)\[([^\]\r\n]*)\]$/.exec(label);
    if (!match) return 'Malformed explicit id; expected id[Label].';
    id = match[1];
    label = match[2]!.trim();
  }
  if (!label) return 'A node needs a non-empty label.';
  return {
    id,
    label,
    labelMarkdown: parsed.markdown,
    secondaryLabel: parsed.secondaryLabel,
    secondaryLabelMarkdown: parsed.secondaryMarkdown,
    kind: isStaff ? 'staff' : 'regular',
  };
}

function indentAt(src: string, offset: number): number {
  let start = offset;
  while (start > 0 && src[start - 1] !== '\n' && src[start - 1] !== '\r') start--;
  let indent = 0;
  for (let i = start; i < offset; i++) indent += src[i] === '\t' ? 4 : 1;
  return indent;
}

function inDescriptionBlock(src: string, tokens: TokenStream, offset: number): boolean {
  for (let i = 0; i < tokens.length; i++) {
    if (tokens.kind[i] !== T.AccDescr) continue;
    const start = tokens.start[i]!;
    const end = tokens.end[i]!;
    if (offset <= start || offset > end || (offset === end && src[end - 1] === '}')) continue;
    if (/^accDescr[\t ]*\{/.test(src.slice(start, offset))) return true;
  }
  return false;
}

function completionProbe(
  src: string,
  pre: PreprocessResult,
  tokens: TokenStream,
  offset: number | undefined
): Probe | undefined {
  if (offset === undefined) return undefined;
  const probe = new Probe(src, offset);
  if (pre.frontMatter && probe.offset < pre.bodyStart) probe.outside('frontMatter');
  probe.trivia(tokens);
  if (inDescriptionBlock(src, tokens, probe.offset)) {
    probe.outside('accDescr');
    return probe;
  }
  let start = probe.offset;
  while (start > pre.bodyStart && src[start - 1] !== '\n' && src[start - 1] !== '\r') start--;
  while (start < probe.offset && (src[start] === ' ' || src[start] === '\t')) start++;
  const prefix = src.slice(start, probe.offset);
  const before = src.slice(pre.bodyStart, start);
  const hasHeader = /(?:^|[\r\n])[\t ]*orgchart(?:-beta)?(?:[\t ]|%%|[\r\n]|$)/.test(before);
  const isKeyword = /^[A-Za-z-]*$/.test(prefix);
  probe.lexed(start, probe.offset + 1, isKeyword ? 'INITIAL' : 'label');
  probe.tested(hasHeader ? [T.Staff, T.Title, T.AccTitle, T.AccDescr] : [T.Header], start);
  return probe;
}

interface ParseContext {
  readonly state: ParseState;
  readonly statements: OrgChartStatement[];
  readonly nodes: MutableNode[];
  readonly stack: { indent: number; node: MutableNode; depth: number }[];
  readonly depthRows: { depth: number; range: Range }[];
  readonly ids: Set<string>;
  readonly options: OrgChartParseOptions;
  nextId: number;
  lineEnd: number;
  root?: MutableNode;
  title?: string;
  accTitle: string;
  accDescr: string;
}

function readMetadata(ctx: ParseContext, kind: number, text: string, range: Range): boolean {
  let type: string;
  if (kind === T.Title) {
    type = 'Title';
    ctx.title = text.replace(/^title[\t ]+/, '').trim();
  } else if (kind === T.AccTitle) {
    type = 'AccTitle';
    ctx.accTitle = text.replace(/^accTitle[\t ]*:[\t ]*/, '').trim();
  } else if (kind === T.AccDescr) {
    type = 'AccDescr';
    if (/^accDescr[\t ]*\{/.test(text)) {
      if (!text.endsWith('}')) {
        ctx.state.diagnostics.error(
          'ORGCHART_ACC_DESCR',
          'Unterminated accDescr block; expected "}".',
          range
        );
      } else {
        ctx.accDescr = text
          .slice(text.indexOf('{') + 1, -1)
          .trim()
          .split(/\r\n|\r|\n/)
          .map((line) => line.trim())
          .join('\n');
      }
    } else ctx.accDescr = text.replace(/^accDescr[\t ]*:[\t ]*/, '').trim();
  } else return false;
  ctx.statements.push({ id: ctx.state.ids.statement(type.toLowerCase()), type, range });
  ctx.state.statement(type, range);
  return true;
}

function validNode(
  ctx: ParseContext,
  parsed: Declaration,
  parent: ParseContext['stack'][number] | undefined,
  range: Range,
  id: string
): boolean {
  const { state } = ctx;
  if (ctx.root && !parent) {
    state.diagnostics.error('ORGCHART_ROOT', 'An orgchart must have exactly one root.', range);
    return false;
  }
  if (!ctx.root && parsed.kind === 'staff') {
    state.diagnostics.error('ORGCHART_ROOT', 'The root node cannot be a staff node.', range);
    return false;
  }
  if (parent?.node.kind === 'staff') {
    state.diagnostics.error(
      'ORGCHART_STAFF',
      `Staff node "${parent.node.label}" cannot have reports or staff.`,
      range
    );
    return false;
  }
  if (ctx.ids.has(id)) {
    state.diagnostics.error('ORGCHART_DUPLICATE_ID', `Duplicate node id "${id}".`, range);
    return false;
  }
  return true;
}

function recordDefinition(
  state: ParseState,
  parsed: Declaration,
  text: string,
  range: Range
): void {
  if (parsed.id) {
    const trimmed = text.trimStart();
    const rest = trimmed.slice(parsed.kind === 'staff' ? 5 : 0).trimStart();
    const idStart = range.start + text.length - rest.length;
    state.symbol(parsed.id, 'node', { start: idStart, end: idStart + parsed.id.length }, 'def');
  }
}

function readNode(ctx: ParseContext, src: string, text: string, range: Range): void {
  const { state, nodes, stack, ids, depthRows, statements, options } = ctx;
  const parsed = declaration(text);
  if (typeof parsed === 'string') {
    const end = lineEnd(src, range.end);
    const errorRange = text === 'staff' ? { start: end, end } : range;
    state.diagnostics.error('ORGCHART_NODE', parsed, errorRange);
    return;
  }
  const indent = indentAt(src, range.start);
  while (stack.length && stack[stack.length - 1]!.indent >= indent) stack.pop();
  const parent = stack[stack.length - 1];
  // Brackets cannot occur in explicit IDs; count anonymous nodes separately for stable IDs.
  const id = parsed.id ?? `orgchart-node[${ctx.nextId}]`;
  if (!validNode(ctx, parsed, parent, range, id)) return;
  if (!parsed.id) ctx.nextId++;
  const ast = state.ids.node(id);
  const node: MutableNode = { ...parsed, id, ast, children: [], staff: [] };
  const depth = parent ? parent.depth + 1 : 0;
  if (parent) (node.kind === 'staff' ? parent.node.staff : parent.node.children).push(node);
  else ctx.root = node;
  ids.add(id);
  nodes.push(node);
  depthRows.push({ depth, range });
  stack.push({ indent, node, depth });
  checkLimit(state.diagnostics, 'maxNodes', nodes.length, options.maxNodes, 'nodes', range);
  if (parent)
    checkLimit(state.diagnostics, 'maxEdges', nodes.length - 1, options.maxEdges, 'edges', range);
  recordDefinition(state, parsed, text, range);
  statements.push({ id: ast, type: 'Node', range, name: id });
  state.statement('node', range);
}

function readBodyStatement(
  ctx: ParseContext,
  src: string,
  kind: number,
  text: string,
  range: Range
): void {
  if (kind === T.AccDescr && /^accDescr[\t ]*\{/.test(text) && text.endsWith('}')) {
    if (range.end > ctx.lineEnd) ctx.lineEnd = lineEnd(src, range.end);
    let next = range.end;
    while (next < ctx.lineEnd && /\s/u.test(src[next]!)) next++;
    if (next < ctx.lineEnd && !src.startsWith('%%', next))
      ctx.state.diagnostics.error(
        'ORGCHART_STATEMENT',
        'Each statement must start on its own line.',
        { start: next, end: ctx.lineEnd }
      );
  }
  if (readMetadata(ctx, kind, text, range)) return;
  if (kind === T.Header)
    ctx.state.diagnostics.error('ORGCHART_HEADER', 'The header may appear only once.', range);
  else readNode(ctx, src, text, range);
}

function staffStatementEnd(tokens: TokenStream, index: number, range: { end: number }): number {
  let next = index + 1;
  if (tokens.kind[next] === Kind.Space) next++;
  if (tokens.kind[next] !== T.Node) return index;
  range.end = tokens.end[next]!;
  return next;
}

function readStatements(ctx: ParseContext, src: string, tokens: TokenStream): boolean {
  const { state, statements } = ctx;
  let header = false;
  for (let i = 0; i < tokens.length; i++) {
    const kind = tokens.kind[i];
    if (
      kind === Kind.EOF ||
      kind === Kind.Newline ||
      kind === Kind.Space ||
      kind === Kind.Comment ||
      kind === Kind.Directive
    )
      continue;
    const range = { start: tokens.start[i]!, end: tokens.end[i]! };
    if (kind === T.Staff) i = staffStatementEnd(tokens, i, range);
    const text = src.slice(range.start, range.end);
    if (!header) {
      if (kind === T.Header) {
        header = true;
        statements.push({ id: 'orgchart', type: 'Header', range });
        state.statement('header', range);
      } else {
        state.diagnostics.error(
          'ORGCHART_HEADER',
          'Expected the orgchart or orgchart-beta header.',
          range
        );
      }
      continue;
    }
    readBodyStatement(ctx, src, kind!, text, range);
  }
  return header;
}

export function parseOrgChart(
  src: string,
  options: OrgChartParseOptions = {}
): ParseResult<OrgChartModel, OrgChartDocument> {
  const pre = options.preprocessed ?? preprocess(src);
  const state = new ParseState();
  if (!options.preprocessed) state.diagnostics.list.push(...pre.diagnostics);
  const tokens = lexOrgChart(src, pre);
  const statements: OrgChartStatement[] = [];
  const ctx: ParseContext = {
    state,
    statements,
    nodes: [],
    stack: [],
    depthRows: [],
    ids: new Set(),
    options,
    nextId: 0,
    lineEnd: 0,
    title: pre.frontMatter?.title,
    accTitle: '',
    accDescr: '',
  };
  if (!readStatements(ctx, src, tokens))
    state.diagnostics.error('ORGCHART_HEADER', 'Expected the orgchart or orgchart-beta header.', {
      start: src.length,
      end: src.length,
    });
  if (!ctx.root)
    state.diagnostics.error('ORGCHART_ROOT', 'An orgchart must contain exactly one root node.', {
      start: src.length,
      end: src.length,
    });
  checkDepth(state.diagnostics, ctx.depthRows, options.maxDepth);
  const model: OrgChartModel = {
    root: ctx.root,
    nodes: ctx.nodes,
    title: ctx.title,
    accTitle: ctx.accTitle,
    accDescr: ctx.accDescr,
  };
  return state.result(
    model,
    {
      id: 'document',
      type: 'Document',
      range: { start: 0, end: src.length },
      children: statements,
    },
    tokens,
    options,
    completionProbe(src, pre, tokens, options.probe)
  );
}
