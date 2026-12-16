import { describe, expect, it } from 'vitest';
import { parseIshikawa } from '../testing.ts';

/** Each AST node's id and the text its `labelRange` spans (D944), `null` without one. */
const labels = (src: string) =>
  parseIshikawa(src).ast.children.map((n) => [
    n.id,
    n.labelRange ? src.slice(n.labelRange.start, n.labelRange.end) : null,
  ]);

describe('ishikawa label ranges (D944)', () => {
  it('spans the effect and each cause, as written', () => {
    const src = 'ishikawa Blurry photo\n  Process\n    Out of focus  \n  "`**Bold** md`"\n';
    expect(labels(src)).toEqual([
      ['effect', 'Blurry photo'],
      ['cause:1', 'Process'],
      ['cause:1.1', 'Out of focus'],
      ['cause:2', '**Bold** md'],
    ]);
  });
});
