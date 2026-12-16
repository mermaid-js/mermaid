import { describe, expect, it } from 'vitest';
import { parseMindmap } from '../testing.ts';

/** Each AST node's id and the text its `labelRange` spans (D944), `null` without one. */
const labels = (src: string) =>
  parseMindmap(src).ast.children.map((n) => [
    n.id,
    n.labelRange ? src.slice(n.labelRange.start, n.labelRange.end) : null,
  ]);

describe('mindmap label ranges (D944)', () => {
  it('spans the drawn text: a shape’s text, else the id, which nothing refers to', () => {
    const src = [
      'mindmap',
      '  root((Holidays))',
      '    Book flights  ',
      '    id1[ Square ]',
      '    ["`**Bold** md`"]',
      '    id2("Quoted")',
      '    ::icon(fa fa-book)',
      '    id3))Bang((',
      '    :::urgent',
    ].join('\n');
    expect(labels(src)).toEqual([
      ['n:root', 'Holidays'],
      ['n:Book flights', 'Book flights'],
      ['n:id1', 'Square'],
      ['n:**Bold** md', '**Bold** md'],
      ['n:id2', 'Quoted'],
      ['n:id3', 'Bang'],
    ]);
  });

  it('spans the text read so far in a shape left open', () => {
    expect(labels('mindmap\n  root\n    a[Open')).toEqual([
      ['n:root', 'root'],
      ['n:a', 'Open'],
    ]);
  });
});
