/**
 * JSON diagram completion (DESIGN §4.5, D95, R-LANG-7): the probe's expected kinds mapped to
 * items. An item is offered only when the parser tests its kind at the cursor: the header at the
 * start, `true`, `false` and `null` where a value may start, and `direction` and its values,
 * `classDef`, `class` and `style` outside the value, and `view: collapsed` inside a fold's
 * `@{ … }` (#1527). Inside a string, a comment or the front matter nothing is offered.
 */
import type { CompletionItem, DocumentView, ProbeResult, Range } from '@mermaid-js/core/parser-kit';
import {
  keywordCompletions,
  wordRange,
  type TypedKeywordItem,
} from '@mermaid-js/shared/parser/facet';
import { jsonDocs } from '../generated/docs.ts';
import type { JsonDocument } from '../parser/ast.ts';
import { T } from '../parser/tokens.ts';

/** Everything completion offers, in the order it is offered. */
const ITEMS: readonly TypedKeywordItem[] = [
  { kind: T.Header, label: 'json', item: 'keyword' },
  { kind: T.Header, label: 'json-beta', item: 'keyword' },
  { kind: T.True, label: 'true', item: 'keyword' },
  { kind: T.False, label: 'false', item: 'keyword' },
  { kind: T.Null, label: 'null', item: 'keyword' },
  { kind: T.Direction, label: 'direction', item: 'keyword' },
  { kind: T.DirectionValue, label: 'TB', item: 'keyword' },
  { kind: T.DirectionValue, label: 'TD', item: 'keyword' },
  { kind: T.DirectionValue, label: 'BT', item: 'keyword' },
  { kind: T.DirectionValue, label: 'LR', item: 'keyword' },
  { kind: T.DirectionValue, label: 'RL', item: 'keyword' },
  { kind: T.ClassDef, label: 'classDef', item: 'keyword' },
  { kind: T.Class, label: 'class', item: 'keyword' },
  { kind: T.Style, label: 'style', item: 'keyword' },
];

/** Where a word ends: at a blank or at JSON's punctuation. */
const STOP = /[\s{}[\]:,"]/;

/** What a fold's `@{ … }` holds: the two things it may (D796, D809). */
const VIEWS = ['view: collapsed', 'view: expanded'];

/** The text inside the `@{ … }` around `offset`, blanks at its ends left out. */
function foldInside(doc: DocumentView<JsonDocument>, offset: number): Range | undefined {
  const { tokens } = doc.result;
  if (!tokens) return undefined;
  for (let i = 0; i < tokens.length; i++) {
    const start = tokens.start[i]!;
    const end = tokens.end[i]!;
    if (tokens.kind[i] !== T.FoldData) continue;
    const text = doc.text.slice(start, end);
    const closed = text.endsWith('}');
    if (offset < start + 2 || offset > (closed ? end - 1 : end)) return undefined;
    const inner = closed ? text.slice(2, -1) : text.slice(2);
    const from = start + 2 + (inner.length - inner.trimStart().length);
    const to = start + 2 + inner.trimEnd().length;
    return offset < from
      ? { start: offset, end: offset }
      : { start: from, end: Math.max(to, offset) };
  }
  return undefined;
}

/** `view: collapsed` and `view: expanded`, inside a fold's `@{ … }` (#1527, D809). */
function foldCompletions(probe: ProbeResult, doc: DocumentView<JsonDocument>): CompletionItem[] {
  const range = foldInside(doc, probe.offset);
  if (!range) return [];
  const typed = doc.text.slice(range.start, probe.offset);
  return VIEWS.filter((v) => v.startsWith(typed)).map((v) => ({
    label: v,
    kind: 'value',
    insertText: v,
    range,
  }));
}

export function jsonCompletions(
  probe: ProbeResult,
  doc: DocumentView<JsonDocument>
): CompletionItem[] {
  // The lexer's modes: `INITIAL` outside the JSON value, `body` inside it, `string` in a string,
  // `fold` in a fold's `@{ … }` (`foldEnd` at the end of one that is not closed).
  if (probe.mode === 'fold' || probe.mode === 'foldEnd') return foldCompletions(probe, doc);
  if (probe.mode !== 'INITIAL' && probe.mode !== 'body') return [];
  const { text } = doc;
  const range = wordRange(text, doc.result.tokens, probe, STOP);
  const prefix = text.slice(range.start, probe.offset);
  return keywordCompletions(ITEMS, new Set(probe.expected), prefix, range, jsonDocs);
}
