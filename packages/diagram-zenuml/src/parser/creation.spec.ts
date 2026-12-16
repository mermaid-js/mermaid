import { describe, expect, it } from 'vitest';
import { formatCreateLabel } from '../layout/measure.ts';
import { parseZenuml } from './index.ts';

const parse = (body: string) => parseZenuml(`zenuml\n${body}`);

/**
 * An assigned creation names its participant `name:Type`, as in ZenUML, so two objects of one
 * type get two lifelines.
 */
describe('creation', () => {
  it('names the participant of `r = new Repo()` r:Repo', () => {
    const { model, diagnostics } = parse(
      'A.init() {\n  r = new Repo()\n  r.save()\n  r2 = new Repo()\n}'
    );
    expect(diagnostics).toEqual([]);
    expect(model.participants.map((p) => [p.id, p.createdBy !== undefined])).toEqual([
      ['A', false],
      ['r:Repo', true],
      ['r', false],
      ['r2:Repo', true],
    ]);
  });

  it('uses the same name for a typed assignment and keeps an unassigned creation by type', () => {
    const { model } = parse('A.m() {\n  new Repo()\n  Repo r = new Repo(x)\n}');
    expect(model.participants.map((p) => p.id)).toEqual(['A', 'Repo', 'r:Repo']);
    const block = model.statements[0]!;
    if (block.kind !== 'sync') throw new Error('expected sync');
    const created = block.statements[1]!;
    if (created.kind !== 'create') throw new Error('expected create');
    expect(created.to).toBe('r:Repo');
    expect(formatCreateLabel(created)).toBe('new Repo(x)');
  });

  it('reuses a participant declared as `"r:Repo"`', () => {
    const { model } = parse('"r:Repo"\nA.m() {\n  r = new Repo()\n}');
    expect(model.participants.map((p) => p.id)).toEqual(['r:Repo', 'A']);
  });
});
