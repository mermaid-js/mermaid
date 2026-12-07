/**
 * ZenUML completion (DESIGN §4.5, D95, R-LANG-7): maps the probe's expected token kinds and
 * lexer mode to valid completion items — header keyword at the start of an empty document or
 * one without a header, statement/clause keywords, `@Annotator` forms, arrows and participants.
 */
import {
  type CompletionItem,
  type DocumentView,
  Kind,
  type ProbeResult,
  type Range,
  type TokenStream,
} from '@mermaid-js/core/parser-kit';
import { CompletionList as Items } from '@mermaid-js/shared/parser/facet';
import { zenumlDocs } from '../generated/docs.ts';
import type { ZenumlModel } from '../model.ts';
import type { ZenumlDocument } from '../parser/ast.ts';
import { T } from '../parser/tokens.ts';
import { writtenParticipantName } from './names.ts';
import { ANNOTATORS, ARROWS, HEADER_KEYWORD, KEYWORDS, span, tokenBefore } from './tables.ts';

const CODE_MODES = new Set(['INITIAL', 'paren']);

/** Free-text / comment / directive tokens where completion offers nothing. */
const LINE_TEXT_KINDS = new Set<number>([
  T.TitleText,
  T.AsyncText,
  T.ZenComment,
  T.Divider,
  T.AccTitle,
  T.AccDescr,
  Kind.Comment,
  Kind.Directive,
]);

const WORD_CHAR = /[\w$\u00AA-\uFFDC]/;
const STMT_BREAK = new Set<number>([Kind.Newline, T.Semi, T.LBrace, T.RBrace]);
const TRIVIA_KINDS = new Set<number>([Kind.Space, Kind.Comment, Kind.Directive]);
const NAME_KINDS = new Set<number>([T.Ident, T.String]);
const ANNOTATOR_BEFORE = new Set<number>([T.Annotator, T.Stereotype]);
const NEW_BEFORE = new Set<number>([T.Arrow, T.Equals]);
const PARTICIPANT_BEFORE = new Set<number>([
  T.Arrow,
  T.ReturnArrow,
  T.New,
  T.Annotator,
  T.Stereotype,
  T.Equals,
]);

function isInsideString(text: string, start: number, end: number, offset: number): boolean {
  if (offset < end) return true;
  return end - start < 2 || text.charAt(end - 1) !== '"';
}

/** Whether `offset` lies inside free text, a comment, a divider, a string literal or a stereotype. */
function inText(text: string, tokens: TokenStream, offset: number): boolean {
  const idx = tokenBefore(tokens, offset - 1);
  if (idx < 0) return false;
  const start = tokens.start[idx]!;
  const end = tokens.end[idx]!;
  if (offset <= start || offset > end) return false;
  const kind = tokens.kind[idx]!;
  if (LINE_TEXT_KINDS.has(kind)) return true;
  if (kind === T.Stereotype) return offset < end;
  return kind === T.String && isInsideString(text, start, end, offset);
}

/**
 * Word range around `probe`: starts at `probe.prefix.start` and extends across identifier or
 * `@Annotator` characters, keeping internal hyphens (`my-svc`) without eating `->` or `-->`.
 */
function zenumlWordRange(text: string, probe: ProbeResult): Range {
  let end = probe.offset;
  if (
    probe.prefix.start === probe.offset &&
    text.charAt(end) === '@' &&
    /[A-Za-z_]/.test(text.charAt(end + 1))
  ) {
    end++;
  }
  while (end < text.length) {
    const ch = text.charAt(end);
    if (WORD_CHAR.test(ch)) {
      end++;
    } else if (ch === '-' && WORD_CHAR.test(text.charAt(end + 1))) {
      end++;
    } else {
      break;
    }
  }
  return span(probe.prefix.start, end);
}

/** First significant token index of the current statement before `at`, or -1. */
function statementHead(tokens: TokenStream, at: number): number {
  let cursor = tokenBefore(tokens, at - 1);
  let first = -1;
  while (cursor >= 0) {
    const kind = tokens.kind[cursor]!;
    if (tokens.start[cursor]! < at) {
      if (STMT_BREAK.has(kind)) return first;
      if (!TRIVIA_KINDS.has(kind)) first = cursor;
    }
    cursor--;
  }
  return first;
}

