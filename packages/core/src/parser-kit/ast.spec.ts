import { describe, expect, it } from 'vitest';
import { AstIds, labelRanges, nodeId, setLabel, trimmedRange } from './index.ts';
import type { AstNode } from './index.ts';

describe('AstIds (semantic AST ids, D69)', () => {
  it('names nodes by user id and numbers later mentions', () => {
    const ids = new AstIds();
    expect([ids.node('A'), ids.node('B'), ids.node('A'), ids.node('A')]).toEqual([
      'n:A',
      'n:B',
      'n:A@2',
      'n:A@3',
    ]);
  });

  it('nodeId is the uncounted id of a first mention, escaped the same way', () => {
    for (const name of ['A', 'a%b', 'x>y', 'p@q#r']) {
      expect(nodeId(name)).toBe(new AstIds().node(name));
    }
    const ids = new AstIds();
    ids.node('A');
    expect(nodeId('A')).toBe('n:A');
    expect(ids.node('A')).toBe('n:A@2');
  });

  it('names edges by endpoints and numbers parallel edges; direction matters', () => {
    const ids = new AstIds();
    expect([ids.edge('A', 'B'), ids.edge('B', 'A'), ids.edge('A', 'B')]).toEqual([
      'e:A>B',
      'e:B>A',
      'e:A>B#2',
    ]);
  });

  it('names subgraphs by id', () => {
    const ids = new AstIds();
    expect([ids.subgraph('one'), ids.subgraph('two'), ids.subgraph('one')]).toEqual([
      's:one',
      's:two',
      's:one@2',
    ]);
  });

  it('names unnamed statements by kind and 1-based ordinal among statements of that kind', () => {
    const ids = new AstIds();
    expect([
      ids.statement('st'),
      ids.statement('cd'),
      ids.statement('st'),
      ids.statement('st'),
    ]).toEqual(['st:1', 'cd:1', 'st:2', 'st:3']);
  });

  it('escapes the separator characters so ids never collide', () => {
    const ids = new AstIds();
    expect(ids.node('a@2')).toBe('n:a%402');
    expect(ids.node('a')).toBe('n:a');
    expect(ids.node('a')).toBe('n:a@2');
    expect(ids.edge('x>y', 'z')).toBe('e:x%3Ey>z');
    expect(ids.edge('x', 'y>z')).toBe('e:x>y%3Ez');
    expect(ids.edge('a#2', 'b')).toBe('e:a%232>b');
    expect(ids.node('100%')).toBe('n:100%25');
  });

  it('keeps no shared state: each parse gets its own allocator', () => {
    const first = new AstIds();
    first.node('A');
    expect(new AstIds().node('A')).toBe('n:A');
  });
});

describe('labelRanges, trimmedRange and setLabel (D887)', () => {
  it('trims ASCII whitespace and returns undefined for blank spans', () => {
    const src = '  hello \t\r\n';
    expect(trimmedRange(src, { start: 0, end: src.length })).toEqual({ start: 2, end: 7 });
    expect(trimmedRange('   \t\n', { start: 0, end: 5 })).toBeUndefined();
  });

  it('strips matching syntactic quotes and Markdown backticks into labelTextRange', () => {
    const quoted = 'C{"Let me think"}';
    const qr = { start: 2, end: quoted.length - 1 };
    expect(labelRanges(quoted, qr, { quotes: 'double', markdown: true })).toEqual({
      labelRange: qr,
      labelTextRange: { start: 3, end: quoted.length - 2 },
    });

    const md = 'F["`**Bold** text`"]';
    const mr = { start: 2, end: md.length - 1 };
    expect(labelRanges(md, mr, { quotes: 'double', markdown: true })).toEqual({
      labelRange: mr,
      labelTextRange: { start: 4, end: md.length - 3 },
    });

    const single = "'Dogs'";
    expect(labelRanges(single, { start: 0, end: single.length }, { quotes: 'both' })).toEqual({
      labelRange: { start: 0, end: 6 },
      labelTextRange: { start: 1, end: 5 },
    });
  });

  it('places labelTextRange inside explicit empty quotes and Markdown wrappers', () => {
    const empty = 'A[""]';
    expect(labelRanges(empty, { start: 2, end: 4 }, { quotes: 'double', markdown: true })).toEqual({
      labelRange: { start: 2, end: 4 },
      labelTextRange: { start: 3, end: 3 },
    });
    const emptyMd = 'A["``"]';
    expect(
      labelRanges(emptyMd, { start: 2, end: 6 }, { quotes: 'double', markdown: true })
    ).toEqual({
      labelRange: { start: 2, end: 6 },
      labelTextRange: { start: 4, end: 4 },
    });
  });

  it('omits labelTextRange when unquoted, bare-backticked, or quotes are literal', () => {
    const plain = 'A[Christmas]';
    expect(labelRanges(plain, { start: 2, end: 11 }, { quotes: 'double', markdown: true })).toEqual(
      { labelRange: { start: 2, end: 11 } }
    );
    const bareTicks = 'A[`code`]';
    expect(
      labelRanges(bareTicks, { start: 2, end: 8 }, { quotes: 'double', markdown: true })
    ).toEqual({ labelRange: { start: 2, end: 8 } });
    const inlineTicks = 'A["`a` and `b`"]';
    expect(
      labelRanges(inlineTicks, { start: 2, end: 15 }, { quotes: 'double', markdown: true })
    ).toEqual({
      labelRange: { start: 2, end: 15 },
      labelTextRange: { start: 3, end: 14 },
    });
    const literal = '"Hello"';
    expect(labelRanges(literal, { start: 0, end: 7 })).toEqual({
      labelRange: { start: 0, end: 7 },
    });
  });

  it('setLabel omits redundant labelTextRange and clears stale values', () => {
    const node: AstNode = { id: 'n:A', type: 'Node', range: { start: 0, end: 10 } };
    setLabel(node, { start: 2, end: 8 }, { start: 3, end: 7 });
    expect(node.labelRange).toEqual({ start: 2, end: 8 });
    expect(node.labelTextRange).toEqual({ start: 3, end: 7 });
    setLabel(node, { start: 2, end: 8 }, { start: 2, end: 8 });
    expect(node.labelTextRange).toBeUndefined();
  });
});
