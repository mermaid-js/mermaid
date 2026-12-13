import { describe, expect, it } from 'vitest';
import { parseZenuml } from './index.ts';

const parse = (body: string) => parseZenuml(`zenuml\n${body}`);

/** `ref(Title, A, B)`: in ZenUML the first argument is the title of the box, not a participant. */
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

  it('keeps an explicitly empty label and spans every argument', () => {
    const { model, diagnostics } = parse('A\nB\nA->B: start\nref(A, B) ""');
    expect(diagnostics).toEqual([]);
    expect(model.statements[1]).toMatchObject({
      kind: 'ref',
      label: '',
      participants: ['A', 'B'],
    });
  });

  it('keeps the quoted label form, where every argument is a participant', () => {
    const { model } = parse('ref(A, B) "Shipping Flow"');
    expect(model.statements[0]).toMatchObject({
      kind: 'ref',
      label: 'Shipping Flow',
      participants: ['A', 'B'],
    });
  });
});