/** Last significant token index ending at or before `at`, or -1. */
function tokenIndexBefore(tokens: TokenStream, at: number): number {
  let cursor = tokenBefore(tokens, at - 1);
  while (cursor >= 0) {
    const kind = tokens.kind[cursor]!;
    if (tokens.end[cursor]! <= at && !TRIVIA_KINDS.has(kind)) return cursor;
    cursor--;
  }
  return -1;
}

const kindBefore = (tokens: TokenStream, at: number): number => {
  const i = tokenIndexBefore(tokens, at);
  return i < 0 ? -1 : tokens.kind[i]!;
};

/** Whether `offset` lies inside a `group { … }` declaration block. */
function inGroup(ast: ZenumlDocument, offset: number): boolean {
  return ast.children.some(
    (n) => n.type === 'ZenumlGroup' && n.range.start < offset && offset < n.range.end
  );
}

/** Index of the unmatched `(` enclosing `at`, or -1 if none. */
function enclosingOpenParen(tokens: TokenStream, at: number): number {
  let depth = 0;
  for (let idx = tokenBefore(tokens, at - 1); idx >= 0; idx--) {
    if (tokens.end[idx]! > at) continue;
    const kind = tokens.kind[idx]!;
    if (kind === T.RParen) depth++;
    else if (kind === T.LParen) {
      if (depth === 0) return idx;
      depth--;
    }
  }
  return -1;
}

/** Whether `at` is inside `ref(…)` or `@Starter(…)` right after `(` or `,`. */
function inParticipantCallParen(tokens: TokenStream, at: number): boolean {
  const prev = kindBefore(tokens, at);
  if (prev !== T.LParen && prev !== T.Comma) return false;
  const openIdx = enclosingOpenParen(tokens, at);
  if (openIdx < 0) return false;
  const callee = kindBefore(tokens, tokens.start[openIdx]!);
  return callee === T.Ref || callee === T.Annotator;
}

function soleTypedParticipant(
  doc: DocumentView<ZenumlDocument>,
  typedAt: number
): string | undefined {
  const symbols = doc.result.symbols;
  const current = symbols.find((s) => s.kind === 'participant' && s.range.start === typedAt);
  if (!current) return undefined;
  const repeated = symbols.some((s) => s !== current && s.name === current.name);
  return repeated ? undefined : current.name;
}

function participantDetail(p: ZenumlModel['participants'][number]): string {
  if (p.label !== p.id) return `${p.kind}: ${p.label}`;
  return p.annotator ? `@${p.annotator}` : p.kind;
}

/** Offer existing participants in declaration order, excluding a lone word currently being typed. */
function addParticipants(items: Items, doc: DocumentView<ZenumlDocument>, typedAt: number): void {
  const skipId = soleTypedParticipant(doc, typedAt);
  const participants = (doc.result.model as ZenumlModel).participants;
  for (const p of participants) {
    if (p.id === skipId) continue;
    items.add(p.id, 'node', {
      insertText: writtenParticipantName(p.id),
      detail: participantDetail(p),
    });
  }
}

/** Offer `@Annotator` items matching `prefix`. */
function addAnnotators(items: Items, atStatement: boolean): void {
  for (const a of ANNOTATORS) {
    if (!a.participant && !atStatement) continue;
    items.add(a.label, 'keyword', { detail: a.detail, documentation: a.doc });
  }
}

/** Whether `at` sits right after a bare sender participant name (not in a `group`). */
function afterBareSender(tokens: TokenStream, ast: ZenumlDocument, at: number): boolean {
  if (inGroup(ast, at)) return false;
  const head = statementHead(tokens, at);
  if (head < 0 || !NAME_KINDS.has(tokens.kind[head]!)) return false;
  return NAME_KINDS.has(kindBefore(tokens, at));
}

