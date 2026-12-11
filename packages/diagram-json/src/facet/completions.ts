/**
 * JSON diagram completion (DESIGN §4.5, D95, R-LANG-7): the probe's expected kinds mapped to
 * items. An item is offered only when the parser tests its kind at the cursor: the header at the
 * start, `true`, `false` and `null` where a value may start, and `direction` and its values,
 * `classDef`, `class`, `style`, `accTitle` and `accDescr` outside the value, and `view: collapsed` inside a fold's
 * `@{ … }` (#1527). Where `class`, `style` or a fold takes a path, the paths of the document
 * (#1530); after the paths of `class`, the names its `classDef`s define. Inside a string, a
 * comment or the front matter nothing is offered.
 */
import type { CompletionItem, DocumentView, ProbeResult, Range } from '@mermaid-js/core/parser-kit';
import {
  keywordCompletions,
  wordRange,
  type TypedKeywordItem,
} from '@mermaid-js/shared/parser/facet';
import { jsonDocs } from '../generated/docs.ts';
import { yamlDocs } from '../generated/yaml.docs.ts';
import type { JsonDocument } from '../parser/ast.ts';
import { detectYaml } from '../parser/detect.ts';
import { parseJson } from '../parser/parser.ts';
import { T } from '../parser/tokens.ts';
import { parseYamlDiagram } from '../parser/yaml.ts';
import { definedClasses } from './classes.ts';
import { pathCompletions, pathsAround, withoutBadStatements, wordAt } from './paths.ts';

/** Header items per syntax, each paired with its own grammar doc. */
const JSON_HEADERS: readonly TypedKeywordItem[] = [
  { kind: T.Header, label: 'json', item: 'keyword' },
  { kind: T.Header, label: 'json-beta', item: 'keyword' },
];
const YAML_HEADERS: readonly TypedKeywordItem[] = [
  { kind: T.Header, label: 'yaml', item: 'keyword' },
  { kind: T.Header, label: 'yaml-beta', item: 'keyword' },
];

/** Everything completion offers after the header, in the order it is offered. */
const ITEMS: readonly TypedKeywordItem[] = [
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
  { kind: T.AccTitle, label: 'accTitle', item: 'keyword', insert: 'accTitle: ' },
  { kind: T.AccDescr, label: 'accDescr', item: 'keyword', insert: 'accDescr: ' },
];

/** The lexer modes in which a word may be completed. */
const WORD_MODES: ReadonlySet<string> = new Set([
  'INITIAL',
  'statements',
  'direction',
  'body',
  'classDef',
  'class',
  'className',
  'style',
  'styles',
]);

/** Where a word ends: at a blank or at JSON's punctuation. */
const STOP = /[\s{}[\]:,"]/;

/** What a fold's `@{ … }` holds: the two things it may (D796, D831). */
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

/** `view: collapsed` and `view: expanded`, inside a fold's `@{ … }` (#1527, D831). */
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

/** Whether `offset` is in or at the end of the path of a fold, `fruits[0]@{ … }`. */
function inFoldPath(doc: DocumentView<JsonDocument>, offset: number): boolean {
  const t = doc.result.tokens;
  if (!t) return false;
  for (let i = 0; i < t.length; i++) {
    if (t.kind[i] === T.FoldPath && t.start[i]! <= offset && offset <= t.end[i]!) return true;
  }
  return false;
}

/**
 * The probe and the document of a parse that stopped before the cursor, for another line that
 * does not parse: the same text with each such statement line blanked.
 */
function reprobed(
  probe: ProbeResult,
  doc: DocumentView<JsonDocument>,
  isYaml: boolean
): { probe: ProbeResult; doc: DocumentView<JsonDocument> } {
  if (probe.expected.length > 0 || !WORD_MODES.has(probe.mode)) return { probe, doc };
  const { source } = withoutBadStatements(doc.text, probe.offset, false);
  if (source === doc.text) return { probe, doc };
  const opts = { probe: probe.offset, keepTokens: true };
  const result = isYaml ? parseYamlDiagram(source, opts) : parseJson(source, opts);
  return result.probe ? { probe: result.probe, doc: { text: doc.text, result } } : { probe, doc };
}

export function jsonCompletions(
  first: ProbeResult,
  firstDoc: DocumentView<JsonDocument>
): CompletionItem[] {
  const isYaml = detectYaml(firstDoc.text);
  const { probe, doc } = reprobed(first, firstDoc, isYaml);
  // The lexer's modes: `INITIAL`/`statements` outside the value, `body` inside JSON,
  // `direction` after `direction`, `string` in a string, `accessibility` in `accTitle`/`accDescr`,
  // `class`, `className`, `style` and `styles` after those statements' keywords, and `fold` in a
  // fold's line (`foldEnd` at the end of one that is not closed).
  if (probe.mode === 'fold' || probe.mode === 'foldEnd') {
    return inFoldPath(doc, probe.offset) ? pathItems(probe, doc) : foldCompletions(probe, doc);
  }
  if (!WORD_MODES.has(probe.mode)) return [];
  const { text } = doc;
  const expected = new Set(probe.expected);
  if (expected.has(T.Paths) || expected.has(T.Path)) return pathItems(probe, doc);
  if (expected.has(T.ClassName)) return classCompletions(probe, doc);
  const range = wordRange(text, doc.result.tokens, probe, STOP);
  const prefix = text.slice(range.start, probe.offset);
  if (expected.has(T.Header)) {
    return [
      ...keywordCompletions(JSON_HEADERS, expected, prefix, range, jsonDocs),
      ...keywordCompletions(YAML_HEADERS, expected, prefix, range, yamlDocs),
    ];
  }
  return keywordCompletions(ITEMS, expected, prefix, range, isYaml ? yamlDocs : jsonDocs);
}

/** The paths of the document that continue the one being typed. */
function pathItems(probe: ProbeResult, doc: DocumentView<JsonDocument>): CompletionItem[] {
  const { text } = doc;
  const word = wordAt(text, probe.offset);
  const typed = text.slice(word.range.start, probe.offset);
  return pathCompletions(pathsAround(text, probe.offset), typed, word.range);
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
