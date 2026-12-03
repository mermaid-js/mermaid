/**
 * Pure text and line helpers for the YAML diagram reader. Imports only `@mermaid-js/core/parser-kit`.
 */
import {
  ASCII_MAX,
  BMP_LAST,
  C1_LAST,
  CR,
  HIGH_SURROGATE_FIRST,
  HIGH_SURROGATE_LAST,
  LF,
  LOW_SURROGATE_FIRST,
  LOW_SURROGATE_LAST,
  NEL,
  REVERSED_BOM,
  SPACE,
  TAB,
  lineEnd,
  newlineAt,
} from '@mermaid-js/core/parser-kit';

const RE_KEY_START = /[\s#:,[\]{}&*!|>'"%@`]/;
const RE_FLOW_IND = /[,[\]{}]/;
const RE_FLOW_KEY_END = /[\s,[\]{}]/;

export function isSpaceOrBreak(ch: string | undefined): boolean {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r';
}

export function isSeqItem(line: string): boolean {
  return line === '-' || line.startsWith('- ');
}

/** `\r\n` and `\r` read as `\n` inside scalar text (offsets are not taken from it). */
export function lf(text: string): string {
  return text.includes('\r') ? text.replace(/\r\n?/g, '\n') : text;
}

function splitQuotedKey(line: string, first: string): { key: string; length: number } | null {
  let i = 1;
  while (i < line.length) {
    const c = line[i];
    if (first === '"' && c === '\\') {
      i += 2;
    } else if (c === first) {
      if (first === '"' || line[i + 1] !== "'") break;
      i += 2;
    } else {
      i++;
    }
  }
  if (i >= line.length) return null;
  const end = i + 1;
  let colon = end;
  while (isSpaceOrBreak(line[colon])) colon++;
  if (line[colon] !== ':') return null;
  let length = colon + 1;
  if (length < line.length && !isSpaceOrBreak(line[length])) return null;
  while (isSpaceOrBreak(line[length])) length++;
  return { key: line.slice(0, end), length };
}

function splitPlainKey(line: string, first: string): { key: string; length: number } | null {
  // `-`, `?` and `:` start a plain key when a non-blank follows (js-yaml readPlainScalar).
  const indicator = first === '-' || first === '?' || first === ':';
  if (!indicator && RE_KEY_START.test(first)) return null;
  if (
    indicator &&
    (line.length < 2 || isSpaceOrBreak(line[1]) || line[1] === ':' || line[1] === '#')
  ) {
    return null;
  }
  let colon = 1;
  while (colon < line.length) {
    const c = line[colon];
    if (c === ':' && (colon + 1 >= line.length || isSpaceOrBreak(line[colon + 1]))) break;
    if (c === '#' && isSpaceOrBreak(line[colon - 1])) return null;
    colon++;
  }
  if (line[colon] !== ':') return null;
  let end = colon;
  while (isSpaceOrBreak(line[end - 1])) end--;
  let length = colon + 1;
  if (length < line.length && !isSpaceOrBreak(line[length])) return null;
  while (isSpaceOrBreak(line[length])) length++;
  return { key: line.slice(0, end), length };
}

/** Splits `key: rest` at the start of a line; returns raw key text and value start offset. */
export function splitKey(line: string): { key: string; length: number } | null {
  const first = line[0];
  if (first === undefined) return null;
  if (first === '"' || first === "'") return splitQuotedKey(line, first);
  return splitPlainKey(line, first);
}

export const HEX_ESCAPE_LENGTH: Readonly<Record<'x' | 'u' | 'U', number>> = { x: 2, u: 4, U: 8 };

export const ESCAPES: Record<string, string> = {
  '0': '\0',
  a: '\x07',
  b: '\b',
  t: '\t',
  n: '\n',
  v: '\v',
  f: '\f',
  r: '\r',
  e: '\x1b',
  ' ': ' ',
  '"': '"',
  '/': '/',
  '\\': '\\',
  N: '\x85',
  _: '\xa0',
  L: '\u2028',
  P: '\u2029',
};

/** Fold line breaks of a scalar per YAML 1.2 (trimmed manually to stay linear). */
export function fold(raw: string): string {
  const text = lf(raw);
  if (!text.includes('\n')) return text;
  const lines = text.split('\n');
  const last = lines.length - 1;
  for (let i = 0; i <= last; i++) {
    const line = lines[i] ?? '';
    let from = 0;
    let to = line.length;
    if (i > 0) {
      while (from < to && (line.charCodeAt(from) === SPACE || line.charCodeAt(from) === TAB))
        from++;
    }
    if (i < last) {
      while (to > from && (line.charCodeAt(to - 1) === SPACE || line.charCodeAt(to - 1) === TAB))
        to--;
    }
    lines[i] = line.slice(from, to);
  }
  return lines
    .join('\n')
    .replace(/\n+/g, (m) => (m.length === 1 ? ' ' : '\n'.repeat(m.length - 1)));
}

export function stripComment(s: string): string {
  let quote = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === '\\' && quote === '"') i++;
      else if (c === quote) quote = '';
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === '#' && (i === 0 || s[i - 1] === ' ' || s[i - 1] === '\t')) {
      return s.slice(0, i);
    }
  }
  return s;
}

