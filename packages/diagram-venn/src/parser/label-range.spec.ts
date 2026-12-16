/**
 * Label ranges (D944): a `[label]` of a set, union or text node, without its brackets, quotes,
 * backticks or blanks. An element drawn with its id has none: other statements refer to it.
 */
import { describe, expect, it } from 'vitest';
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { parseVenn } from './parser.ts';

/** Each AST node's id and the text its `labelRange` spans (`undefined` for none). */
function labels(src: string): [string, string | undefined][] {
  const out: [string, string | undefined][] = [];
  const walk = (n: AstNode) => {
    const r = n.labelRange;
    out.push([n.id, r && src.slice(r.start, r.end)]);
    for (const c of n.children ?? []) walk(c);
  };
  for (const c of parseVenn(src).ast.children) walk(c);
  return out;
}

describe('venn label ranges (D944)', () => {
  it('spans each written label; ids, numbers, styles and the title have none', () => {
    const src =
      'venn-beta\n  title V\n  set A["Alpha"]:10\n  set B\n  set C[ Gamma ]\n' +
      '  union A,B["`AB`"]\n    text t1["one"]\n    text t2\ntext A t3[three]\ntext A 12\n' +
      '  style A fill: red\n';
    expect(labels(src)).toEqual([
      ['title', undefined],
      ['set:A', 'Alpha'],
      ['set:B', undefined],
      ['set:C', 'Gamma'],
      ['union:A+B', 'AB'],
      ['text:t1', 'one'],
      ['text:t2', undefined],
      ['text:t3', 'three'],
      ['text:12', undefined],
      ['style:1', undefined],
    ]);
  });
});
