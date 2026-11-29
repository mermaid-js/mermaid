/**
 * JSON diagram completion (DESIGN §4.5, D95, R-LANG-7): the probe's expected kinds mapped to
 * items. An item is offered only when the parser tests its kind at the cursor: the header at the
 * start, `true`, `false` and `null` where a value may start, and `direction` and its values,
 * `classDef`, `class` and `style` outside the value. Inside a string, a comment or
 * the front matter nothing is offered.
 */
import type { CompletionItem, DocumentView, ProbeResult } from '@mermaid-js/core/parser-kit';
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

export function jsonCompletions(
  probe: ProbeResult,
  doc: DocumentView<JsonDocument>
): CompletionItem[] {
  // The lexer's modes: `INITIAL` outside the JSON value, `body` inside it, `string` in a string.
  if (probe.mode !== 'INITIAL' && probe.mode !== 'body') return [];
  const { text } = doc;
  const range = wordRange(text, doc.result.tokens, probe, STOP);
  const prefix = text.slice(range.start, probe.offset);
  return keywordCompletions(ITEMS, new Set(probe.expected), prefix, range, jsonDocs);
}
