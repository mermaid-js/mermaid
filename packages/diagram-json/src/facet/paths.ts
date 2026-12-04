/**
 * Paths in the editor (#1530, D793): the paths of the document being edited, for completion and
 * hover. Anything that takes a path, `class` and `style` today and `path@{ view: collapsed }`
 * (#1527), reads the typed word with {@link wordAt} and offers {@link pathCompletions}. Nothing
 * here reaches the layout or the renderer (R-LANG-8).
 */
import type { CompletionItem, Range } from '@mermaid-js/core/parser-kit';
import { span } from '@mermaid-js/shared/parser/facet';
import type { JsonValue } from '../model.ts';
import { detectYaml } from '../parser/detect.ts';
import { parseJson } from '../parser/parser.ts';
import { parseYamlDiagram } from '../parser/yaml.ts';

/** A value of the document, by its path. */
export interface PathInfo {
  readonly path: string;
  readonly value: JsonValue;
}

/**
 * The values of a document that a path names, the document first and parents before children.
 * A repeated key names its first value only, as a statement resolves it.
 */
export function documentPaths(root: JsonValue | undefined): PathInfo[] {
  const out: PathInfo[] = [];
  const seen = new Set<string>();
  const visit = (value: JsonValue): void => {
    if (seen.has(value.path)) return;
    seen.add(value.path);
    out.push({ path: value.path, value });
    if (value.type === 'object') for (const m of value.members) visit(m.value);
    else if (value.type === 'array') for (const item of value.items) visit(item);
  };
  if (root) visit(root);
  return out;
}

