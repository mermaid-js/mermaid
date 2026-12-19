/**
 * Diagnostics (DESIGN §4.2, R-ERR-2, R-ERR-5).
 * Ranges are offsets into the original source.
 */
import type { Range } from './positions.ts';
import { lineEnd, newlineAt } from './scanner.ts';
import { isBlank, isSpace } from './word-space.ts';

export type Severity = 'error' | 'warning' | 'info';

/** A second location for a diagnostic, e.g. the opener of an unclosed construct. */
export interface RelatedInfo {
  message: string;
  range: Range;
}

export interface Diagnostic {
  severity: Severity;
  /** Stable machine code, e.g. `UNCLOSED_LABEL`. */
  code: string;
  /** Human message in Mermaid terms; never a token kind or grammar rule name (R-ERR-5). */
  message: string;
  range: Range;
  /** At most 5 human names of what would have been accepted here (from an `ExpectedTable`). */
  expected?: string[];
  related?: RelatedInfo[];
}

/** Optional parts of a diagnostic. */
export interface DiagnosticExtra {
  expected?: string[];
  related?: RelatedInfo[];
}

/** Collects the diagnostics of one parse. Create one per parse. */
export class Diagnostics {
  readonly list: Diagnostic[] = [];

  add(
    severity: Severity,
    code: string,
    message: string,
    range: Range,
    extra?: DiagnosticExtra
  ): Diagnostic {
    const d: Diagnostic = { severity, code, message, range, ...extra };
    this.list.push(d);
    return d;
  }

  error(code: string, message: string, range: Range, extra?: DiagnosticExtra): Diagnostic {
    return this.add('error', code, message, range, extra);
  }

  warning(code: string, message: string, range: Range, extra?: DiagnosticExtra): Diagnostic {
    return this.add('warning', code, message, range, extra);
  }

  /**
   * Error `Expected <names>, got <found>.` with `expected` set to `names`; with a `hint`, the
   * message ends `, got <found>; <hint>.`.
   */
  unexpected(
    code: string,
    range: Range,
    names: string[],
    found: string,
    extra?: DiagnosticExtra,
    hint?: string
  ): Diagnostic {
    const why = hint ? `; ${hint}` : '';
    return this.error(code, `Expected ${formatExpected(names)}, got ${found}${why}.`, range, {
      ...extra,
      expected: names,
    });
  }

  get hasErrors(): boolean {
    return this.list.some((d) => d.severity === 'error');
  }
}

/** `a`, `a or b`, `a, b or c`. */
export function formatExpected(names: readonly string[]): string {
  if (names.length < 2) return names[0] ?? 'something else';
  return `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`;
}

/** `a`, `a and b`, `a, b and c`. */
export function formatList(names: readonly string[]): string {
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The index of the last character before `before` that is not white space, or -1. */
function lastNonSpace(src: string, before: number): number {
  let i = before - 1;
  while (i >= 0 && isSpace(src.charCodeAt(i))) i--;
  return i;
}

/** The start of the line that holds `at`, when that line starts with `%%` after its blanks; else -1. */
function commentLineStart(src: string, at: number): number {
  let start = at;
  while (start > 0 && newlineAt(src, start - 1) === 0) start--;
  let p = start;
  while (isBlank(src.charCodeAt(p))) p++;
  return src.startsWith('%%', p) ? start : -1;
}

/**
 * Normalise a zero-width EOF range (`start === src.length && end === src.length`) so an
 * end-of-text diagnostic lands at the end of the last line containing non-whitespace content
 * (immediately before its line break) instead of phantom line `N + 1`, column `1` (D947).
 * Trailing `%%` comment and directive lines are not content: the range lands on the line before
 * them, where the diagram ends. A text of nothing but such lines keeps its last one.
 * Empty or whitespace-only inputs clamp to `{ start: 0, end: 0 }`. Inputs that end on their last
 * content line, with no line break after it, stay unchanged.
 */
export function clampEofRange(src: string, range: Range): Range {
  if (range.start !== src.length || range.end !== src.length) return range;
  let i = lastNonSpace(src, src.length);
  if (i < 0) return range.start === 0 ? range : { start: 0, end: 0 };
  for (let j = i; j >= 0; ) {
    const start = commentLineStart(src, j);
    if (start < 0) {
      i = j;
      break;
    }
    j = lastNonSpace(src, start);
  }
  const end = lineEnd(src, i + 1);
  return end === src.length ? range : { start: end, end };
}

function clampRelated(
  src: string,
  related: readonly RelatedInfo[] | undefined
): RelatedInfo[] | undefined {
  if (!related) return undefined;
  let next: RelatedInfo[] | undefined;
  for (let i = 0; i < related.length; i++) {
    const r = related[i]!;
    const clamped = clampEofRange(src, r.range);
    if (clamped !== r.range) {
      next ??= related.slice(0, i);
      next.push({ ...r, range: clamped });
    } else if (next) {
      next.push(r);
    }
  }
  return next;
}

/**
 * Clamp any zero-width EOF range on `d.range` and `d.related` against `src` (D947).
 * Returns `d` unchanged when no range needed clamping.
 */
export function clampDiagnosticEof(src: string, d: Diagnostic): Diagnostic {
  const range = clampEofRange(src, d.range);
  const related = clampRelated(src, d.related);
  if (range === d.range && related === undefined) return d;
  return related === undefined ? { ...d, range } : { ...d, range, related };
}
