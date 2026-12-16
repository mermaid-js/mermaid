/** `labelRange` on the block AST (D944): quoted labels, not the ids other statements refer to. */
import { describe, expect, it } from 'vitest';
import { parseBlock } from '../testing.ts';
import type { BlockStatementNode } from '../testing.ts';

const SRC = `block
  a b["Label B"] c(["\`**md** label\`"])
  d -- " edge lbl " --> e
  d --> b
  f<[" arrow "]>(right)
  block:g[" comp "]
    h
  end
  block
    i
  end
  space
`;

const labels = (src: string): [string, string | undefined][] => {
  const out: [string, string | undefined][] = [];
  const walk = (nodes: readonly BlockStatementNode[]) => {
    for (const n of nodes) {
      const r = n.labelRange;
      out.push([n.id, r && src.slice(r.start, r.end)]);
      if (n.type === 'Composite') walk(n.children);
    }
  };
  walk(parseBlock(src).ast.children);
  return out;
};

describe('block labelRange', () => {
  it('spans each quoted label, and nothing for a block drawn with its id', () => {
    expect(labels(SRC)).toEqual([
      ['block:a', undefined],
      ['block:b', 'Label B'],
      ['block:c', '**md** label'],
      ['block:d', undefined],
      ['edge:d->e', 'edge lbl'],
      ['block:e', undefined],
      ['block:d@2', undefined],
      ['edge:d->b', undefined],
      ['block:b@2', undefined],
      ['block:f', 'arrow'],
      ['block:g', 'comp'],
      ['block:h', undefined],
      ['block:id-1', undefined],
      ['block:i', undefined],
      ['block:id-2', undefined],
    ]);
  });
});
