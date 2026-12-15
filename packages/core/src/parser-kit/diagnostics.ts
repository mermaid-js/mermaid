/**
 * Diagnostics (DESIGN §4.2, R-ERR-2, R-ERR-5).
 * Ranges are offsets into the original source.
 */
import type { Range } from './positions.ts';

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
