/** Label ranges (D944): a field's label, without its quotes, backticks or blanks. */
import { describe, expect, it } from 'vitest';
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { parsePacket } from './parser.ts';

/** Each AST node's id and the text its `labelRange` spans (`undefined` for none). */
function labels(src: string): [string, string | undefined][] {
  const out: [string, string | undefined][] = [];
  const walk = (n: AstNode) => {
    const r = n.labelRange;
    out.push([n.id, r && src.slice(r.start, r.end)]);
    for (const c of n.children ?? []) walk(c);
  };
  for (const c of parsePacket(src).ast.children) walk(c);
  return out;
}

describe('packet label ranges (D944)', () => {
  it('spans each field label inside its quotes; the header and texts have none', () => {
    const src = 'packet\n  title T\n  0-15: "Source Port"\n  16: "`**x**`"\n  +8: " pad "\n';
    expect(labels(src)).toEqual([
      ['packet', undefined],
      ['title', undefined],
      ['field:0-15', 'Source Port'],
      ['field:16-16', '**x**'],
      ['field:17-24', 'pad'],
    ]);
  });
});
