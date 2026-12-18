// D597: this file stays whole as a port of the reference implementation; its `complexity` entries
// in eslint-suppressions.json are deliberate.
/**
 * Text helpers of the YAML reader (`yaml.ts`): pure functions over one line or one scalar's
 * text, with no reader state.
 */
import {
  ASCII_MAX,
  C1_LAST,
  CR,
  LF,
  NEL,
  REVERSED_BOM,
  SPACE,
  TAB,
} from '../parser-kit/char-codes.ts';
import { lineEnd } from '../parser-kit/scanner.ts';

const RE_KEY_START = /[ \t\n\r#:,[\]{}&*!|>'"%@`]/;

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

// Splits `key: rest` at the start of a line. Returns the raw key and the offset where the value starts.
export function splitKey(line: string): { key: string; length: number } | null {
  const first = line[0];
  let end: number;
  let colon: number;
  if (first === '"' || first === "'") {
    end = quotedEnd(line, 0, line.length);
    if (end < 0) return null;
    colon = end;
    while (isSpaceOrBreak(line[colon])) colon++;
    if (line[colon] !== ':') return null;
  } else {
    if (first === undefined) return null;
    // `-`, `?` and `:` start a plain key when a non-blank follows (js-yaml readPlainScalar).
    const indicator = first === '-' || first === '?' || first === ':';
    if (!indicator && RE_KEY_START.test(first)) return null;
    if (
      indicator &&
      (line.length < 2 || isSpaceOrBreak(line[1]) || line[1] === ':' || line[1] === '#')
    ) {
      return null;
    }
    // js-yaml: the key ends at a `:` followed by a blank or the line end; `a:b` and `a#b`
    // are part of it, and `#` starts a comment only after a blank.
    colon = 1;
    while (colon < line.length) {
      const c = line[colon];
      if (c === ':' && (colon + 1 >= line.length || isSpaceOrBreak(line[colon + 1]))) break;
      if (c === '#' && isSpaceOrBreak(line[colon - 1])) return null;
      colon++;
    }
    if (line[colon] !== ':') return null;
    end = colon;
    while (isSpaceOrBreak(line[end - 1])) end--;
  }
  let length = colon + 1;
  if (length < line.length && !isSpaceOrBreak(line[length])) return null;
  while (isSpaceOrBreak(line[length])) length++;
  return { key: line.slice(0, end), length };
}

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
  L: ' ',
  P: ' ',
};

// Folds the line breaks of a scalar: blanks around a break go, one break becomes a space, and
// each further break stays. The lines are trimmed by hand, because a pattern for blanks before
// a line break rescans a long run of blanks from every one of them.
export function fold(raw: string): string {
  const text = lf(raw);
  if (!text.includes('\n')) return text;
  const lines = text.split('\n');
  const last = lines.length - 1;
  for (let i = 0; i <= last; i++) {
    const line = lines[i] ?? '';
    const from = i > 0 ? leading(line) : 0;
    const to = i < last ? trimBack(line, line.length, from) : line.length;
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
    } else if (c === '#' && (i === 0 || isSpaceOrBreak(s[i - 1]))) {
      return s.slice(0, i);
    }
  }
  return s;
}

/**
 * Offset of a `:` that is followed by a blank or ends `s` (js-yaml reads a mapping entry
 * there), or -1. With `value`, `s` starts a value, and a quoted or flow start is not plain.
 */
export function mappingIndicator(s: string, value: boolean): number {
  const first = s[0];
  if (value && (first === '"' || first === "'" || first === '{' || first === '[')) return -1;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === ':' && (i + 1 === s.length || isSpaceOrBreak(s[i + 1]))) return i;
  }
  return -1;
}

/**
 * The first character in `[start, end)` that js-yaml's PATTERN_NON_PRINTABLE refuses (C0/C1
 * controls but tab, LF, CR and NEL; U+FFFE/U+FFFF; unpaired surrogates), or -1. A loop over
 * the range only: a regex would scan on to the end of the whole source on every call.
 */
export function nonPrintable(src: string, start: number, end: number): number {
  for (let i = start; i < end; i++) {
    const c = src.charCodeAt(i);
    if (
      (c < SPACE && c !== TAB && c !== LF && c !== CR) ||
      (c >= ASCII_MAX && c <= C1_LAST && c !== NEL) ||
      c >= REVERSED_BOM ||
      c >> 10 === 0x37
    )
      return i;
    if (c >> 10 === 0x36) {
      if (i + 1 >= end || src.charCodeAt(i + 1) >> 10 !== 0x37) return i;
      i++;
    }
  }
  return -1;
}

export function leading(s: string): number {
  let k = 0;
  while (isSpaceOrBreak(s[k])) k++;
  return k;
}

/**
 * `s` without the YAML blanks around it. `String#trim` would also drop U+00A0, U+3000 and other
 * Unicode spaces, which js-yaml reads as text.
 */
export function trimBlanks(s: string): string {
  const from = leading(s);
  return s.slice(from, trimBack(s, s.length, from));
}

/**
 * The offset after the quoted value opening at `at` in `s` (`"…"` with `\\` escapes, `'…'`
 * with `''` for a quote), or -1 when it is not closed before `limit`.
 */
export function quotedEnd(s: string, at: number, limit: number): number {
  const q = s[at];
  for (let i = at + 1; i < limit; i++) {
    if (q === '"' && s[i] === '\\') i++;
    else if (s[i] === q && q === "'" && s[i + 1] === q) i++;
    else if (s[i] === q) return i + 1;
  }
  return -1;
}