/** Whether the token immediately before `at` is the `await` modifier. */
function afterAwait(text: string, tokens: TokenStream, at: number): boolean {
  const idx = tokenIndexBefore(tokens, at);
  if (idx < 0 || tokens.kind[idx] !== T.Modifier) return false;
  return text.slice(tokens.start[idx], tokens.end[idx]) === 'await';
}

function addAfterParticipantName(
  items: Items,
  tokens: TokenStream,
  ast: ZenumlDocument,
  at: number
): void {
  items.keyword({ label: 'as' }, zenumlDocs[T.As]);
  if (!afterBareSender(tokens, ast, at)) return;
  for (const arrow of ARROWS) {
    items.add(arrow.text, 'operator', {
      detail: arrow.detail,
      documentation: zenumlDocs[arrow.token],
    });
  }
}

function addMidKeywords(
  items: Items,
  expected: ReadonlySet<number>,
  prev: number,
  awaitPrev: boolean
): void {
  if (prev === T.Else && expected.has(T.If)) {
    items.keyword({ label: 'if' }, zenumlDocs[T.If]);
  }
  if (expected.has(T.New) && (NEW_BEFORE.has(prev) || awaitPrev)) {
    items.keyword({ label: 'new' }, zenumlDocs[T.New]);
  }
  if (prev === T.Equals) {
    items.keyword({ label: 'await' }, zenumlDocs[T.Modifier]);
  }
}

function wantsParticipant(
  mode: string,
  tokens: TokenStream,
  expected: ReadonlySet<number>,
  prev: number,
  awaitPrev: boolean,
  at: number
): boolean {
  if (mode === 'paren' && inParticipantCallParen(tokens, at)) return true;
  return expected.has(T.Ident) && (PARTICIPANT_BEFORE.has(prev) || awaitPrev);
}

function addMidStatement(
  items: Items,
  probe: ProbeResult,
  doc: DocumentView<ZenumlDocument>,
  expected: ReadonlySet<number>,
  at: number
): void {
  const tokens = doc.result.tokens!;
  const prev = kindBefore(tokens, at);
  if (expected.has(T.As) && NAME_KINDS.has(prev)) {
    addAfterParticipantName(items, tokens, doc.result.ast, at);
    return;
  }
  const awaitPrev = afterAwait(doc.text, tokens, at);
  addMidKeywords(items, expected, prev, awaitPrev);
  if (expected.has(T.Annotator) && ANNOTATOR_BEFORE.has(prev)) {
    addAnnotators(items, false);
  }
  if (wantsParticipant(probe.mode, tokens, expected, prev, awaitPrev, at)) {
    addParticipants(items, doc, at);
  }
}

function addStatementStart(
  items: Items,
  doc: DocumentView<ZenumlDocument>,
  expected: ReadonlySet<number>,
  at: number
): void {
  const atStatement = expected.has(T.If) && expected.has(T.Group);
  for (const kw of KEYWORDS) {
    if (expected.has(kw.kind)) items.keyword(kw, zenumlDocs[kw.kind]);
  }
  if (expected.has(T.Annotator)) addAnnotators(items, atStatement);
  if (expected.has(T.Ident)) addParticipants(items, doc, at);
}

export function zenumlCompletions(
  probe: ProbeResult,
  doc: DocumentView<ZenumlDocument>
): CompletionItem[] {
  const tokens = doc.result.tokens;
  if (!tokens || !CODE_MODES.has(probe.mode) || inText(doc.text, tokens, probe.offset)) {
    return [];
  }

  const range = zenumlWordRange(doc.text, probe);
  const prefix = doc.text.slice(range.start, probe.offset);
  const expected = new Set(probe.expected);

  if (expected.has(T.Header)) {
    const items = new Items(prefix, range);
    items.keyword(HEADER_KEYWORD, zenumlDocs[T.Header]);
    return items.list;
  }

  const items = new Items(prefix, range, prefix.startsWith('@'));
  if (probe.mode === 'INITIAL' && statementHead(tokens, range.start) < 0) {
    addStatementStart(items, doc, expected, range.start);
  } else {
    addMidStatement(items, probe, doc, expected, range.start);
  }
  return items.list;
}
