/** Label ranges (D944): items and transition labels, without quotes, backticks or blanks. */
import { describe, expect, it } from 'vitest';
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { parseCynefin } from './index.ts';

/** Each AST node's id and the text its `labelRange` spans (`undefined` for none). */
function labels(src: string): [string, string | undefined][] {
  const out: [string, string | undefined][] = [];
  const walk = (n: AstNode) => {
    const r = n.labelRange;
    out.push([n.id, r && src.slice(r.start, r.end)]);
    for (const c of n.children ?? []) walk(c);
  };
  for (const c of parseCynefin(src).ast.children) walk(c);
  return out;
}

describe('cynefin label ranges (D944)', () => {
  it('spans items and transition labels; domains and unlabelled transitions have none', () => {
    const src =
      'cynefin-beta\n  title T\n  complex\n    "Probe"\n    "`**md**`"\n  clear\n    " Sense "\n' +
      '  complex --> clear : "Stabilise"\n  clear --> complex\n';
    expect(labels(src)).toEqual([
      ['header', undefined],
      ['title', undefined],
      ['d:complex', undefined],
      ['i:complex/Probe', 'Probe'],
      ['i:complex/`**md**`', '**md**'],
      ['d:clear', undefined],
      ['i:clear/ Sense ', 'Sense'],
      ['t:complex>clear', 'Stabilise'],
      ['t:clear>complex', undefined],
    ]);
  });
});
