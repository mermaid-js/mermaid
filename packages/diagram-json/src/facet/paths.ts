/**
 * Paths in the editor (#1530, D793): the paths of the document being edited, for completion and
 * hover. Anything that takes a path, `class` and `style` today and `path@{ view: collapsed }`
 * (#1527), reads the typed word with {@link wordAt} and offers {@link pathCompletions}. Nothing
 * here reaches the layout or the renderer (R-LANG-8).
 */
import type { CompletionItem, Range } from '@mermaid-js/core/parser-kit';
import { span } from '@mermaid-js/shared/parser/facet';
import type { JsonValue } from '../model.ts';
import { parseJson } from '../parser/parser.ts';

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

/** The paths of `text` with the line at `offset` blanked: that line holds the statement being typed. */
export function pathsAround(text: string, offset: number): PathInfo[] {
  let start = offset;
  while (start > 0 && !/[\n\r]/.test(text.charAt(start - 1))) start--;
  let end = offset;
  while (end < text.length && !/[\n\r]/.test(text.charAt(end))) end++;
  const blanked = text.slice(0, start) + ' '.repeat(end - start) + text.slice(end);
  return documentPaths(parseJson(blanked).model.root);
}

/** What a value is, in a few words: `object, 2 keys`, `array, 3 items`, `string`. */
export function describeValue(value: JsonValue): string {
  const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
  if (value.type === 'object') return `object, ${count(value.members.length, 'key', 'keys')}`;
  if (value.type === 'array') return `array, ${count(value.items.length, 'item', 'items')}`;
  return value.type;
}

/** The path's segments: `fruits[0].a` has three. A trailing `.` or `[` has begun the next. */
export function segmentCount(text: string): number {
  let n = 0;
  let i = 0;
  while (i < text.length) {
    n++;
    if (text[i] === '[') {
      i++;
      if (text[i] === '"') {
        i++;
        while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
      }
      while (i < text.length && text[i] !== ']') i++;
      i++;
    } else {
      i += text[i] === '.' ? 1 : 0;
      while (i < text.length && text[i] !== '.' && text[i] !== '[') i++;
    }
  }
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

/**
 * The path being typed at `offset` on its line: after the statement's keyword and blanks, after
 * the last comma, up to the next blank or comma outside a quoted key.
 */
export function wordAt(text: string, offset: number): WrittenPath {
  let lineStart = offset;
  while (lineStart > 0 && !/[\n\r]/.test(text.charAt(lineStart - 1))) lineStart--;
  const operand = /^[\t ]*\w+[\t ]+/.exec(text.slice(lineStart, offset));
  const from = lineStart + (operand?.[0].length ?? 0);
  const start = pathList(text, span(from, Math.max(from, offset))).at(-1)?.range.start ?? from;
  let end = start;
  let quoted = false;
  for (; end < text.length && !/[\n\r]/.test(text.charAt(end)); end++) {
    const c = text.charAt(end);
    // An open quote with no closing one on the line ends where the cursor is.
    if (quoted && end === offset && !/^[^\n\r]*"/.test(text.slice(end))) break;
    if (quoted) {
      if (c === '\\') end++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (end >= offset && (c === ',' || c === ' ' || c === '\t')) break;
  }
  end = Math.max(Math.min(end, text.length), offset);
  return { text: text.slice(start, end), range: span(start, end) };
}

/** The items of `paths` that continue `typed`, one segment further at most. */
export function pathCompletions(
  paths: readonly PathInfo[],
  typed: string,
  range: Range
): CompletionItem[] {
  const open = /[.[]$/.test(typed);
  const reach = Math.max(segmentCount(typed), 1) + (open || typed === '' ? 0 : 1);
  const out: CompletionItem[] = [];
  for (const { path, value } of paths) {
    if (!path.startsWith(typed) || segmentCount(path) > reach) continue;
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
