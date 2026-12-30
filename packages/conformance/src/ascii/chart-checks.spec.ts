import { describe, expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { sourceLabel, tileBox } from './chart-checks.ts';

describe('sourceLabel', () => {
  it('reads a link as its text, in a plain and a markdown label', async () => {
    const prepared = await createMermaid().prepare('pie\n "a" : 1', { format: 'ascii' });
    const plain = `<a href='https://example.com'>Sales</a> now`;
    expect(sourceLabel(plain, undefined, prepared)).toEqual(['Sales now']);
    expect(sourceLabel('[Sales](https://example.com)', true, prepared)).toEqual(['Sales']);
  });
});

describe('tileBox', () => {
  const rows = ['+----+----+', '|A   |B   |', '|    |    |', '+----+----+', '|C        |'];

  it('spans a tile from its label row to the last row its left wall reaches', () => {
    expect(tileBox(rows, 'A', '|')).toEqual({ x: 0, y: 1, right: 5, bottom: 2 });
    expect(tileBox(rows, 'B', '|')).toEqual({ x: 5, y: 1, right: 10, bottom: 2 });
    expect(tileBox(rows, 'C', '|')).toEqual({ x: 0, y: 4, right: 10, bottom: 4 });
  });

  it('counts a wide character as two cells', () => {
    expect(tileBox(['|日本|B|'], 'B', '|')).toEqual({ x: 5, y: 0, right: 7, bottom: 0 });
  });

  it('is undefined for a label no tile holds', () => {
    expect(tileBox(rows, 'Z', '|')).toBeUndefined();
  });
});
