import { describe, expect, it } from 'vitest';
import { formatSyncLabel } from '../layout/measure.ts';
import { IMPLICIT_STARTER, type ZenumlStatement } from '../model.ts';
import { parseZenuml } from './index.ts';

const parse = (body: string) => parseZenuml(`zenuml\n${body}`);
const errors = (body: string) =>
  parse(body)
    .diagnostics.filter((d) => d.severity === 'error')
    .map((d) => d.message);

function calls(statements: readonly ZenumlStatement[]): string[] {
  return statements.flatMap((s) =>
    s.kind === 'sync'
      ? [`${s.from}->${s.to} ${formatSyncLabel(s)}`, ...calls(s.statements)]
      : s.kind === 'fragment'
        ? s.sections.flatMap((section) => calls(section.statements))
        : []
  );
}

/**
 * A bare name after the first message is a self call written without parentheses, as in
 * ZenUML: `doWork` or `doWork { … }`. Only the head of a diagram declares participants.
 */
describe('bare self calls', () => {
  it('reads `doWork {` inside a block as a self call with a block', () => {
    const body = 'A.m() {\n  doWork {\n    B.x()\n  }\n}';
    expect(errors(body)).toEqual([]);
    expect(calls(parse(body).model.statements)).toEqual([
      `${IMPLICIT_STARTER}->A m()`,
      'A->A doWork',
      'A->B x()',
    ]);
    expect(parse(body).model.participants.map((p) => p.id)).toEqual(['A', 'B']);
  });

  it('reads a bare name inside a block as a self call', () => {
    const body = 'if(x) {\n  A.m() {\n    Check\n  }\n}';
    expect(errors(body)).toEqual([]);
    expect(calls(parse(body).model.statements)).toEqual([
      `${IMPLICIT_STARTER}->A m()`,
      'A->A Check',
    ]);
  });

  it('reads bare names after the first message as self calls of the starter', () => {
    const body = 'A.m()\nB C';
    expect(errors(body)).toEqual([]);
    expect(calls(parse(body).model.statements)).toEqual([
      `${IMPLICIT_STARTER}->A m()`,
      `${IMPLICIT_STARTER}->${IMPLICIT_STARTER} B`,
      `${IMPLICIT_STARTER}->${IMPLICIT_STARTER} C`,
    ]);
    expect(parse(body).model.participants.map((p) => p.id)).toEqual(['A']);
  });

  it('labels a call written without parentheses as written', () => {
    expect(calls(parse('A.m\nA.n()').model.statements)).toEqual([
      `${IMPLICIT_STARTER}->A m`,
      `${IMPLICIT_STARTER}->A n()`,
    ]);
  });
});
