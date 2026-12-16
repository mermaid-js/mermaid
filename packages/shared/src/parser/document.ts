/**
 * Document-building, token-range, probe, mention-id and found-text helpers shared by
 * non-flowchart parsers, kept out of `@mermaid-js/shared/parser/support` so flowchart's
 * closure stays lean.
 */
import { Kind, LineIndex } from '@mermaid-js/core/parser-kit';
import type {
  AstId,
  AstNode,
  Diagnostic,
  ParseOptions,
  ParseResult,
  ParseState,
  Probe,
  Range,
  TokenStream,
  TokenView,
} from '@mermaid-js/core/parser-kit';

/**
 * `raw` trimmed and clipped to 24 characters in backticks; `empty` when `raw` trims to empty and
 * `empty` is set.
 */
export function quoteFound(raw: string, empty?: string): string {
  const text = raw.trim();
  if (empty !== undefined && text === '') return empty;
  return text.length > 24 ? `\`${text.slice(0, 24)}…\`` : `\`${text}\``;
}

/** Range of token `j` in `tokens`, or `{ start: 0, end: 0 }` past the end. */
export function tokenRange(tokens: TokenView, j: number): Range {
  return { start: tokens.start[j] ?? 0, end: tokens.end[j] ?? 0 };
}

/** Record that the rules test `kinds` at token `j` of `tokens` when `probe` is positioned there. */
export function probeTested(
  probe: Probe | undefined,
  tokens: TokenView,
  j: number,
  kinds: readonly number[],
  from = 0
): void {
  if (probe?.isAt(tokens, j, from)) probe.tested(kinds, tokens.start[j] ?? 0);
}

/** `base`, then `base@2`, `base@3`, … for later mentions. */
export function mentionId(mentions: Map<string, number>, base: string): AstId {
  const n = (mentions.get(base) ?? 0) + 1;
  mentions.set(base, n);
  return n === 1 ? base : `${base}@${n}`;
}

/** The parsed operands of a class definition, class assignment or inline style. */
export interface StyleSource {
  readonly classes?: readonly string[];
  readonly targets?: readonly string[];
  readonly declarations?: readonly string[];
}

/** The `Document` node at the root of a parsed AST. */
export interface DocumentNode<C extends AstNode = AstNode> extends AstNode<'Document'> {
  children: C[];
}

/** Warning diagnostics recorded on `st`. */
export function parseWarnings(st: ParseState): Diagnostic[] {
  return st.diagnostics.list.filter((d) => d.severity === 'warning');
}

/** Wrap `children` in a `Document` AST node and return `st.result(...)`. */
export function finishDocument<M, C extends AstNode>(
  st: ParseState,
  model: M,
  doc: { readonly start: number; readonly end: number; readonly children: C[] },
  tokens: TokenStream,
  options: Pick<ParseOptions, 'keepTokens'>,
  probe?: Probe
): ParseResult<M, DocumentNode<C>> {
  const ast: DocumentNode<C> = {
    id: 'doc',
    type: 'Document',
    range: { start: doc.start, end: doc.end },
    children: doc.children,
  };
  return st.result(model, ast, tokens, options, probe);
}

/**
 * Shared token-kind indexing, offset accessors and lazy line-number lookup over a
 * {@link TokenView}.
 */
export abstract class TokenParser<T extends TokenView = TokenView> {
  protected i = 0;
  protected abstract readonly tokens: T;
  private lines: LineIndex | undefined;

  protected constructor(protected readonly src: string) {}

  protected kind(j = this.i): number {
    return this.tokens.kind[j] ?? Kind.EOF;
  }

  /** The 1-based line of source offset `at`. */
  protected lineOf(at: number): number {
    return (this.lines ??= new LineIndex(this.src)).position(at).line + 1;
  }
}

/**
 * {@link TokenParser} with `start(j)` and `end(j)` offset accessors (`?? 0` past the end).
 */
export abstract class OffsetTokenParser<T extends TokenView = TokenView> extends TokenParser<T> {
  protected start(j: number): number {
    return this.tokens.start[j] ?? 0;
  }

  protected end(j: number): number {
    return this.tokens.end[j] ?? 0;
  }
}
