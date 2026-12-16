/**
 * The token view of the parsers that read one statement per line (treeView, treemap): the
 * significant tokens without the line breaks, where each is in the stream and which start a
 * line; and how their error messages quote a token's text.
 */
import { formatExpected, Kind, TRIVIA } from '@mermaid-js/core/parser-kit';
import type {
  Diagnostic,
  DiagnosticExtra,
  Diagnostics,
  KindSet,
  Range,
  TokenStream,
  TokenView,
} from '@mermaid-js/core/parser-kit';
import { STOP } from './support.ts';

/**
 * A {@link TokenView} of a stream without its line breaks, which says where each token is in
 * the stream and whether a line starts with it.
 */
export interface LineTokenView extends TokenView {
  /** The token's index in the stream (for its text). */
  readonly index: Uint32Array;
  /** 1 when a line break comes between the token and the significant one before it. */
  readonly lineStart: Uint8Array;
}

/**
 * The tokens of `stream` that are neither in `trivia` nor line breaks, in order, each with its
 * stream index and whether a line break comes before it. The first token starts a line.
 */
export function lineTokens(stream: TokenStream, trivia: KindSet = TRIVIA): LineTokenView {
  const skip = (k: number) => k === Kind.Newline || trivia[k] === 1;
  let n = 0;
  for (let j = 0; j < stream.length; j++) if (!skip(stream.kind[j] ?? Kind.EOF)) n++;
  const kind = new Uint16Array(n);
  const start = new Uint32Array(n);
  const end = new Uint32Array(n);
  const index = new Uint32Array(n);
  const lineStart = new Uint8Array(n);
  let o = 0;
  let line = 1;
  for (let j = 0; j < stream.length; j++) {
    const k = stream.kind[j] ?? Kind.EOF;
    if (k === Kind.Newline) line = 1;
    if (skip(k)) continue;
    kind[o] = k;
    start[o] = stream.start[j] ?? 0;
    end[o] = stream.end[j] ?? 0;
    index[o] = j;
    lineStart[o] = line;
    line = 0;
    o++;
  }
  return { kind, start, end, index, lineStart, length: n };
}

/** Index of the first token at or after `from` that starts a line (or `EOF` / last token). */
export function nextLineStart(tokens: LineTokenView, from: number): number {
  let j = from;
  while (
    j < tokens.length &&
    (tokens.kind[j] ?? Kind.EOF) !== Kind.EOF &&
    tokens.lineStart[j] !== 1
  )
    j++;
  return Math.min(j, Math.max(tokens.length - 1, 0));
}

/** The longest text {@link excerpt} quotes. */
const EXCERPT = 24;

/**
 * How an error message quotes `text`: its first line (up to `\n`), at most 24 characters, with
 * `…` when anything is cut.
 */
export function excerpt(text: string): string {
  const line = text.split('\n', 1)[0] ?? '';
  return line.length > EXCERPT || line !== text ? `${line.slice(0, EXCERPT)}…` : line;
}

/** Format an `"Expected …, got …"` diagnostic message with an optional explanation clause. */
export function expectedMessage(names: readonly string[], found: string, why?: string): string {
  return `Expected ${formatExpected(names)}, got ${found}${why ? `; ${why}` : ''}.`;
}

/** Record an error diagnostic and throw the shared statement-level {@link STOP} sentinel. */
export function abortStatement(
  diagnostics: Diagnostics,
  code: string,
  message: string,
  where: Range,
  extra?: DiagnosticExtra
): never {
  diagnostics.error(code, message, where, extra);
  throw STOP;
}

/** Build `DiagnosticExtra` for a `STRAY_BLANK` error, attaching the next item in `related` when present. */
export function strayBlankExtra(
  expected: string[],
  end: boolean,
  unit: string,
  nextRange: Range
): DiagnosticExtra {
  return {
    expected,
    ...(end ? {} : { related: [{ message: `the next ${unit}`, range: nextRange }] }),
  };
}

/**
 * Tracks consecutive items (`row` / `node`) that start on the same line in an indentation-based
 * grammar where line breaks are skipped, grouping them into one warning with `related` entries.
 */
export class SameLineTracker {
  private active: Diagnostic | undefined;
  private seen = false;

  constructor(
    private readonly tokens: LineTokenView,
    private readonly diagnostics: Diagnostics,
    private readonly code: string,
    private readonly unit: string,
    private readonly found: (j: number) => string
  ) {}

  /** Mark that a valid item was parsed so another item on the same line triggers a warning. */
  markItem(): void {
    this.seen = true;
  }

  /** Reset after a non-item statement or error recovery. */
  reset(): void {
    this.seen = false;
    this.active = undefined;
  }

  /** Record a warning when `head` starts on the same line as the previous item. */
  check(blank: number, head: number): void {
    const sameLine =
      this.tokens.lineStart[head] !== 1 && (blank < 0 || this.tokens.lineStart[blank] !== 1);
    if (!sameLine) {
      this.active = undefined;
      return;
    }
    if (!this.seen) return;
    const range: Range = {
      start: this.tokens.start[head] ?? 0,
      end: this.tokens.end[head] ?? 0,
    };
    const shown = this.found(head);
    if (this.active) {
      (this.active.related ??= []).push({ message: `${shown} starts another ${this.unit}`, range });
      return;
    }
    this.active = this.diagnostics.warning(
      this.code,
      `${shown} starts a second ${this.unit} on this line. It is read as a ${this.unit} of its own, indented by the blanks before it, so it may nest under the ${this.unit} before it. Put each ${this.unit} on its own line.`,
      range
    );
  }
}
