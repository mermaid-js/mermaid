/**
 * Typed errors of the render pipeline (DESIGN §11, R-ERR-1, R-COMPAT-7, R-API-2).
 */
import { isLimitCode, LIMIT_CODES, LimitError, type LimitName } from '../limits/index.ts';
import { clampDiagnosticEof, clampEofRange } from '../parser-kit/diagnostics.ts';
import type { Diagnostic } from '../parser-kit/diagnostics.ts';
import { formatDiagnostic } from '../parser-kit/format.ts';
import { LineIndex } from '../parser-kit/positions.ts';

export type MermaidErrorCode =
  | 'SYNTAX'
  | 'SEMANTIC'
  | 'UNSUPPORTED_DIAGRAM'
  | 'UNSUPPORTED_FORMAT'
  | 'NOT_LOADED'
  | 'LIMIT'
  | 'INTERNAL';

/** Something `prepare` loads and `renderSync` needs (R-API-2). */
export type Resource =
  | { readonly kind: 'diagram'; readonly name: string }
  | { readonly kind: 'layout'; readonly name: string }
  | { readonly kind: 'theme'; readonly name: string }
  | { readonly kind: 'iconPack'; readonly name: string }
  | { readonly kind: 'math'; readonly name: string }
  /** An extension plugin registered lazily whose body has not loaded yet (D911). */
  | { readonly kind: 'extension'; readonly name: string }
  /** The integrator's `fontTables` (D645), named by their families. */
  | { readonly kind: 'fontTables'; readonly name: string }
  /** An image URL an extension needs loaded before a synchronous draw can measure it (D858). */
  | { readonly kind: 'image'; readonly name: string };

export interface MermaidErrorInit {
  /** Offset and length in the original source; 0 when the error has no position. */
  readonly offset?: number;
  readonly length?: number;
  /** The source the offset points into, to derive 1-based line and column. */
  readonly source?: string;
  readonly expected?: readonly string[];
  readonly diagnostics?: readonly Diagnostic[];
  readonly cause?: unknown;
  /** The breached limit of a `LIMIT` error; derived from `cause` or the diagnostics if unset. */
  readonly limit?: LimitName;
}

const LIMIT_BY_CODE = new Map(
  (Object.entries(LIMIT_CODES) as [LimitName, string][]).map(([name, code]) => [code, name])
);

/** `text` up to its first line break; U+2028 and U+2029 count as line breaks, as in `oneLine`. */
function firstLine(text: string): string {
  const end = text.search(/[\r\n\u2028\u2029]/);
  return end === -1 ? text : text.slice(0, end);
}

/**
 * `text` on one line: each line break (U+2028 and U+2029 too), with the white space after it,
 * becomes one space. The rest of the text is kept as written.
 */
function oneLine(text: string): string {
  return text.replace(/[\r\n\u2028\u2029]\s*/g, ' ');
}

function resolvePosition(
  source: string | undefined,
  rawOffset: number,
  length: number
): { offset: number; line: number; column: number } {
  if (source === undefined) return { offset: rawOffset, line: 1, column: 1 };
  const offset =
    length === 0 && rawOffset === source.length
      ? clampEofRange(source, { start: rawOffset, end: rawOffset }).start
      : rawOffset;
  const at = new LineIndex(source).position(offset);
  return { offset, line: at.line + 1, column: at.column + 1 };
}

function resolveDiagnostics(
  source: string | undefined,
  diagnostics: readonly Diagnostic[] | undefined
): readonly Diagnostic[] {
  if (!diagnostics) return [];
  if (source === undefined) return diagnostics;
  return diagnostics.map((d) => clampDiagnosticEof(source, d));
}

function resolveLimit(
  init: MermaidErrorInit,
  diagnostics: readonly Diagnostic[]
): LimitName | undefined {
  if (init.limit !== undefined) return init.limit;
  if (init.cause instanceof LimitError) return init.cause.limit;
  return diagnostics.map((d) => LIMIT_BY_CODE.get(d.code)).find((n) => n !== undefined);
}

/**
 * The one error type `render`, `renderSync`, `prepare` and `parse` reject or throw with.
 *
 * - `message` is the full formatted error text: a multi-line code frame with source snippet and
 *   caret for diagnostic errors (matching v12 and `renderErrorSvg`; `DESIGN §11`, `R-ERR-2`,
 *   `D85`, `D947`), or the full error message (which may include a hint line) otherwise.
 * - `shortMessage` is always a single-line summary (`D947`): `diagnostics[0].message` when
 *   `diagnostics` is non-empty, with any line break it holds (one quoted from the source, for
 *   example) as a space, otherwise the first line of `message`. `\r`, `\n`, U+2028 and U+2029 all count as line
 *   breaks.
 * - `diagnostics[0].message` holds the primary diagnostic's message when `diagnostics` is
 *   non-empty (syntax, semantic, and parser-limit errors); `diagnostics` is empty for errors
 *   without parse diagnostics.
 */
