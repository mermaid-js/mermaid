/**
 * Diagnostics (DESIGN §4.2, R-ERR-2, R-ERR-5).
 * Ranges are offsets into the original source.
 */
import type { Range } from './positions.ts';
import { lineEnd } from './scanner.ts';
import { isSpace } from './word-space.ts';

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

/**
 * Normalise a zero-width EOF range (`start === src.length && end === src.length`) so an
 * end-of-text diagnostic lands at the end of the last line containing non-whitespace content
 * (immediately before its line break) instead of phantom line `N + 1`, column `1` (D947).
 * Empty or whitespace-only inputs clamp to `{ start: 0, end: 0 }`. Inputs without a trailing
 * line break are already on the last content line and stay unchanged.
 */
export function clampEofRange(src: string, range: Range): Range {
  if (range.start !== src.length || range.end !== src.length) return range;
  let i = src.length - 1;
  while (i >= 0 && isSpace(src.charCodeAt(i))) i--;
  if (i < 0) return range.start === 0 ? range : { start: 0, end: 0 };
  const end = lineEnd(src, i + 1);
  return end === src.length ? range : { start: end, end };
}

/**
 * Characters that draw nothing and never shape the text beside them: soft hyphen, zero-width
 * space, word joiner, byte order mark.
 */
const BLANK = /[\u00ad\u200b\u2060\ufeff]/g;

/**
 * The other characters that draw nothing (`DI`: Default_Ignorable_Code_Point). One next to a
 * non-ASCII character is left out: it may shape the text there, as a joiner does in an emoji or a
 * Persian word.
 */
const INVISIBLE = /(?<!\P{ASCII})\p{DI}+(?!\P{ASCII})/gu;

const codePoint = (c: string): string =>
  `<U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}>`;

/**
 * `text` for a message, with each {@link BLANK} or {@link INVISIBLE} character as its code point:
 * `<U+200B>`. Blanks go first, so that a joiner beside one is named in the same call. If `text` was
 * cut, `rest` is what follows it. A character at the cut that may shape `rest` is left out.
 */
export function nameInvisible(text: string, rest = ''): string {
  const shapesRest = /^\P{ASCII}/u.test(rest);
  return text
    .replace(BLANK, codePoint)
    .replace(INVISIBLE, (run: string, at: number, whole: string) =>
      shapesRest && at + run.length === whole.length ? '' : run.replace(/./gu, codePoint)
    );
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
    const message = nameInvisible(r.message);
    if (clamped !== r.range || message !== r.message) {
      next ??= related.slice(0, i);
      next.push({ ...r, message, range: clamped });
    } else if (next) {
      next.push(r);
    }
  }
  return next;
}

/**
 * Make `d` ready to be read, at a diagnostic boundary (D947): clamp any zero-width EOF range on
 * `d.range` and `d.related` against `src`, and name the invisible characters in their messages
 * ({@link nameInvisible}). Returns `d` unchanged when there is nothing to do.
 */
export function clampDiagnosticEof(src: string, d: Diagnostic): Diagnostic {
  const range = clampEofRange(src, d.range);
  const related = clampRelated(src, d.related);
  const message = nameInvisible(d.message);
  if (range === d.range && related === undefined && message === d.message) return d;
  return related === undefined ? { ...d, message, range } : { ...d, message, range, related };
}
