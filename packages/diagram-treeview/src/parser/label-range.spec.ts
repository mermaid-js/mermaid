import { describe, expect, it } from 'vitest';
import { parseTreeView } from '../testing.ts';

/** Each AST node's id and the text its `labelRange` spans (D944), `null` without one. */
const labels = (src: string) =>
  parseTreeView(src).ast.children.map((n) => [
    n.id,
    n.labelRange ? src.slice(n.labelRange.start, n.labelRange.end) : null,
  ]);

describe('treeView label ranges (D944)', () => {
  it('spans a name without its quotes or a directory’s `/`', () => {
    const src = [
      'treeView-beta',
      'title Files',
      '"my app/"',
      '    src/ :::hl',
      '        index.js  icon(logos:react) ## entry',
      "        'single q.ts'",
      '        "`**md**`"',
    ].join('\n');
    expect(labels(src)).toEqual([
      ['treeView', null],
      // Not drawn (D484).
      ['title', null],
      ['node:my app', 'my app'],
      ['node:my app/src', 'src'],
      ['node:my app/src/index.js', 'index.js'],
      ['node:my app/src/single q.ts', 'single q.ts'],
      ['node:my app/src/`**md**`', '**md**'],
    ]);
  });

  it('spans the name after a box-drawing prefix', () => {
    const src = 'treeView-beta\napp/\n├── src/\n│   └── index.js\n└── "README md"';
    expect(labels(src)).toEqual([
      ['treeView', null],
      ['node:app', 'app'],
      ['node:app/src', 'src'],
      ['node:app/src/index.js', 'index.js'],
      ['node:app/README md', 'README md'],
    ]);
  });
});
