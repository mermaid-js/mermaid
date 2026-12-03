/** The JSON diagram parser's public surface: the parser, detection and the token stream. */
import { preprocess } from '@mermaid-js/core/preprocess';
import type { Range } from '@mermaid-js/core/parser-kit';
import { lex } from './lexer.ts';

export { JSON_TRIVIA, T as JsonTokenKind } from './tokens.ts';
export { MAX_JSON_DEPTH, parseJson } from './parser.ts';
export type { JsonParseOptions, JsonParseResult } from './parser.ts';
export { detectJson, detectYaml } from './detect.ts';
export { parseYamlDiagram } from './yaml.ts';
export type { YamlParseResult } from './yaml.ts';
export { indexPath, keyPath, ROOT_PATH } from './path.ts';
export type * from './ast.ts';

/** A token of a JSON diagram: its `kind` is a `JsonTokenKind` or a shared `Kind`. */
export interface JsonToken {
  kind: number;
  range: Range;
}

/**
 * The tokens of the diagram body of `src`, in order: the header and the JSON value's tokens, the
 * line breaks outside the value, each `%%` comment and directive there, and `Error` where no
 * rule matched. The final `EOF` is left out.
 */
export function jsonTokens(src: string): JsonToken[] {
  const pre = preprocess(src);
  const stream = lex(
    src,
    pre.bodyStart,
    pre.directives.map((d) => d.range)
  );
  const out: JsonToken[] = [];
  for (let j = 0; j < stream.length - 1; j++) {
    out.push({ kind: stream.kind[j]!, range: { start: stream.start[j]!, end: stream.end[j]! } });
  }
  return out;
}