/**
 * Tree mode, inside a flow collection of `s`: from `pos`, the offset of the next `,` or closing
 * bracket outside nested collections, quoted values and comments (or `limit`). A quote that is
 * never closed is read as a plain character. `start` is where the YAML text starts.
 */
export function flowResync(s: string, pos: number, limit: number, start: number): number {
  let depth = 0;
  for (; pos < limit; pos++) {
    const c = s[pos];
    if (c === '"' || c === "'") {
      const end = quotedEnd(s, pos, limit);
      if (end !== -1) pos = end - 1;
    } else if (c === '#' && (pos === start || isSpaceOrBreak(s[pos - 1]))) {
      pos = Math.min(lineEnd(s, pos), limit) - 1;
    } else if (c === '{' || c === '[') {
      depth++;
    } else if (c === '}' || c === ']') {
      if (depth === 0) return pos;
      depth--;
    } else if (c === ',' && depth === 0) {
      return pos;
    }
  }
  return limit;
}

/** `end` moved back over the blanks before it in `s`, not before `floor`. */
export function trimBack(s: string, end = s.length, floor = 0): number {
  while (end > floor && isSpaceOrBreak(s[end - 1])) end--;
  return end;
}

const RE_FLOW_KEY_END = /[ \t\n\r,[\]{}]/;
const RE_FLOW_INDICATOR = /[,[\]{}]/;
const RE_LEADING_BLANK = /^[ \t]/;

/** Binary search: the last of the line starts `raw[lo…]` at or before `offset`. */
export function lineIndex(raw: readonly number[], offset: number, lo: number): number {
  let hi = raw.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((raw[mid] ?? 0) <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Error message if `s[pos]` cannot start a plain scalar inside a flow collection, else undefined. */
export function flowPlainStartError(s: string, pos: number, limit: number): string | undefined {
  const ch = s[pos];
  if (ch === '>' || ch === '|' || ch === '%')
    return `\`${ch}\` cannot start a plain value inside \`{…}\` or \`[…]\``;
  if (ch !== '-' && ch !== '?') return undefined;
  const next = s[pos + 1];
  if (
    pos + 1 >= limit ||
    RE_FLOW_INDICATOR.test(next ?? '') ||
    (ch === '-' && isSpaceOrBreak(next))
  ) {
    return 'missed comma between flow collection entries';
  }
  return undefined;
}

/** Scans a plain flow scalar in `s[pos..limit)`, returning `[textEnd, nextEnd]` (`nextEnd < 0` when no comment). */
export function flowPlainEnd(
  s: string,
  pos: number,
  limit: number,
  stops: string
): [number, number] {
  const inFlow = stops !== '';
  const checkColon = inFlow && stops.includes('}');
  let end = pos;
  let nextEnd = -1;
  while (end < limit) {
    const c = s[end] ?? '';
    const isStop =
      stops.includes(c) || (inFlow && ((c === ':' && checkColon) || RE_FLOW_INDICATOR.test(c)));
    if (isStop && (c !== ':' || end + 1 >= limit || RE_FLOW_KEY_END.test(s[end + 1] ?? ''))) break;
    if (c === '#' && end > pos && isSpaceOrBreak(s[end - 1])) {
      nextEnd = Math.min(lineEnd(s, end), limit);
      break;
    }
    end++;
  }
  return [end, nextEnd];
}

/** Joins collected block-scalar lines with literal (`|`) or folded (`>`) and chomping (`-`/`+`) rules. */
export function foldBlockLines(
  out: string[],
  folded: boolean,
  strip: boolean,
  keep: boolean
): string {
  let trailing = 0;
  while (out.at(-1) === '') {
    out.pop();
    trailing++;
  }
  if (!out.length) return keep ? '\n'.repeat(trailing) : '';
  let text = folded ? '' : out.join('\n');
  if (folded) {
    for (let i = 0; i < out.length; i++) {
      const cur = out[i] ?? '';
      if (i > 0) {
        const prev = out[i - 1] ?? '';
        if (cur === '') text += '\n';
        else if (prev !== '')
          text += RE_LEADING_BLANK.test(prev) || RE_LEADING_BLANK.test(cur) ? '\n' : ' ';
      }
      text += cur;
    }
  }
  return strip ? text : text + '\n'.repeat(keep ? trailing + 1 : 1);
}

/** Error message if `text` cannot start a plain block scalar, else undefined. */
export function plainStartError(
  text: string,
  afterKey: boolean,
  badIndent: string
): string | undefined {
  const c = text[0];
  if (c === '|' || c === '>') return 'a line break is expected';
  if (c && ']{},%'.includes(c)) return badIndent;
  if (
    (c === '-' || c === '?') &&
    (isSpaceOrBreak(text[1]) || ((c === '-' || afterKey) && text.length === 1))
  ) {
    return badIndent;
  }
  return undefined;
}

/** First C0 control other than tab/CR/LF in `s[start..end)`, or -1. */
export function nonPrintableQuoted(s: string, start: number, end: number): number {
  for (let i = start; i < end; i++) {
    const c = s.charCodeAt(i);
    if (c < SPACE && c !== TAB && c !== LF && c !== CR) return i;
  }
  return -1;
}

/** Advances `pos` past YAML spaces, line breaks, and `#` comments up to `limit`. */
export function skipFlowSpace(s: string, pos: number, limit: number, start: number): number {
  while (pos < limit) {
    const c = s[pos];
    if (isSpaceOrBreak(c)) pos++;
    else if (c === '#' && (pos === start || isSpaceOrBreak(s[pos - 1])))
      pos = Math.min(lineEnd(s, pos), limit);
    else break;
  }
  return pos;
}
