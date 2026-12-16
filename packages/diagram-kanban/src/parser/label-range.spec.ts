import { describe, expect, it } from 'vitest';
import { parseKanban } from '../testing.ts';

/** Each AST node's id and the text its `labelRange` spans (D944), `null` without one. */
const labels = (src: string) =>
  parseKanban(src).ast.children.map((n) => [
    n.id,
    n.labelRange ? src.slice(n.labelRange.start, n.labelRange.end) : null,
  ]);

describe('kanban label ranges (D944)', () => {
  it('spans a data `label`, else the shape’s text, else a card’s id', () => {
    const src = [
      'kanban',
      '  todo[ Todo ]',
      '    Bare card',
      '    c1[Write docs]',
      '    ["`**md** card`"]',
      '    c2("Quoted")@{ ticket: T-1 }',
      '    c3[Shape]@{ label: "From data" }',
      "    c4@{ label: 'single' }",
      '    c5@{',
      '      label: plain value',
      '    }',
      '    c6@{ label: [a, b] }',
      '  Done',
      '    d1',
      '  accTitle: Board',
    ].join('\n');
    expect(labels(src)).toEqual([
      ['n:todo', 'Todo'],
      ['n:Bare card', 'Bare card'],
      ['n:c1', 'Write docs'],
      ['n:**md** card', '**md** card'],
      ['n:c2', 'Quoted'],
      ['n:c3', 'From data'],
      ['n:c4', 'single'],
      ['n:c5', 'plain value'],
      // Drawn as `a,b`, which the source does not hold.
      ['n:c6', null],
      // A bare column id is a name a later column statement refers to (D855).
      ['n:Done', null],
      ['n:d1', 'd1'],
      ['accTitle:1', null],
    ]);
  });

  it('gives each column statement the label it writes; the language service draws the last (D855)', () => {
    const src = 'kanban\n  a[First]\n    c\n  a\n  b[Old]\n  b[New]\n  d[Old]\n  d@{ label: New }';
    expect(labels(src)).toEqual([
      ['n:a', 'First'],
      ['n:c', 'c'],
      ['n:a@2', null],
      ['n:b', 'Old'],
      ['n:b@2', 'New'],
      ['n:d', 'Old'],
      ['n:d@2', 'New'],
    ]);
  });
});
