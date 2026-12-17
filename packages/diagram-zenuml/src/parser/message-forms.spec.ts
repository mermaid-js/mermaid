import { describe, expect, it } from 'vitest';
import { formatSyncLabel } from '../layout/measure.ts';
import { IMPLICIT_STARTER, type ZenumlStatement } from '../model.ts';
import { parseZenuml } from './index.ts';

const parse = (body: string) => parseZenuml(`zenuml\n${body}`);
const errors = (body: string) =>
  parse(body)
    .diagnostics.filter((d) => d.severity === 'error')
    .map((d) => d.message);

function messages(statements: readonly ZenumlStatement[]): string[] {
  return statements.flatMap((s) => {
    if (s.kind === 'sync')
      return [`${s.from}->${s.to} ${formatSyncLabel(s)}`, ...messages(s.statements)];
    if (s.kind === 'async') return [`${s.from}->${s.to}: ${s.label}`];
    return [];
  });
}

describe('ZenUML message forms', () => {
  it('reads a chained call as one call labelled with the whole chain', () => {
    for (const body of ['A.m1.m2', 'A.m1().m2(x)']) expect(errors(body)).toEqual([]);
    expect(messages(parse('A.m1.m2\nA.m1().m2(x)').model.statements)).toEqual([
      `${IMPLICIT_STARTER}->A m1.m2`,
      `${IMPLICIT_STARTER}->A m1().m2(x)`,
    ]);
  });

  it('reads `C: text` as an async message from the active participant', () => {
    const body = 'A.m() {\n  C: hello there\n}';
    expect(errors(body)).toEqual([]);
    expect(messages(parse(body).model.statements)).toEqual([
      `${IMPLICIT_STARTER}->A m()`,
      'A->C: hello there',
    ]);
  });
});
