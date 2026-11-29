/**
 * JSON diagram completion (DESIGN §4.5, D95, R-LANG-7): the probe's expected kinds mapped to
 * items. An item is offered only when the parser tests its kind at the cursor: the header at the
 * start, `true`, `false` and `null` where a value may start, and `direction` and its values,
 * `classDef`, `class` and `style` outside the value. Where `class` or `style` takes a path, the
 * paths of the document (#1530); after the paths of `class`, the names its `classDef`s define.
 * Inside a string, a comment or the front matter nothing is offered.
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
import { definedClasses } from './classes.ts';
import { pathCompletions, pathsAround, wordAt } from './paths.ts';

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

/** The lexer modes in which a word may be completed. */
const WORD_MODES: ReadonlySet<string> = new Set(['INITIAL', 'body', 'class', 'className', 'style']);

/** Where a word ends: at a blank or at JSON's punctuation. */
const STOP = /[\s{}[\]:,"]/;

export function jsonCompletions(
  probe: ProbeResult,
  doc: DocumentView<JsonDocument>
): CompletionItem[] {
  // The lexer's modes: `INITIAL` outside the JSON value, `body` inside it, `string` in a string,
  // `class`, `className` and `style` after those statements' keywords.
  if (!WORD_MODES.has(probe.mode)) return [];
  const { text } = doc;
  const expected = new Set(probe.expected);
  if (expected.has(T.Paths) || expected.has(T.Path)) {
    const word = wordAt(text, probe.offset);
    const typed = text.slice(word.range.start, probe.offset);
    return pathCompletions(pathsAround(text, probe.offset), typed, word.range);
  }
  if (expected.has(T.ClassName)) return classCompletions(probe, doc);
  const range = wordRange(text, doc.result.tokens, probe, STOP);
  const prefix = text.slice(range.start, probe.offset);
  return keywordCompletions(ITEMS, expected, prefix, range, jsonDocs);
}

/** The classes a `classDef` defines, each with its styles. */
function classCompletions(probe: ProbeResult, doc: DocumentView<JsonDocument>): CompletionItem[] {
  const { text } = doc;
  const range = wordRange(text, doc.result.tokens, probe, STOP);
  const prefix = text.slice(range.start, probe.offset);
  return definedClasses(text, doc.result.tokens)
    .filter((c) => c.name.startsWith(prefix))
    .map((c) => ({
      label: c.name,
      kind: 'class',
      insertText: c.name,
      range,
      ...(c.styles.length > 0 ? { detail: c.styles.join(',') } : {}),
    }));
}
