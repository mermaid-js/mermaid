/**
 * The ZenUML diagram parser's public surface: detection, parsing, token kinds and token stream.
 */
import type { Range } from '@mermaid-js/core/parser-kit';
import { preprocess } from '@mermaid-js/core/preprocess';
import { lex } from './lexer.ts';

export { T, T as ZenumlTokenKind, ZENUML_TRIVIA } from './tokens.ts';
export { parseZenuml } from './parser.ts';
export type { ZenumlParseOptions, ZenumlParseResult } from './parser.ts';
export { detectZenuml } from './detect.ts';
export type * from './ast.ts';

/** A token of a ZenUML diagram: its `kind` is a `ZenumlTokenKind` or a shared `Kind`. */
export interface ZenumlToken {
  kind: number;
  range: Range;
}

/**
 * The tokens of the diagram body of `src`, in order, excluding the final `EOF`.
 */
export function zenumlTokens(src: string): ZenumlToken[] {
  const pre = preprocess(src);
  const { kind, start, end, length } = lex(
    src,
    pre.bodyStart,
    pre.directives.map((d) => d.range)
  );
  const count = Math.max(0, length - 1);
  return Array.from({ length: count }, (_, idx) => ({
    kind: kind[idx]!,
    range: { start: start[idx]!, end: end[idx]! },
  }));
}
