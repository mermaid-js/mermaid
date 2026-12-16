import { describe, expect, it } from 'vitest';
import { parseTreemap } from '../testing.ts';

/** Each AST node's id and the text its `labelRange` spans (D944), `null` without one. */
const labels = (src: string) =>
  parseTreemap(src).ast.children.map((n) => [
    n.id,
    n.labelRange ? src.slice(n.labelRange.start, n.labelRange.end) : null,
  ]);

describe('treemap label ranges (D944)', () => {
  it('spans a name inside its quotes, and the title', () => {
    const src = [
      'treemap-beta',
      'title  My budget ',
      'accTitle: Budget',
      '"Root"',
      '    "Child": 10',
      "    'Single', 5:::hot",
      '    "`**md**`": 3',
      '    " spaced "',
      'classDef hot fill:red',
    ].join('\n');
    expect(labels(src)).toEqual([
      ['treemap', null],
      ['title', 'My budget'],
      ['accTitle', null],
      ['node:Root', 'Root'],
      ['node:Root/Child', 'Child'],
      ['node:Root/Single', 'Single'],
      ['node:Root/`**md**`', '**md**'],
      ['node:Root/ spaced ', 'spaced'],
      ['classDef:hot', null],
    ]);
  });
});
