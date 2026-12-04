/**
 * The fold toggle (#1528, D796, D831, D833, D834): a click on a JSON diagram's summary row, or on
 * the stub of a folded fan-out item, adds or removes a `path@{ view: … }` line in the diagram text
 * and draws the diagram again (`MountContext.rerender`).
 *
 * What is clickable is read from the svg, as the diagram draws it: a row (`g.json-row`, its
 * `data-id` the path) that holds `.json-port` is open, and one that holds `.json-collapsed` is
 * folded; a box (`g.json-box`) that holds `.json-collapsed` and no row is a stub. Folding appends
 * `path@{ view: collapsed }`; unfolding removes the statements for the path, however spelled
 * (`["a"]`, `$.a`, quoted YAML), and, when none of them folded it or `json.collapseDepth` is set
 * (a row can also be folded by depth), appends `path@{ view: expanded }`, which keeps it open.
 * The text keeps one statement per path. The toggle is the integrator's: `interactions` is a
 * secure key of the plugin's config fragment, so diagram text can neither turn it on nor off.
 * Binds JSON and YAML diagrams, and only where the adapter can draw again.
 */
import type { MountContext } from '@mermaid-js/core';
import {
  AT,
  BACKSLASH,
  COLON,
  DASH,
  DOT,
  DQUOTE,
  HASH,
  isBlank,
  isDigit,
  isLetter,
  LBRACE,
  LBRACKET,
  lineEnd,
  newlineAt,
  RBRACKET,
  scanWhile,
  UNDERSCORE,
} from '@mermaid-js/core/parser-kit';
import {
  diagramStart,
  firstPartyDetects,
  preprocess,
  type PreprocessResult,
} from '@mermaid-js/core/preprocess';
import { defineFeature, type AnyFeature } from './feature.ts';
import { ownIds, type Scope } from './scope.ts';

const classes = (el: Element): string[] => (el.getAttribute('class') ?? '').split(' ');

/** The descendants of `el` (an element's own children, depth first). */
function below(el: Element): Element[] {
  return [...el.children].flatMap((c) => [c, ...below(c)]);
}

const holds = (el: Element, cls: string): boolean =>
  below(el).some((c) => classes(c).includes(cls));

function rowTarget(el: Element, path: string): { path: string; folded: boolean } | undefined {
  if (holds(el, 'json-alias')) return undefined;
  if (holds(el, 'json-collapsed')) return { path, folded: true };
  return holds(el, 'json-port') ? { path, folded: false } : undefined;
}

/** The path of an element that folds or unfolds when clicked, and whether it is folded now. */
function target(el: Element): { path: string; folded: boolean } | undefined {
  const path = el.getAttribute('data-id');
  if (path === null) return undefined;
  // A repeated key's later value (`data-ast` `d@2` beside `data-id` `d`) has no path of its
  // own: a path names the first of a repeated key (D793), so no statement can fold it alone.
  const ast = el.getAttribute('data-ast');
  if (ast && ast !== path) return undefined;
  const own = classes(el);
  if (own.includes('json-row')) return rowTarget(el, path);
  // A stub is a box that is only its header and its marker (D834).
  if (own.includes('json-box') && holds(el, 'json-collapsed') && !holds(el, 'json-row'))
    return { path, folded: true };
  return undefined;
}

/** A path as the model writes it: `["a"].b` and `$.a.b` are `a.b` (D793). */
const plain = (path: string): string =>
  path
    .trim()
    .replace(/\["([A-Za-z_$][\w$]*)"\]/g, '.$1')
    .replace(/^\.|^\$\./, '');