export class MermaidError extends Error {
  readonly code: MermaidErrorCode;
  /**
   * Single-line summary of the error (`D947`): `diagnostics[0].message` when `diagnostics` is
   * non-empty, with any line break it holds as a space, otherwise the first line of `message`.
   * `\r`, `\n`, U+2028 and U+2029 all count as line breaks.
   */
  readonly shortMessage: string;
  /** 1-based, in the original source (front matter included). */
  readonly line: number;
  /** 1-based. */
  readonly column: number;
  readonly offset: number;
  readonly length: number;
  readonly expected?: readonly string[];
  /** Every diagnostic; the first is the primary one (`diagnostics[0].message`). */
  readonly diagnostics: readonly Diagnostic[];
  /** For `code: 'LIMIT'`: which limit was breached (`maxEdges`, `maxSourceLength`, …). */
  readonly limit?: LimitName;

  constructor(code: MermaidErrorCode, message: string, init: MermaidErrorInit = {}) {
    super(message, init.cause === undefined ? undefined : { cause: init.cause });
    this.name = 'MermaidError';
    this.code = code;
    this.length = init.length ?? 0;
    const pos = resolvePosition(init.source, init.offset ?? 0, this.length);
    this.offset = pos.offset;
    this.line = pos.line;
    this.column = pos.column;
    if (init.expected) this.expected = init.expected;
    this.diagnostics = resolveDiagnostics(init.source, init.diagnostics);
    const primary = this.diagnostics[0]?.message;
    this.shortMessage = primary === undefined ? firstLine(message) : oneLine(primary);
    if (code === 'LIMIT') {
      const limit = resolveLimit(init, this.diagnostics);
      if (limit !== undefined) this.limit = limit;
    }
  }
}

/** `renderSync` was asked to draw with something `prepare`/`preload` has not loaded. */
export class NotLoadedError extends MermaidError {
  readonly missing: readonly Resource[];

  constructor(missing: readonly Resource[]) {
    super(
      'NOT_LOADED',
      `Not loaded: ${missing.map((r) => `${r.kind} "${r.name}"`).join(', ')}. Call prepare() or preload() first, or use render().`
    );
    this.name = 'NotLoadedError';
    this.missing = missing;
  }
}

/** A diagram type does not support the requested output format (R-ASCII-5, D58). */
export class UnsupportedFormatError extends MermaidError {
  readonly diagramType: string;
  readonly format: string;

  constructor(diagramType: string, format: string) {
    super('UNSUPPORTED_FORMAT', `Diagram type "${diagramType}" cannot be rendered as ${format}.`);
    this.name = 'UnsupportedFormatError';
    this.diagramType = diagramType;
    this.format = format;
  }
}

function errorClass(code: string): 'LIMIT' | 'SEMANTIC' | 'SYNTAX' {
  if (isLimitCode(code)) return 'LIMIT';
  return SEMANTIC.has(code) ? 'SEMANTIC' : 'SYNTAX';
}

// Parser codes that are about meaning rather than syntax, and the limit codes.
const SEMANTIC: ReadonlySet<string> = new Set([
  'UNKNOWN_SHAPE',
  'SHAPE_DATA',
  'LINK_STYLE_INDEX',
  'UNKNOWN_DIRECTION',
  'EMBED_DUPLICATE_ID',
]);

/**
 * The error for a parse whose diagnostics include errors, or undefined when there are none.
 * The message is the primary diagnostic with its snippet and caret (R-ERR-2).
 */
export function errorFromDiagnostics(
  source: string,
  diagnostics: readonly Diagnostic[]
): MermaidError | undefined {
  const all = diagnostics.filter((d) => d.severity === 'error');
  // A breached limit is the primary error even when other errors come first (R-SEC-5).
  const limit = all.find((d) => isLimitCode(d.code));
  const errors = (limit ? [limit, ...all.filter((d) => d !== limit)] : all).map((d) =>
    clampDiagnosticEof(source, d)
  );
  const first = errors[0];
  if (!first) return undefined;
  const lines = new LineIndex(source);
  let message = formatDiagnostic(source, first, lines);
  if (errors.length > 1) {
    message += `\n(${errors.length - 1} more error${errors.length > 2 ? 's' : ''})`;
  }
  const code = errorClass(first.code);
  return new MermaidError(code, message, {
    source,
    offset: first.range.start,
    length: first.range.end - first.range.start,
    expected: first.expected,
    diagnostics: errors,
  });
}