/**
 * Offset of a `:` that is followed by a blank or ends `s`, or -1.
 * With `value`, `s` starts a value, and a quoted or flow start is not plain.
 */
export function mappingIndicator(s: string, value: boolean): number {
  const first = s[0];
  if (value && (first === '"' || first === "'" || first === '{' || first === '[')) return -1;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === ':' && (i + 1 === s.length || isSpaceOrBreak(s[i + 1]))) return i;
  }
  return -1;
}

/** First non-printable character in `[start, end)` per js-yaml, or -1. */
export function nonPrintable(src: string, start: number, end: number): number {
  for (let i = start; i < end; i++) {
    const c = src.charCodeAt(i);
    if (c < SPACE) {
      if (c !== TAB && c !== LF && c !== CR) return i;
    } else if (c >= ASCII_MAX && c <= C1_LAST) {
      if (c !== NEL) return i;
    } else if (c === REVERSED_BOM || c === BMP_LAST) {
      return i;
    } else if (c >= HIGH_SURROGATE_FIRST && c <= HIGH_SURROGATE_LAST) {
      const next = i + 1 < end ? src.charCodeAt(i + 1) : 0;
      if (next < LOW_SURROGATE_FIRST || next > LOW_SURROGATE_LAST) return i;
      i++;
    } else if (c >= LOW_SURROGATE_FIRST && c <= LOW_SURROGATE_LAST) {
      return i;
    }
  }
  return -1;
}

export function leading(s: string): number {
  return s.length - s.trimStart().length;
}

/** Offset after a quoted value opening at `at` in `s`, or -1 if unclosed before `limit`. */
export function quotedEnd(s: string, at: number, limit: number): number {
  const q = s[at];
  for (let i = at + 1; i < limit; i++) {
    if (q === '"' && s[i] === '\\') i++;
    else if (s[i] === q && q === "'" && s[i + 1] === q) i++;
    else if (s[i] === q) return i + 1;
  }
  return -1;
}

/** Tree mode: offset of next `,` or closing bracket in flow resync (or `limit`). */
export function flowResync(s: string, pos: number, limit: number, start: number): number {
  let depth = 0;
  for (let p = pos; p < limit; p++) {
    const c = s[p];
    if (c === '"' || c === "'") {
      const end = quotedEnd(s, p, limit);
      if (end !== -1) p = end - 1;
    } else if (c === '#' && (p === start || /\s/.test(s[p - 1] ?? ''))) {
      p = Math.min(lineEnd(s, p), limit) - 1;
    } else if (c === '{' || c === '[') {
      depth++;
    } else if (c === '}' || c === ']') {
      if (depth === 0) return p;
      depth--;
    } else if (c === ',' && depth === 0) {
      return p;
    }
  }
  return limit;
}

/** `end` moved back over the blanks before it in `s`, not before `floor`. */
export function trimBack(s: string, end: number, floor: number): number {
  let cur = end;
  while (cur > floor && isSpaceOrBreak(s[cur - 1])) cur--;
  return cur;
}

