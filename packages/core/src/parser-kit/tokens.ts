/**
 * Token kinds shared by every diagram lexer. Kinds are plain numbers; a diagram declares
 * its own kinds as an `as const` object starting at {@link FIRST_DIAGRAM_KIND}
 * (TS enums are banned by lint).
 *
 * ```ts
 * const T = { Id: FIRST_DIAGRAM_KIND, Arrow: FIRST_DIAGRAM_KIND + 1 } as const;
 * ```
 */
export const Kind = {
  /** End of input. Every stream ends with exactly one, zero-width at `source.length`. */
  EOF: 0,
  /** A line break: `\n`, `\r\n` or `\r` (one token, the source is never normalised). */
  Newline: 1,
  /** `%% …` comment. Trivia: lexers emit it, parsers skip it. */
  Comment: 2,
  /** `%%{ … }%%` directive, left in place and skipped as trivia. */
  Directive: 3,
  /** Blanks between tokens, when a lexer chooses to keep them. Trivia. */
  Space: 4,
  /** Input the lexer could not match. The parser reports it. */
  Error: 5,
} as const;

/** Numeric token kind: a value of {@link Kind} or a diagram's own kind object. */
export type TokenKind = number;

/** First kind number a diagram may use; 0–15 are reserved for {@link Kind}. */
export const FIRST_DIAGRAM_KIND = 16;

/**
 * Tokens as parallel arrays: token `i` is `kind[i]`, source `[start[i], end[i])`; its text is
 * {@link tokenText}.
 * There are no token objects. Offsets are into the original source.
 */
export interface TokenStream {
  readonly kind: Uint16Array;
  readonly start: Uint32Array;
  readonly end: Uint32Array;
  /** The text the offsets point into; a token's text is {@link tokenText}. */
  readonly source: string;
  /** Number of tokens, including the final EOF. */
  readonly length: number;
}

/** A token's text: `source.slice(start, end)`. Computed on demand, so lexing slices nothing. */
export function tokenText(tokens: TokenStream, i: number): string {
  return tokens.source.slice(tokens.start[i] ?? 0, tokens.end[i] ?? 0);
}

function double<T extends Uint16Array | Uint32Array>(a: T, Ctor: new (n: number) => T): T {
  const next = new Ctor(a.length * 2);
  next.set(a);
  return next;
}

/** Append-only builder for a {@link TokenStream}; create one per lex. */
export class TokenWriter {
  #kind: Uint16Array;
  #start: Uint32Array;
  #end: Uint32Array;
  #n = 0;

  /** `capacity` is a guess at the token count; the arrays grow past it. */
  constructor(capacity = 16) {
    const size = Math.max(4, capacity | 0);
    this.#kind = new Uint16Array(size);
    this.#start = new Uint32Array(size);
    this.#end = new Uint32Array(size);
  }

  push(kind: TokenKind, start: number, end: number): void {
    const n = this.#n;
    if (n === this.#kind.length) {
      this.#kind = double(this.#kind, Uint16Array);
      this.#start = double(this.#start, Uint32Array);
      this.#end = double(this.#end, Uint32Array);
    }
    this.#kind[n] = kind;
    this.#start[n] = start;
    this.#end[n] = end;
    this.#n = n + 1;
  }

  /** Append the EOF token at `source.length` and return the finished stream. */
  finish(source: string, trim = true): TokenStream {
    this.push(Kind.EOF, source.length, source.length);
    const n = this.#n;
    if (!trim && n < this.#kind.length) this.#kind[n] = Kind.EOF;
    const take = <T extends Uint16Array | Uint32Array>(a: T): T =>
      trim ? (a.slice(0, n) as T) : a;
    return {
      // Copies: a view of a small on-heap array moves its buffer off the heap, which costs more.
      kind: take(this.#kind),
      start: take(this.#start),
      end: take(this.#end),
      source,
      length: n,
    };
  }
}