const LINE = /[^\n\r]*/y;
const STATEMENT_LINE =
  /^[\t ]*(?:(?:direction|classDef|class|style)(?:[\t \r\n]|$)|[^"{[\n\r]*@\{)/;

/** `text` with the line holding `at` blanked. */
function blankLine(text: string, at: number): string {
  let start = at;
  while (start > 0 && !/[\n\r]/.test(text.charAt(start - 1))) start--;
  LINE.lastIndex = start;
  const end = start + (LINE.exec(text)?.[0].length ?? 0);
  return text.slice(0, start) + ' '.repeat(end - start) + text.slice(end);
}

/** The line of `text` that starts at or before `at`. */
const lineStartOf = (text: string, at: number): number =>
  Math.max(text.lastIndexOf('\n', at - 1), text.lastIndexOf('\r', at - 1)) + 1;

/** A parse of `text` where every statement line that does not parse is blanked, and the text. */
export interface Cleaned {
  readonly source: string;
  readonly parsed: ReturnType<typeof parseJson> | ReturnType<typeof parseYamlDiagram>;
}

function canBlankLine(
  source: string,
  start: number,
  offset: number,
  isYaml: boolean,
  parsed: Cleaned['parsed']
): boolean {
  if (start === lineStartOf(source, offset)) return false;
  if (!STATEMENT_LINE.test(source.slice(start))) return false;
  if (!isYaml) return true;
  const headerEnd = parsed.ast.children[0]?.range.end ?? 0;
  const rootStart = parsed.model.root?.range.start;
  return start > headerEnd && (rootStart === undefined || start < rootStart);
}

/**
 * `text` with each statement line that does not parse blanked, so one error leaves the other
 * statements and the paths. The line at `offset` is blanked first when `typing`: it holds the
 * statement being typed, and otherwise it is left as it is. Offsets stay as they were.
 */
export function withoutBadStatements(text: string, offset: number, typing: boolean): Cleaned {
  const isYaml = detectYaml(text);
  const parse = (s: string) => (isYaml ? parseYamlDiagram(s, { recover: typing }) : parseJson(s));
  let source = typing ? blankLine(text, offset) : text;
  let parsed = parse(source);
  for (let round = 0; round < 8; round++) {
    const bad = parsed.diagnostics.find((d) => d.severity === 'error');
    if (!bad) break;
    const start = lineStartOf(source, bad.range.start);
    if (!canBlankLine(source, start, offset, isYaml, parsed)) break;
    source = blankLine(source, bad.range.start);
    parsed = parse(source);
  }
  return { source, parsed };
}

/** The paths of `text`, the statement at `offset` being typed. */
export function pathsAround(text: string, offset: number): PathInfo[] {
  return documentPaths(withoutBadStatements(text, offset, true).parsed.model.root);
}

/** What a value is, in a few words: `object, 2 keys`, `array, 3 items`, `string`. */
export function describeValue(value: JsonValue): string {
  const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
  if (value.type === 'object') return `object, ${count(value.members.length, 'key', 'keys')}`;
  if (value.type === 'array') return `array, ${count(value.items.length, 'item', 'items')}`;
  if (value.type === 'alias') return `alias *${value.name}`;
  return value.type;
}

/** The end of the quoted key that opens at `i` (after its closing quote), or the text's end. */
function quotedEnd(text: string, i: number): number {
  let j = i + 1;
  while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
  return Math.min(j + 1, text.length);
}

/** The end of the segment at `i`: `.key`, `key`, `[0]` or `["key"]`, or what of it is typed. */
function segmentEnd(text: string, i: number): number {
  let j = i;
  if (text[j] === '[') {
    j = text[j + 1] === '"' ? quotedEnd(text, j + 1) : j + 1;
    while (j < text.length && text[j] !== ']') j++;
    return j + 1;
  }
  if (text[j] === '.') j++;
  while (j < text.length && text[j] !== '.' && text[j] !== '[') j++;
  return j;
}

/** The path's segments: `fruits[0].a` has three. A trailing `.` or `[` has begun the next. */
function segmentCount(text: string): number {
  let n = 0;
  for (let i = 0; i < text.length; i = segmentEnd(text, i)) n++;
  return n;
}

/** A path as written in a statement, with where it stands. */
export interface WrittenPath {
  readonly text: string;
  readonly range: Range;
}

/**
 * The comma-separated paths of `range` (a `class` statement's paths, or a `style` statement's
 * one), a comma inside a quoted key being part of it.
 */
export function pathList(text: string, range: Range): WrittenPath[] {
  const out: WrittenPath[] = [];
  let from = range.start;
  let quoted = false;
  const cut = (to: number): void => {
    out.push({ text: text.slice(from, to), range: span(from, to) });
  };
  for (let i = range.start; i < range.end; i++) {
    const c = text.charAt(i);
    if (quoted) {
      if (c === '\\') i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      cut(i);
      from = i + 1;
    }
  }
  cut(range.end);
  return out;
}

/** Where the path of a statement starts on the line at `offset`: after a `class` or `style`, else at its first word. */
function operandStart(text: string, offset: number): number {
  let lineStart = offset;
  while (lineStart > 0 && !/[\n\r]/.test(text.charAt(lineStart - 1))) lineStart--;
  const before = text.slice(lineStart, offset);
  const keyword = /^[\t ]*(?:class|style)[\t ]+/.exec(before);
  return lineStart + (keyword ?? /^[\t ]*/.exec(before))![0].length;
}

/** Where the path begun at `start` ends: at a blank, a comma or an `@` outside quotes after `offset`. */
function itemEnd(text: string, start: number, offset: number): number {
  let i = start;
  while (i < text.length && !/[\n\r]/.test(text.charAt(i))) {
    if (text[i] === '"') {
      // An open quote with no closing one on the line ends where the cursor is.
      if (!/^[^\n\r]*"/.test(text.slice(i + 1))) return Math.max(i, offset);
      i = quotedEnd(text, i);
    } else if (i >= offset && /[,@\t ]/.test(text.charAt(i))) break;
    else i++;
  }
  return Math.max(i, offset);
}

/**
 * The path being typed at `offset` on its line: after the statement's keyword (a fold's line has
 * none) and the last comma, up to the next blank, comma or `@` outside a quoted key.
 */
export function wordAt(text: string, offset: number): WrittenPath {
  const from = operandStart(text, offset);
  const start = pathList(text, span(from, Math.max(from, offset))).at(-1)?.range.start ?? from;
  const end = itemEnd(text, start, offset);
  return { text: text.slice(start, end), range: span(start, end) };
}

/** How `typed` may be written for the path it names: `$.a` is `a`, and `[0` is `$[0`. */
function forms(typed: string): string[] {
  const out = [typed];
  if (typed.startsWith('$.')) out.push(typed.slice(2));
  if (typed.startsWith('[') && !typed.startsWith('["')) out.push(`$${typed}`);
  return out;
}

/** The items of `paths` that continue `typed`, one segment further at most. */
export function pathCompletions(
  paths: readonly PathInfo[],
  typed: string,
  range: Range
): CompletionItem[] {
  const out: CompletionItem[] = [];
  for (const { path, value } of paths) {
    if (!forms(typed).some((t) => continues(path, t))) continue;
    out.push({
      label: path,
      kind: 'property',
      insertText: path,
      range,
      detail: describeValue(value),
    });
  }
  return out;
}

/** Whether `path` continues `typed` by at most one segment. */
function continues(path: string, typed: string): boolean {
  const open = /[.[]$/.test(typed);
  const reach = Math.max(segmentCount(typed), 1) + (open || typed === '' ? 0 : 1);
  return path.startsWith(typed) && segmentCount(path) <= reach;
}