/** Offset after `&name` or `*name` starting at `pos` (up to `limit`). */
export function refNameEnd(s: string, pos: number, limit: number): number {
  let end = pos + 1;
  while (end < limit && !isSpaceOrBreak(s[end]) && !RE_FLOW_IND.test(s[end] ?? '')) end++;
  return end;
}

/** Split `[start, end)` of `src` into lines, stripping `indent` and keeping source offsets. */
export function splitLines(
  src: string,
  start: number,
  end: number,
  indent: string
): { lines: string[]; at: number[]; raw: number[] } {
  const lines: string[] = [];
  const at: number[] = [];
  const raw: number[] = [];
  let pos = start;
  for (;;) {
    let e = lineEnd(src, pos);
    if (e > end) e = end;
    let text = src.slice(pos, e);
    let off = pos;
    if (indent && text.startsWith(indent)) {
      text = text.slice(indent.length);
      off += indent.length;
    }
    lines.push(text);
    at.push(off);
    raw.push(pos);
    if (e >= end) break;
    pos = e + (newlineAt(src, e) || 1);
  }
  return { lines, at, raw };
}

/** Error message if `text` cannot start a plain value in a block, else undefined. */
export function plainStartReason(text: string, afterKey: boolean): string | undefined {
  const c = text[0];
  if ((c === '-' || (c === '?' && afterKey)) && text.length === 1) {
    return 'bad indentation of a mapping entry';
  }
  if (c === ']' || c === '}' || c === ',' || c === '%') {
    return 'bad indentation of a mapping entry';
  }
  if ((c === '?' || c === '-') && isSpaceOrBreak(text[1])) {
    return 'bad indentation of a mapping entry';
  }
  if (c === '|' || c === '>') return 'a line break is expected';
  return undefined;
}

/** Error message if a flow plain value cannot start at `pos`, else undefined. */
export function flowPlainStartError(
  s: string,
  pos: number,
  limit: number,
  stops: string
): string | undefined {
  if (stops === '') return undefined;
  const ch = s[pos];
  if (ch === '>' || ch === '|' || ch === '%') {
    return `\`${ch}\` cannot start a plain value inside \`{…}\` or \`[…]\``;
  }
  if (ch === '-' || ch === '?') {
    const next = s[pos + 1];
    if (pos + 1 >= limit || RE_FLOW_IND.test(next ?? '') || (ch === '-' && isSpaceOrBreak(next))) {
      return 'missed comma between flow collection entries';
    }
  }
  return undefined;
}

/** Whether `s[end]` is a flow stop character ending a plain flow scalar. */
export function isFlowPlainStop(s: string, end: number, limit: number, stops: string): boolean {
  const c = s[end] ?? '';
  const inFlow = stops !== '';
  const hit =
    stops.includes(c) || (inFlow && ((c === ':' && stops.includes('}')) || RE_FLOW_IND.test(c)));
  return hit && (c !== ':' || end + 1 >= limit || RE_FLOW_KEY_END.test(s[end + 1] ?? ''));
}

/** Binary-search the 0-based line index whose raw offset covers `offset`. */
export function findRawLine(raw: readonly number[], offset: number): number {
  let lo = 0;
  let hi = raw.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((raw[mid] ?? 0) <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Next non-comment, non-closing line at or below `indent`, starting from `from`. */
export function resyncLine(lines: readonly string[], from: number, indent: number): number {
  let i = from;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    const c = line.trim()[0];
    if (c && c !== '#' && c !== '}' && c !== ']' && leading(line) <= indent) break;
    i++;
  }
  return i;
}

/** Whether `text` is an anchor-only line followed by an indented mapping entry. */
export function isMappingAnchor(
  text: string,
  lines: readonly string[],
  from: number,
  indent: number
): boolean {
  if (!/^&\S+$/.test(text)) return false;
  let j = from;
  while (lines[j]?.trim() === '') j++;
  const line = lines[j] ?? '';
  return leading(line) > indent && splitKey(line.trim()) !== null;
}
