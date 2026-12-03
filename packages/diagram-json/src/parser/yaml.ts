import {
  isBlank,
  kindSet,
  lineEnd,
  newlineAt,
  ParseState,
  STOP,
  TokenCursor,
  TokenWriter,
} from '@mermaid-js/core/parser-kit';
import type { Diagnostic, ParseOptions, ParseResult, Range } from '@mermaid-js/core/parser-kit';
import { diagramStart } from '@mermaid-js/core/preprocess';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';
import { parsePreamble } from '@mermaid-js/shared/parser/preamble';
import { JSON_DUPLICATE_KEY, JSON_PARSE } from '../codes.ts';
import type { JsonMember, JsonModel, JsonObject, JsonScalar, JsonValue } from '../model.ts';
import type {
  JsonArrayNode,
  JsonDocument,
  JsonMemberNode,
  JsonObjectNode,
  JsonValueNode,
} from './ast.ts';
import { lexYamlStatements } from './lexer.ts';
import { indexPath, keyPath, ROOT_PATH } from './path.ts';
import { StatementParser } from './statements.ts';
import { JSON_TRIVIA, T } from './tokens.ts';
import { parseYamlDocument } from './yaml-reader/index.ts';
import type {
  YamlAliasNode,
  YamlMapNode,
  YamlNode,
  YamlScalarNode,
  YamlSeqNode,
} from './yaml-reader/index.ts';

export type YamlParseResult = ParseResult<JsonModel, JsonDocument>;

const NO_FOLLOW = /* @__PURE__ */ kindSet();

