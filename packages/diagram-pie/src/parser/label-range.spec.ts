/** Label ranges (D944): a slice's label, without its quotes, backticks or blanks. */
import { describe, expect, it } from 'vitest';
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { parsePie } from './index.ts';

/** Each AST node's id and the text its `labelRange` spans (`undefined` for none). */
function labels(src: string): [string, string | undefined][] {
  const out: [string, string | undefined][] = [];
  const walk = (n: AstNode) => {
    const r = n.labelRange;
    out.push([n.id, r && src.slice(r.start, r.end)]);
    for (const c of n.children ?? []) walk(c);
  };
  for (const c of parsePie(src).ast.children) walk(c);
  return out;
}

describe('pie label ranges (D944)', () => {
  it('spans each slice label inside its quotes; the header and texts have none', () => {
    const src =
      'pie showData\n  title Pets\n  accTitle: A\n  "Dogs" : 42\n  "  Cats " : 1\n  "`**md**`" : 3\n  "Dogs" : 1\n';
    expect(labels(src)).toEqual([
      ['pie', undefined],
      ['title', undefined],
      ['accTitle', undefined],
      ['slice:Dogs', 'Dogs'],
      ['slice:  Cats ', 'Cats'],
      ['slice:`**md**`', '**md**'],
      ['slice:Dogs@2', 'Dogs'],
    ]);
  });
});