/** A fold statement on a line of its own, YAML quotes and blanks allowed: the path and the view. */
const STATEMENT =
  /^[\t ]*(.+?)@\{[\t ]*["']?view["']?[\t ]*:[\t ]*["']?(collapsed|expanded)["']?[\t ]*\}[\t ]*(?:%%.*)?(?:\r?\n|$)/gm;

const FOLD_LINE =
  /^([\t ]*)(.+?)@\{[\t ]*["']?view["']?[\t ]*:[\t ]*["']?(collapsed|expanded)["']?[\t ]*\}[\t ]*(?:%%.*)?(?:\r?\n|$)/;

const DOLLAR = 0x24;
const YAML_HEADER = /^yaml(?:-beta)?(?![\w-])/;
const YAML_STATEMENT_WORDS: ReadonlySet<string> = new Set([
  'direction',
  'classDef',
  'class',
  'style',
]);

const isWordChar = (c: number): boolean =>
  isLetter(c) || isDigit(c) || c === DASH || c === UNDERSCORE;

const isPathChar = (c: number): boolean =>
  isLetter(c) ||
  isDigit(c) ||
  c === UNDERSCORE ||
  c === DOLLAR ||
  c === DOT ||
  c === LBRACKET ||
  c === RBRACKET;

function quotedStringEnd(src: string, i: number): number {
  const stop = lineEnd(src, i);
  let j = i + 1;
  while (j < stop) {
    const c = src.charCodeAt(j);
    if (c === DQUOTE) return j + 1;
    j += c === BACKSLASH ? 2 : 1;
  }
  return stop;
}

function foldPathEnd(src: string, i: number): number {
  let j = i;
  while (j < src.length) {
    const c = src.charCodeAt(j);
    if (c === DQUOTE) j = quotedStringEnd(src, j);
    else if (isPathChar(c)) j++;
    else break;
  }
  return j > i && src.charCodeAt(j) === AT && src.charCodeAt(j + 1) === LBRACE ? j : -1;
}

function nextLineStart(src: string, pos: number): number {
  const eol = lineEnd(src, pos);
  return eol + newlineAt(src, eol);
}

function hasKeywordOperand(src: string, end: number): boolean {
  if (end === src.length || newlineAt(src, end) > 0 || src.startsWith('%%', end)) return true;
  if (!isBlank(src.charCodeAt(end))) return false;
  const ch = src.charCodeAt(scanWhile(src, end, isBlank));
  return ch !== COLON && ch !== HASH;
}

function isYamlSource(src: string, pre: PreprocessResult, start: number): boolean {
  return firstPartyDetects(src, start, pre)((text) => YAML_HEADER.test(text));
}

function yamlHeader(
  src: string,
  pre: PreprocessResult,
  start: number
): {
  afterHeader: number;
  headerIndent: string;
  directiveEnd: ReadonlyMap<number, number>;
} {
  const directiveEnd = new Map(pre.directives.map((d) => [d.range.start, d.range.end]));
  let lineStart = start;
  while (lineStart > 0 && src[lineStart - 1] !== '\n' && src[lineStart - 1] !== '\r') lineStart--;
  const headerIndent = src.slice(lineStart, scanWhile(src, lineStart, isBlank));
  if (!isYamlSource(src, pre, start)) {
    return { afterHeader: pre.bodyStart, headerIndent, directiveEnd };
  }
  let pos = start;
  while (pos < src.length) {
    const dir = directiveEnd.get(pos);
    if (dir !== undefined) {
      pos = dir;
      continue;
    }
    if (newlineAt(src, pos) > 0) break;
    pos++;
  }
  return { afterHeader: pos + newlineAt(src, pos), headerIndent, directiveEnd };
}

function skipLineDirectives(
  src: string,
  from: number,
  directiveEnd: ReadonlyMap<number, number>
): { pos: number; hasDirective: boolean } {
  let pos = from;
  let hasDirective = false;
  while (pos < src.length) {
    if (isBlank(src.charCodeAt(pos))) {
      pos = scanWhile(src, pos, isBlank);
      continue;
    }
    const dir = src.startsWith('%%', pos) ? directiveEnd.get(pos) : undefined;
    if (dir === undefined) break;
    pos = dir;
    hasDirective = true;
  }
  return { pos, hasDirective };
}

type LineClassification =
  | { readonly kind: 'trivia'; readonly end: number }
  | { readonly kind: 'fold'; readonly end: number }
  | { readonly kind: 'stmt'; readonly end: number }
  | { readonly kind: 'body' };

function classifyAccessibility(
  src: string,
  pos: number,
  word: string,
  wordEnd: number
): LineClassification {
  const afterWord = scanWhile(src, wordEnd, isBlank);
  const ch = src.charCodeAt(afterWord);
  if (ch === COLON) return { kind: 'stmt', end: nextLineStart(src, pos) };
  if (word !== 'accDescr' || ch !== LBRACE) return { kind: 'body' };
  const close = src.indexOf('}', afterWord);
  return { kind: 'stmt', end: close >= 0 ? nextLineStart(src, close + 1) : src.length };
}

function classifyYamlLine(src: string, pos: number): LineClassification {
  if (pos >= src.length) return { kind: 'body' };
  const nl = newlineAt(src, pos);
  if (nl > 0) return { kind: 'trivia', end: pos + nl };
  if (src.startsWith('%%', pos)) return { kind: 'trivia', end: nextLineStart(src, pos) };
  if (foldPathEnd(src, pos) >= 0) return { kind: 'fold', end: nextLineStart(src, pos) };
  const wordEnd = scanWhile(src, pos, isWordChar);
  const word = src.slice(pos, wordEnd);
  if (word === 'accTitle' || word === 'accDescr') {
    return classifyAccessibility(src, pos, word, wordEnd);
  }
  return YAML_STATEMENT_WORDS.has(word) && hasKeywordOperand(src, wordEnd)
    ? { kind: 'stmt', end: nextLineStart(src, pos) }
    : { kind: 'body' };
}

interface YamlScanState {
  readonly removed: string[];
  readonly removeSpans: [number, number][];
  lastKeptEnd: number;
  keptIndent?: string;
  removedIndent?: string;
}

interface FoldLineSpan {
  readonly lineStart: number;
  readonly pos: number;
  readonly end: number;
  readonly hasDirective: boolean;
}

function handleFoldLine(
  src: string,
  path: string,
  { lineStart, pos, end, hasDirective }: FoldLineSpan,
  state: YamlScanState
): void {
  const sliceFrom = hasDirective ? pos : lineStart;
  const m = FOLD_LINE.exec(src.slice(sliceFrom, end));
  if (m && plain(m[2]!) === plain(path)) {
    state.removed.push(m[3]!);
    state.removeSpans.push([sliceFrom, hasDirective ? lineEnd(src, pos) : end]);
    if (!hasDirective) state.removedIndent ??= m[1]!;
    return;
  }
  if (!hasDirective) state.keptIndent = m ? m[1]! : src.slice(lineStart, pos);
  state.lastKeptEnd = end;
}

function scanYamlStatements(
  src: string,
  path: string,
  afterHeader: number,
  headerIndent: string,
  directiveEnd: ReadonlyMap<number, number>
): {
  readonly removed: string[];
  readonly removeSpans: [number, number][];
  readonly lastKeptEnd: number;
  readonly indent: string;
} {
  const state: YamlScanState = { removed: [], removeSpans: [], lastKeptEnd: afterHeader };
  let lineStart = afterHeader;
  while (lineStart < src.length) {
    const { pos, hasDirective } = skipLineDirectives(src, lineStart, directiveEnd);
    const step = classifyYamlLine(src, pos);
    if (step.kind === 'body') break;
    if (step.kind === 'stmt') {
      if (!hasDirective) state.keptIndent = src.slice(lineStart, pos);
      state.lastKeptEnd = step.end;
    } else if (step.kind === 'fold') {
      handleFoldLine(src, path, { lineStart, pos, end: step.end, hasDirective }, state);
    }
    lineStart = step.end;
  }
  return {
    removed: state.removed,
    removeSpans: state.removeSpans,
    lastKeptEnd: state.lastKeptEnd,
    indent: state.keptIndent ?? state.removedIndent ?? headerIndent,
  };
}

function stripSpans(
  src: string,
  spans: readonly [number, number][],
  lastKeptEnd: number
): { stripped: string; insertAt: number } {
  let stripped = '';
  let cursor = 0;
  let insertAt = lastKeptEnd;
  for (const [startSpan, endSpan] of spans) {
    stripped += src.slice(cursor, startSpan);
    if (endSpan <= lastKeptEnd) insertAt -= endSpan - startSpan;
    cursor = endSpan;
  }
  return { stripped: stripped + src.slice(cursor), insertAt };
}

function applyYamlToggle(
  src: string,
  path: string,
  folded: boolean,
  collapseDepth: boolean,
  pre: PreprocessResult,
  start: number
): string {
  const { afterHeader, headerIndent, directiveEnd } = yamlHeader(src, pre, start);
  const { removed, removeSpans, lastKeptEnd, indent } = scanYamlStatements(
    src,
    path,
    afterHeader,
    headerIndent,
    directiveEnd
  );
  const { stripped, insertAt } = stripSpans(src, removeSpans, lastKeptEnd);
  if (folded && removed.includes('collapsed') && !collapseDepth) return stripped;
  const eol = src.includes('\r\n') ? '\r\n' : '\n';
  const view = folded ? 'expanded' : 'collapsed';
  const prefix = insertAt > 0 && stripped[insertAt - 1] !== '\n' ? eol : '';
  const line = `${prefix}${indent}${path}@{ view: ${view} }${eol}`;
  return `${stripped.slice(0, insertAt)}${line}${stripped.slice(insertAt)}`;
}

/**
 * The text with the fold of `path` flipped, as the file's comment says. Every statement that
 * names the path, however it is spelled, is dropped first, so the text keeps one line per path.
 * In YAML diagrams, statements stand before the body (and before any `---` separator), keeping
 * the diagram's indentation (D833, D869).
 */
export function toggled(
  source: string,
  path: string,
  folded: boolean,
  collapseDepth: boolean,
  diagram?: 'json' | 'yaml'
): string {
  if (diagram !== 'json') {
    const pre = preprocess(source);
    const start = diagramStart(source, pre);
    if (diagram === 'yaml' || isYamlSource(source, pre, start)) {
      return applyYamlToggle(source, path, folded, collapseDepth, pre, start);
    }
  }
  const removed: string[] = [];
  const stripped = source.replace(STATEMENT, (text, named: string, view: string) => {
    if (plain(named) !== plain(path)) return text;
    removed.push(view);
    return '';
  });
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const add = (view: string): string =>
    `${stripped}${stripped === '' || stripped.endsWith('\n') ? '' : eol}${path}@{ view: ${view} }${eol}`;
  if (!folded) return add('collapsed');
  return removed.includes('collapsed') && !collapseDepth ? stripped : add('expanded');
}

/** Binds the toggle to every row and stub of the JSON/YAML diagram in `scope`. */
function bindFolds(scope: Scope, collapseDepth: boolean, mount: MountContext | undefined): void {
  if (mount === undefined) return;
  // What the clicks so far have made of the text and of each row, so that a click before the
  // drawing catches up sees the one before it; the draws run one after the other.
  let source = mount.source;
  let queue: Promise<unknown> = Promise.resolve();
  const now = new Map<string, boolean>();
  for (const el of ownIds(scope.svg)) {
    const t = target(el);
    if (t === undefined) continue;
    const style = (el as unknown as { style?: Record<string, string> }).style;
    if (style) {
      const before = style.cursor;
      style.cursor = 'pointer';
      scope.onTeardown(() => void (style.cursor = before ?? ''));
    }
    scope.listen(el, 'click', () => {
      const folded = now.get(t.path) ?? t.folded;
      now.set(t.path, !folded);
      source = toggled(source, t.path, folded, collapseDepth);
      const text = source;
      queue = queue.then(() => mount.rerender(text)).catch(() => undefined);
    });
  }
}

/** The toggle: on for a JSON or YAML diagram unless `interactions.foldToggle` is false (D833). */
export const folds: AnyFeature = defineFeature<{
  readonly on: boolean;
  /** Whether `json.collapseDepth` is set: unfolding then writes `view: expanded`. */
  readonly collapseDepth: boolean;
}>({
  start(ctx) {
    const config = ctx.config as {
      interactions?: { foldToggle?: unknown };
      json?: { collapseDepth?: unknown };
    };
    return {
      on:
        (ctx.diagram === 'json' || ctx.diagram === 'yaml') &&
        config.interactions?.foldToggle !== false,
      collapseDepth: typeof config.json?.collapseDepth === 'number',
    };
  },
  collect: () => undefined,
  plan: ({ on, collapseDepth }) => ({
    key: on ? `fold:${collapseDepth}` : 'fold:off',
    bind: (scope, mount) => {
      if (on) bindFolds(scope, collapseDepth, mount);
    },
  }),
});