const YAML_SYNTAX = 'YAML_SYNTAX';
const EMPTY_BODY = 'Invalid YAML: expected a YAML value, got the end of the text.';
const RE_DOC_START = /^---(?:\s|$)/;
const RE_DOC_END = /^\.\.\.(?:\s|$)/;
const RE_STANDALONE_START = /^---(?:\s+(?:#.*)?)?$/;
const RE_STANDALONE_END = /^\.\.\.(?:\s+(?:#.*)?)?$/;
const RE_HEADER = /^yaml(?:-beta)?$/;
const NO_TAG = 'Invalid YAML: tags (`!`) are not supported.';
const NO_COMPLEX_KEY = 'Invalid YAML: complex (`?`) mapping keys are not supported.';
const SECOND_DOC = 'Invalid YAML: a YAML diagram holds a single document.';
const INLINE_DOC_START = 'Invalid YAML: start the YAML document on the next line after `---`.';
const INLINE_DOC_END = 'Invalid YAML: unexpected content after `...`.';

interface HeaderScan {
  readonly range: Range;
  readonly bodyStart: number;
  readonly error?: Diagnostic;
}

function makeError(code: string, message: string, range: Range): Diagnostic {
  return { severity: 'error', code, message, range };
}

function skipDirectives(pos: number, directiveEnd: ReadonlyMap<number, number>): number {
  let cur = pos;
  while (directiveEnd.has(cur)) cur = directiveEnd.get(cur)!;
  return cur;
}

function readHeaderWord(
  src: string,
  start: number,
  directiveEnd: ReadonlyMap<number, number>
): { word: string; end: number; pos: number } {
  let pos = start;
  let end = start;
  let word = '';
  while (pos < src.length) {
    const next = skipDirectives(pos, directiveEnd);
    if (next !== pos) {
      pos = next;
      continue;
    }
    const c = src.charCodeAt(pos);
    if (isBlank(c) || newlineAt(src, pos) > 0 || src.startsWith('%%', pos)) break;
    word += src[pos]!;
    pos++;
    end = pos;
  }
  return { word, end, pos };
}

function skipHeaderBlanks(
  src: string,
  from: number,
  directiveEnd: ReadonlyMap<number, number>
): number {
  let tail = from;
  while (tail < src.length) {
    const next = skipDirectives(tail, directiveEnd);
    if (next !== tail) {
      tail = next;
      continue;
    }
    if (!isBlank(src.charCodeAt(tail))) break;
    tail++;
  }
  return tail;
}

function headerError(
  word: string,
  start: number,
  end: number,
  tail: number,
  eol: number,
  hasTrailing: boolean
): Diagnostic | undefined {
  if (!RE_HEADER.test(word)) {
    return makeError(YAML_SYNTAX, 'Invalid YAML: expected `yaml` or `yaml-beta`.', {
      start,
      end,
    });
  }
  if (!hasTrailing) return undefined;
  return makeError(
    YAML_SYNTAX,
    'Invalid YAML: the header stands alone on its line; start the YAML document on the next line.',
    { start: tail, end: eol }
  );
}

function scanHeader(src: string, pre: PreprocessResult): HeaderScan {
  const start = diagramStart(src, pre);
  const directiveEnd = new Map(pre.directives.map((d) => [d.range.start, d.range.end]));
  const { word, end, pos } = readHeaderWord(src, start, directiveEnd);
  const tail = skipHeaderBlanks(src, pos, directiveEnd);
  const hasTrailing =
    tail < src.length && newlineAt(src, tail) === 0 && !src.startsWith('%%', tail);
  const eol = src.startsWith('%%', tail) || hasTrailing ? lineEnd(src, tail) : tail;
  const nl = newlineAt(src, eol);
  const bodyStart = nl > 0 ? eol + nl : src.length;
  const error = headerError(word, start, end, tail, eol, hasTrailing);
  return { range: { start, end }, bodyStart, ...(error ? { error } : {}) };
}

interface BodyLine {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

function collectLines(src: string, from: number): BodyLine[] {
  const out: BodyLine[] = [];
  let pos = from;
  while (pos < src.length) {
    const end = lineEnd(src, pos);
    out.push({ start: pos, end, text: src.slice(pos, end) });
    const nl = newlineAt(src, end);
    if (nl === 0) break;
    pos = end + nl;
  }
  return out;
}

function nextContentLine(lines: readonly BodyLine[], from: number): number {
  for (let i = from; i < lines.length; i++) {
    const t = lines[i]!.text.trim();
    if (t !== '' && !t.startsWith('#')) return i;
  }
  return -1;
}

function leadingSpaces(text: string): string {
  let n = 0;
  while (text[n] === ' ') n++;
  return text.slice(0, n);
}

function firstNonSpace(text: string): number {
  let n = 0;
  while (n < text.length && (text[n] === ' ' || text[n] === '\t')) n++;
  return n;
}

const unindent = (text: string, indent: string): string =>
  indent !== '' && text.startsWith(indent) ? text.slice(indent.length) : text;

interface BodySlice {
  readonly lines: readonly BodyLine[];
  readonly firstIdx: number;
  readonly contentIdx: number;
  readonly start: number;
  readonly end: number;
  readonly indent: string;
  readonly error?: Diagnostic;
}

function inlineMarkerError(line: BodyLine, at: number, message: string): Diagnostic {
  const after = at + 3 + firstNonSpace(line.text.slice(at + 3 - line.start));
  return makeError(YAML_SYNTAX, message, { start: after, end: line.end });
}

function afterDocEndError(lines: readonly BodyLine[], from: number): Diagnostic | undefined {
  const after = nextContentLine(lines, from);
  if (after < 0) return undefined;
  const nextAt = lines[after]!.start + firstNonSpace(lines[after]!.text);
  return makeError(YAML_SYNTAX, SECOND_DOC, { start: nextAt, end: lines[after]!.end });
}

type LineMarkerOutcome =
  | { readonly kind: 'empty' }
  | { readonly kind: 'stop'; readonly end: number; readonly error?: Diagnostic }
  | { readonly kind: 'error'; readonly error: Diagnostic };

function checkDocEndLine(
  lines: readonly BodyLine[],
  i: number,
  contentIdx: number,
  indent: string,
  text: string
): LineMarkerOutcome {
  const line = lines[i]!;
  if (!RE_STANDALONE_END.test(text)) {
    const at = line.start + indent.length;
    return { kind: 'stop', end: line.start, error: inlineMarkerError(line, at, INLINE_DOC_END) };
  }
  const after = afterDocEndError(lines, i + 1);
  if (i === contentIdx && !after) return { kind: 'empty' };
  return { kind: 'stop', end: line.start, ...(after ? { error: after } : {}) };
}

function checkMarker(
  lines: readonly BodyLine[],
  i: number,
  contentIdx: number,
  indent: string
): LineMarkerOutcome | undefined {
  const line = lines[i]!;
  const text = unindent(line.text, indent);
  const at = line.start + indent.length;
  if (RE_DOC_START.test(text)) {
    return { kind: 'error', error: makeError(YAML_SYNTAX, SECOND_DOC, { start: at, end: at + 3 }) };
  }
  return RE_DOC_END.test(text) ? checkDocEndLine(lines, i, contentIdx, indent, text) : undefined;
}

function checkBodyLine(
  lines: readonly BodyLine[],
  i: number,
  contentIdx: number,
  indent: string,
  markerIndent: string
): LineMarkerOutcome | undefined {
  const line = lines[i]!;
  const trimmed = line.text.trim();
  if (trimmed === '' || trimmed.startsWith('#')) return undefined;
  if (indent !== '' && !line.text.startsWith(indent)) {
    if (markerIndent.length < indent.length && line.text.startsWith(markerIndent)) {
      const marker = checkMarker(lines, i, contentIdx, markerIndent);
      if (marker) return marker;
    }
    const at = line.start + firstNonSpace(line.text);
    return {
      kind: 'error',
      error: makeError(YAML_SYNTAX, 'Invalid YAML: bad indentation of a mapping entry.', {
        start: at,
        end: at + 1,
      }),
    };
  }
  return checkMarker(lines, i, contentIdx, indent);
}

function scanBodyMarkers(
  lines: readonly BodyLine[],
  contentIdx: number,
  indent: string,
  markerIndent: string,
  srcLength: number
): { end: number; error?: Diagnostic } | undefined {
  let error: Diagnostic | undefined;
  for (let i = contentIdx; i < lines.length; i++) {
    const step = checkBodyLine(lines, i, contentIdx, indent, markerIndent);
    if (!step) continue;
    if (step.kind === 'empty') return undefined;
    if (step.kind === 'stop') {
      error ??= step.error;
      return { end: step.end, ...(error ? { error } : {}) };
    }
    error ??= step.error;
  }
  return { end: srcLength, ...(error ? { error } : {}) };
}

type FirstLineOutcome =
  | { readonly kind: 'empty' }
  | { readonly kind: 'error'; readonly contentIdx: number; readonly error: Diagnostic }
  | { readonly kind: 'ok'; readonly contentIdx: number };

function inspectFirstLine(
  lines: readonly BodyLine[],
  firstIdx: number,
  indent: string
): FirstLineOutcome {
  const firstLine = lines[firstIdx]!;
  const firstText = unindent(firstLine.text, indent);
  const firstAt = firstLine.start + indent.length;
  if (RE_STANDALONE_START.test(firstText)) {
    const contentIdx = nextContentLine(lines, firstIdx + 1);
    return contentIdx < 0 ? { kind: 'empty' } : { kind: 'ok', contentIdx };
  }
  if (RE_DOC_START.test(firstText)) {
    return {
      kind: 'error',
      contentIdx: firstIdx,
      error: inlineMarkerError(firstLine, firstAt, INLINE_DOC_START),
    };
  }
  if (RE_STANDALONE_END.test(firstText)) {
    const error = afterDocEndError(lines, firstIdx + 1);
    return error ? { kind: 'error', contentIdx: firstIdx, error } : { kind: 'empty' };
  }
  if (RE_DOC_END.test(firstText)) {
    return {
      kind: 'error',
      contentIdx: firstIdx,
      error: inlineMarkerError(firstLine, firstAt, INLINE_DOC_END),
    };
  }
  return { kind: 'ok', contentIdx: firstIdx };
}

function prepareBody(src: string, bodyStart: number): BodySlice | undefined {
  const lines = collectLines(src, bodyStart);
  const firstIdx = nextContentLine(lines, 0);
  if (firstIdx < 0) return undefined;
  const markerIndent = leadingSpaces(lines[firstIdx]!.text);
  const first = inspectFirstLine(lines, firstIdx, markerIndent);
  if (first.kind === 'empty') return undefined;
  if (first.kind === 'error') {
    const start = lines[firstIdx]!.start;
    return {
      lines,
      firstIdx,
      contentIdx: first.contentIdx,
      start,
      end: start,
      indent: markerIndent,
      error: first.error,
    };
  }
  const indent = leadingSpaces(lines[first.contentIdx]!.text);
  const scanned = scanBodyMarkers(lines, first.contentIdx, indent, markerIndent, src.length);
  if (!scanned) return undefined;
  return {
    lines,
    firstIdx,
    contentIdx: first.contentIdx,
    start: lines[first.contentIdx]!.start,
    end: scanned.end,
    indent,
    ...(scanned.error ? { error: scanned.error } : {}),
  };
}

function isComplexQuestion(src: string, range: Range): boolean {
  const raw = src.slice(range.start, range.end);
  if (!raw.startsWith('?')) return false;
  return raw.length === 1 ? src[range.end] !== ':' : /\s/.test(raw[1]!);
}

function findSeqComplexKey(node: YamlSeqNode, src: string): Diagnostic | undefined {
  for (const item of node.items) {
    const hit = findAstComplexKey(item, src);
    if (hit) return hit;
  }
  return undefined;
}

function findMapComplexKey(node: YamlMapNode, src: string): Diagnostic | undefined {
  for (const pair of node.pairs) {
    if (isComplexQuestion(src, pair.keyRange)) {
      return makeError(YAML_SYNTAX, NO_COMPLEX_KEY, {
        start: pair.keyRange.start,
        end: pair.keyRange.start + 1,
      });
    }
    const hit = pair.value ? findAstComplexKey(pair.value, src) : undefined;
    if (hit) return hit;
  }
  return undefined;
}

function findAstComplexKey(node: YamlNode, src: string): Diagnostic | undefined {
  if (node.kind === 'alias') return undefined;
  if (node.kind === 'scalar') {
    if (node.style !== 'plain' || !isComplexQuestion(src, node.range)) return undefined;
    return makeError(YAML_SYNTAX, NO_COMPLEX_KEY, {
      start: node.range.start,
      end: node.range.start + 1,
    });
  }
  return node.kind === 'seq' ? findSeqComplexKey(node, src) : findMapComplexKey(node, src);
}

function quotedEscapeStep(text: string, i: number, q: string): number {
  if (q === '"' && text[i] === '\\') return 2;
  if (q === "'" && text[i] === "'" && text[i + 1] === "'") return 2;
  return 0;
}

function colonAfterQuotedKey(text: string, from: number): number | undefined {
  const q = text[from]!;
  let i = from + 1;
  while (i < text.length) {
    const step = quotedEscapeStep(text, i, q);
    if (step > 0) {
      i += step;
      continue;
    }
    if (text[i++] === q) break;
  }
  while (i < text.length && isBlank(text.charCodeAt(i))) i++;
  return text[i] === ':' ? i : undefined;
}

function colonAfterPlainKey(text: string, from: number): number | undefined {
  let i = from;
  while (i < text.length) {
    const c = text[i]!;
    if (c === ':' && (i + 1 >= text.length || isBlank(text.charCodeAt(i + 1)))) return i;
    if (c === '#' && (i === from || isBlank(text.charCodeAt(i - 1)))) return undefined;
    i++;
  }
  return undefined;
}

function valueStartAfterColon(text: string, from: number): number | undefined {
  const colon =
    text[from] === '"' || text[from] === "'"
      ? colonAfterQuotedKey(text, from)
      : colonAfterPlainKey(text, from);
  if (colon === undefined) return undefined;
  let i = colon + 1;
  if (i < text.length && !isBlank(text.charCodeAt(i))) return undefined;
  while (i < text.length && isBlank(text.charCodeAt(i))) i++;
  return i < text.length ? i : undefined;
}

function indicatorOnLine(line: BodyLine, indent: string): Diagnostic | undefined {
  const text = unindent(line.text, indent);
  const base = line.start + (line.text.length - text.length);
  let k = firstNonSpace(text);
  while (text[k] === '-' && (k + 1 === text.length || isBlank(text.charCodeAt(k + 1)))) {
    k++;
    while (k < text.length && isBlank(text.charCodeAt(k))) k++;
  }
  const check = (at: number): Diagnostic | undefined => {
    const c = text[at];
    if (
      c === '?' &&
      (at + 1 === text.length || isBlank(text.charCodeAt(at + 1)) || text[at + 1] === '#')
    ) {
      return makeError(YAML_SYNTAX, NO_COMPLEX_KEY, { start: base + at, end: base + at + 1 });
    }
    if (c === '!') {
      return makeError(YAML_SYNTAX, NO_TAG, { start: base + at, end: base + at + 1 });
    }
    return undefined;
  };
  const direct = check(k);
  if (direct) return direct;
  const val = valueStartAfterColon(text, k);
  return val === undefined ? undefined : check(val);
}

function findErrorLineIndex(slice: BodySlice, pos: number): number {
  let errIdx = -1;
  for (let i = slice.contentIdx; i < slice.lines.length; i++) {
    if (slice.lines[i]!.start <= pos) errIdx = i;
    else break;
  }
  return errIdx;
}

function matchesCandidate(
  hit: Diagnostic | undefined,
  isErrLine: boolean,
  lineIndent: number,
  errIndent: number
): hit is Diagnostic {
  return (
    hit !== undefined && (isErrLine || lineIndent < errIndent || hit.message === NO_COMPLEX_KEY)
  );
}

function stopsBackScan(
  isErrLine: boolean,
  lineIndent: number,
  errIndent: number,
  trimmed: string
): boolean {
  return !isErrLine && (lineIndent < errIndent || /^-\s/.test(trimmed));
}

function checkIndicatorCandidate(
  line: BodyLine,
  indent: string,
  isErrLine: boolean,
  errIndent: number
): 'skip' | 'stop' | Diagnostic {
  const text = unindent(line.text, indent);
  const trimmed = text.trim();
  if (trimmed === '' || trimmed.startsWith('#')) return 'skip';
  const lineIndent = leadingSpaces(text).length;
  if (!isErrLine && lineIndent > errIndent) return 'skip';
  const hit = indicatorOnLine(line, indent);
  if (matchesCandidate(hit, isErrLine, lineIndent, errIndent)) return hit;
  return stopsBackScan(isErrLine, lineIndent, errIndent, trimmed) ? 'stop' : 'skip';
}

function indicatorBeforeError(slice: BodySlice, err: Diagnostic): Diagnostic | undefined {
  if (
    !err.message.includes('bad indentation of a mapping entry') &&
    !err.message.includes('tags, anchors')
  ) {
    return undefined;
  }
  const errIdx = findErrorLineIndex(slice, err.range.start);
  if (errIdx < 0) return undefined;
  const errIndent = leadingSpaces(unindent(slice.lines[errIdx]!.text, slice.indent)).length;
  for (let i = errIdx; i >= slice.contentIdx; i--) {
    const out = checkIndicatorCandidate(slice.lines[i]!, slice.indent, i === errIdx, errIndent);
    if (out === 'skip') continue;
    if (out === 'stop') break;
    return out;
  }
  return undefined;
}

function earliest(candidates: (Diagnostic | undefined)[]): Diagnostic | undefined {
  let best: Diagnostic | undefined;
  for (const d of candidates) {
    if (!d) continue;
    if (!best || d.range.start < best.range.start) best = d;
  }
  return best;
}

interface Place {
  readonly path: string;
  readonly ast: string;
}

interface Built<M extends JsonValue = JsonValue, A extends JsonValueNode = JsonValueNode> {
  readonly value: M;
  readonly node: A;
}

function buildScalar(node: YamlScalarNode, src: string, { path, ast }: Place): Built {
  const { range, value } = node;
  if (value === null) {
    return { value: { type: 'null', path, ast, range }, node: { id: ast, type: 'Null', range } };
  }
  if (typeof value === 'boolean') {
    return {
      value: { type: 'boolean', value, path, ast, range },
      node: { id: ast, type: 'Boolean', range },
    };
  }
  if (typeof value === 'number') {
    const text = src.slice(range.start, range.end).trim() || String(value);
    return {
      value: { type: 'number', text, path, ast, range },
      node: { id: ast, type: 'Number', range },
    };
  }
  return {
    value: {
      type: 'string',
      value,
      ...(node.style === 'literal' ? { multiline: true as const } : {}),
      path,
      ast,
      range,
    },
    node: { id: ast, type: 'String', range },
  };
}

function buildSeq(
  node: YamlSeqNode,
  src: string,
  place: Place,
  st: ParseState,
  builtNodes: Map<YamlNode, string>
): Built<JsonValue & { type: 'array' }, JsonArrayNode> {
  builtNodes.set(node, place.ast);
  const span = st.beginStatement('array', node.range.start);
  const items: JsonValue[] = [];
  const children: JsonValueNode[] = [];
  for (const [i, item] of node.items.entries()) {
    const built = buildNode(
      item,
      src,
      { path: indexPath(place.path, i), ast: indexPath(place.ast, i) },
      st,
      builtNodes
    );
    items.push(built.value);
    children.push(built.node);
  }
  st.endStatement(span, node.range.end);
  return {
    value: { type: 'array', items, path: place.path, ast: place.ast, range: node.range },
    node: { id: place.ast, type: 'Array', range: node.range, children },
  };
}

function buildMap(
  node: YamlMapNode,
  src: string,
  place: Place,
  st: ParseState,
  builtNodes: Map<YamlNode, string>
): Built<JsonObject, JsonObjectNode> {
  builtNodes.set(node, place.ast);
  const span = st.beginStatement('object', node.range.start);
  const members: JsonMember[] = [];
  const children: JsonMemberNode[] = [];
  const seen = new Map<string, number>();
  for (const pair of node.pairs) {
    if (!pair.value) continue;
    const n = (seen.get(pair.key) ?? 0) + 1;
    seen.set(pair.key, n);
    if (n > 1) {
      st.diagnostics.warning(
        JSON_DUPLICATE_KEY,
        `The key "${pair.key}" is used more than once; every row is drawn.`,
        pair.keyRange
      );
    }
    const path = keyPath(place.path, pair.key);
    const id = keyPath(place.ast, pair.key);
    const ast = n === 1 ? id : `${id}@${n}`;
    const child = buildNode(pair.value, src, { path, ast }, st, builtNodes);
    members.push({ key: pair.key, keyRange: pair.keyRange, value: child.value });
    children.push({
      id: `key:${ast}`,
      type: 'Member',
      range: { start: pair.keyRange.start, end: child.node.range.end },
      keyRange: pair.keyRange,
      children: [child.node],
    });
  }
  st.endStatement(span, node.range.end);
  return {
    value: { type: 'object', members, path: place.path, ast: place.ast, range: node.range },
    node: { id: place.ast, type: 'Object', range: node.range, children },
  };
}

function buildAlias(
  node: YamlAliasNode,
  src: string,
  place: Place,
  st: ParseState,
  builtNodes: Map<YamlNode, string>
): Built {
  if (node.target.kind === 'scalar') {
    const targetAst = builtNodes.get(node.target) ?? place.ast;
    const scalar = buildScalar(node.target, src, { path: place.path, ast: targetAst })
      .value as JsonScalar;
    return {
      value: {
        type: 'alias',
        name: node.name,
        target: targetAst,
        scalar,
        path: place.path,
        ast: place.ast,
        range: node.range,
      },
      node: { id: place.ast, type: 'Alias', range: node.range },
    };
  }
  const target = builtNodes.get(node.target);
  if (target === undefined) return buildNode(node.target, src, place, st, builtNodes);
  return {
    value: {
      type: 'alias',
      name: node.name,
      target,
      path: place.path,
      ast: place.ast,
      range: node.range,
    },
    node: { id: place.ast, type: 'Alias', range: node.range },
  };
}

function buildNode(
  node: YamlNode,
  src: string,
  place: Place,
  st: ParseState,
  builtNodes: Map<YamlNode, string>
): Built {
  if (node.kind === 'alias') return buildAlias(node, src, place, st, builtNodes);
  if (node.kind === 'scalar') {
    builtNodes.set(node, place.ast);
    return buildScalar(node, src, place);
  }
  if (node.kind === 'seq') return buildSeq(node, src, place, st, builtNodes);
  return buildMap(node, src, place, st, builtNodes);
}

function pickYamlBodyError(
  src: string,
  slice: BodySlice,
  yaml: { readonly diagnostics: readonly Diagnostic[]; readonly root: YamlNode | null | undefined }
): Diagnostic | undefined {
  const yamlErr = earliest(yaml.diagnostics.filter((d) => d.severity === 'error'));
  const snapped = yamlErr ? indicatorBeforeError(slice, yamlErr) : undefined;
  const astQuestion = yaml.root ? findAstComplexKey(yaml.root, src) : undefined;
  return earliest([slice.error, snapped ?? yamlErr, astQuestion]);
}

function parseYamlBody(
  src: string,
  bodyStart: number,
  st: ParseState,
  children: JsonDocument['children']
): JsonValue | undefined {
  const slice = prepareBody(src, bodyStart);
  if (!slice) {
    st.diagnostics.error(JSON_PARSE, EMPTY_BODY, { start: src.length, end: src.length });
    return undefined;
  }
  const yaml = parseYamlDocument(src, {
    start: slice.start,
    end: slice.end,
    indent: slice.indent,
    tree: true,
    anchors: true,
    duplicateKeys: true,
  });
  const error = pickYamlBodyError(src, slice, yaml);
  if (error) {
    st.diagnostics.list.push(error);
    return undefined;
  }
  for (const d of yaml.diagnostics) {
    if (d.code !== 'YAML_DUPLICATE_KEY') st.diagnostics.list.push(d);
  }
  if (!yaml.root) {
    st.diagnostics.error(JSON_PARSE, EMPTY_BODY, { start: src.length, end: src.length });
    return undefined;
  }
  const built = buildNode(yaml.root, src, { path: ROOT_PATH, ast: ROOT_PATH }, st, new Map());
  st.diagnostics.list.sort((a, b) => a.range.start - b.range.start);
  children.push(built.node);
  if (built.value.type !== 'object' && built.value.type !== 'array') {
    st.statement('value', built.node.range);
  }
  return built.value;
}

/** Parse statements before the body and then the YAML body itself. */
function parseStatementsAndBody(
  src: string,
  header: HeaderScan,
  pre: PreprocessResult,
  st: ParseState,
  children: JsonDocument['children']
): { model: JsonModel; tokens: ReturnType<TokenWriter['finish']> } {
  if (header.error) {
    st.diagnostics.list.push(header.error);
    const tokens = new TokenWriter().finish(src);
    const stmt = new StatementParser(
      new TokenCursor(tokens, JSON_TRIVIA),
      st,
      children,
      'Invalid YAML',
      'YAML'
    );
    return { model: stmt.model(undefined, pre.frontMatter?.title), tokens };
  }
  const { tokens, bodyStart } = lexYamlStatements(
    src,
    header.bodyStart,
    pre.directives.map((d) => d.range),
    header.range
  );
  const c = new TokenCursor(tokens, JSON_TRIVIA);
  const stmt = new StatementParser(c, st, children, 'Invalid YAML', 'YAML');
  let root: JsonValue | undefined;
  try {
    if (c.at(T.Header)) c.next();
    stmt.parseBeforeBody();
    root = parseYamlBody(src, bodyStart, st, children);
  } catch (error) {
    if (error !== STOP) throw error;
    c.recovering();
  }
  return { model: stmt.model(root, pre.frontMatter?.title), tokens };
}

/** Parse a YAML diagram into the JSON diagram's model and AST. */
export function parseYamlDiagram(src: string, options: ParseOptions = {}): YamlParseResult {
  const st = new ParseState();
  const { pre } = parsePreamble(src, options, st, NO_FOLLOW);
  const header = scanHeader(src, pre);
  const children: JsonDocument['children'] = [
    { id: 'header', type: 'Header', range: header.range },
  ];
  st.statement('header', header.range);
  const { model, tokens } = parseStatementsAndBody(src, header, pre, st, children);
  return st.result(
    model,
    { id: 'doc', type: 'Document', range: { start: pre.bodyStart, end: src.length }, children },
    tokens,
    options
  );
}
