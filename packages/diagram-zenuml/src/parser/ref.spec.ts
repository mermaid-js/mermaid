import { describe, expect, it } from 'vitest';
import { parseZenuml } from './index.ts';

const parse = (body: string) => parseZenuml(`zenuml\n${body}`);

describe('ref', () => {
  it('titles the box with the first argument and spans the others', () => {
    const { model, diagnostics } = parse('A B\nref(Shared, B)');
    expect(diagnostics).toEqual([]);
    expect(model.participants.map((p) => p.id)).toEqual(['A', 'B']);
    expect(model.statements).toMatchObject([{ kind: 'ref', label: 'Shared', participants: ['B'] }]);
  });

  it('draws a title-only ref without adding a participant', () => {
    const { model } = parse('A.m()\nref(x)');
    expect(model.participants.map((p) => p.id)).toEqual(['A']);
    expect(model.statements[1]).toMatchObject({ kind: 'ref', label: 'x', participants: [] });
  });

  it.each([
    ['go', { kind: 'sync', method: 'go' }],
    ['B.go()', { kind: 'sync', method: 'go' }],
    ['"B".go()', { kind: 'sync', method: 'go' }],
    ['B->A: go', { kind: 'async', label: 'go' }],
    ['{ B.go() }', { kind: 'fragment', fragment: 'section' }],
    ['[rocket] B.go()', { kind: 'sync', method: 'go' }],
    ['new B()', { kind: 'create', to: 'B' }],
  ] as const)('parses the next statement %s on the same line', (statement, expected) => {
    const { model, diagnostics } = parse(`ref ("X", A) ${statement}`);
    expect(diagnostics).toEqual([]);
    expect(model.statements).toMatchObject([
      { kind: 'ref', label: 'X', participants: ['A'] },
      expected,
    ]);
  });

  it.each(['', '[rocket] Checkout', '🚀 Checkout', 'a""b'])(
    'reads the quoted first argument %j and attaches the comment',
    (title) => {
      const { model, diagnostics } = parse(
        `Outer A Between B After\n// Shipping note\nref ("${title}", A, B)\nB->After: next`
      );
      expect(diagnostics).toEqual([]);
      expect(model.participants.map(({ id }) => id)).toEqual([
        'Outer',
        'A',
        'Between',
        'B',
        'After',
      ]);
      expect(model.statements).toMatchObject([
        {
          kind: 'ref',
          label: title.replace('""', '"'),
          participants: ['A', 'B'],
          comment: 'Shipping note',
        },
        { kind: 'async', from: 'B', to: 'After', label: 'next' },
      ]);
    }
  );

  it.each(['"Shipping Flow"', '""', '[rocket] Checkout'])(
    'rejects the trailing title %s and keeps the next line',
    (tail) => {
      const { model, diagnostics } = parse(`A B\nref(A, B) ${tail}\nB->A: next`);
      expect(diagnostics.map(({ severity }) => severity)).toEqual(['error']);
      expect(diagnostics[0]?.message).toContain('first argument');
      expect(model.statements).toMatchObject([
        { kind: 'ref', label: 'A', participants: ['B'] },
        { kind: 'async', from: 'B', to: 'A', label: 'next' },
      ]);
    }
  );

  it.each(['ref', 'ref()'])('requires the first argument in %s', (statement) => {
    const { diagnostics } = parse(statement);
    expect(diagnostics[0]?.severity).toBe('error');
  });
});
