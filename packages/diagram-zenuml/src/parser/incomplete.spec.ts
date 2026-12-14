import { describe, expect, it } from 'vitest';
import { ZENUML_INCOMPLETE, ZENUML_UNEXPECTED_CLOSER } from '../codes.ts';
import { parseZenuml } from './index.ts';

const parse = (body: string) => parseZenuml(`zenuml\n${body}`);
const bySeverity = (body: string, severity: 'error' | 'warning') =>
  parse(body)
    .diagnostics.filter((d) => d.severity === severity)
    .map((d) => d.code);

/**
 * A line still being typed: ZenUML (Mermaid v12) draws what it can and carries on, so these are
 * warnings, not errors. Forms ZenUML itself rejects stay errors.
 */
describe('half-typed lines', () => {
  describe('a fragment header with no body', () => {
    it.each([
      ['par', 'par', undefined],
      ['opt', 'opt', undefined],
      ['critical', 'critical', undefined],
      ['section', 'section', undefined],
      ['while', 'loop', undefined],
      ['while(x)', 'loop', 'x'],
      ['while(no more retries)', 'loop', 'no more retries'],
      ['if(x)', 'alt', 'x'],
      ['if()', 'alt', undefined],
    ])('%j draws an empty fragment with a warning', (body, fragment, label) => {
      expect(bySeverity(body, 'error')).toEqual([]);
      expect(bySeverity(body, 'warning')).toEqual([ZENUML_INCOMPLETE]);
      const stmt = parse(body).model.statements[0];
      expect(stmt).toMatchObject({ kind: 'fragment', fragment });
      if (stmt?.kind === 'fragment') {
        expect(stmt.sections[0]?.statements ?? []).toEqual([]);
        if (label !== undefined) expect(stmt.sections[0]?.label ?? stmt.label).toBe(label);
      }
    });

    it.each(['if(x){} else if(y)', 'if(x){} else'])(
      '%j keeps the closed section and warns for the last',
      (body) => {
        expect(bySeverity(body, 'error')).toEqual([]);
        expect(bySeverity(body, 'warning')).toEqual([ZENUML_INCOMPLETE]);
        const stmt = parse(body).model.statements[0];
        expect(stmt?.kind === 'fragment' ? stmt.sections.length : 0).toBe(2);
      }
    );

    it('carries on with the statements after it, outside the fragment', () => {
      const { model } = parse('A.m() {\n  if()\n  return receipt\n}');
      expect(model.statements[0]).toMatchObject({
        statements: [
          { kind: 'fragment', fragment: 'alt' },
          { kind: 'return', label: 'receipt' },
        ],
      });
    });
  });

  describe('a statement cut off by the end of the text', () => {
    it.each([
      ['A ->', ['A']],
      ['B.', ['B']],
      ['A->B.', ['A', 'B']],
      ['A as', ['A']],
      ['ret =', []],
      ['a = new', []],
      ['new', []],
      ['group', []],
      ['group A', []],
      ['@Actor', []],
      ['@Starter', []],
      ['<<x>>', []],
      ['A->B: x\nB.', ['A', 'B']],
    ])('%j draws what came before it, with a warning', (body, participants) => {
      expect(bySeverity(body, 'error')).toEqual([]);
      expect(bySeverity(body, 'warning')).toEqual([ZENUML_INCOMPLETE]);
      expect(parse(body).model.participants.map((p) => p.id)).toEqual(participants);
    });

    it('keeps declarations in an unfinished group and recovers a partial arrow', () => {
      expect(parse('group Services {\n  A\n  B').diagnostics).toEqual([
        expect.objectContaining({ severity: 'warning', code: ZENUML_INCOMPLETE }),
      ]);
      expect(parse('group Services {\n  A\n  B').model.groups[0]?.participants).toEqual(['A', 'B']);
      expect(parse('A -').model.participants.map((p) => p.id)).toEqual(['A']);
      expect(bySeverity('A -', 'error')).toEqual([]);
    });

    it('keeps an unnamed synchronous call when its method is still being typed', () => {
      const body = 'B.\n';
      expect(bySeverity(body, 'error')).toEqual([]);
      expect(bySeverity(body, 'warning')).toEqual([ZENUML_INCOMPLETE]);
      expect(parse(body).model.statements).toMatchObject([{ kind: 'sync', to: 'B', method: '' }]);
    });

    it.each(['A ->\n', 'B.\r\n', 'ret =\n  \n'])('%j still draws the preceding message', (line) => {
      const body = `A->B: ok\n${line}`;
      expect(bySeverity(body, 'error')).toEqual([]);
      expect(bySeverity(body, 'warning')).toEqual([ZENUML_INCOMPLETE]);
      expect(parse(body).model.statements[0]).toMatchObject({ kind: 'async', label: 'ok' });
    });

    it('keeps a participant when its final alias is followed by a newline', () => {
      const { model } = parse('A as\n');
      expect(bySeverity('A as\n', 'error')).toEqual([]);
      expect(bySeverity('A as\n', 'warning')).toEqual([ZENUML_INCOMPLETE]);
      expect(model.participants.map((p) => p.id)).toEqual(['A']);
    });

    it('keeps messages after an unfinished arrow or guard', () => {
      expect(bySeverity('A ->\nB->C: x', 'error')).toEqual([]);
      expect(parse('A ->\nB->C: x').model.statements).toMatchObject([
        { kind: 'async', from: 'B', to: 'C' },
      ]);
      expect(bySeverity('if(x ==\nB.c()\nB.d()', 'error')).toEqual([]);
      expect(parse('if(x ==\nB.c()\nB.d()').model.statements).toMatchObject([
        { kind: 'fragment', sections: [{ label: 'x ==' }] },
        { kind: 'sync', method: 'c' },
        { kind: 'sync', method: 'd' },
      ]);
      expect(bySeverity('ret =\nA.m()', 'error')).not.toEqual([]);
    });
  });

  it.each(['try', 'try {} catch', 'try {} finally'])(
    '%s diagnoses a missing opening brace without dropping the following statements',
    (header) => {
      const { model, diagnostics } = parse(`${header}\nIgnored->Audit: keep\nB.go()\n}`);
      expect(diagnostics.filter((d) => d.severity === 'warning').map((d) => d.message)).toContain(
        'Expected `{` to open a block, got `Ignored`.'
      );
      expect(model.statements).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ kind: 'async', from: 'Ignored', to: 'Audit', label: 'keep' }),
          expect.objectContaining({ kind: 'sync', to: 'B', method: 'go' }),
        ])
      );
    }
  );

  it.each(['try', 'try {} catch', 'try {} finally'])(
    '%s keeps both recovered calls, and diagnostics on recoverable braces',
    (header) => {
      const body = `${header}\nIgnored\nB.go()\n}`;
      expect(bySeverity(body, 'warning')).toEqual([ZENUML_INCOMPLETE, ZENUML_UNEXPECTED_CLOSER]);
      expect(bySeverity(body, 'error')).toEqual([]);
      expect(parse(body).model.statements).toContainEqual(
        expect.objectContaining({ kind: 'sync', method: 'Ignored' })
      );
      expect(parse(body).model.statements).toContainEqual(
        expect.objectContaining({ kind: 'sync', to: 'B', method: 'go' })
      );
      expect(bySeverity(body + '\n}', 'error')).toContain(ZENUML_UNEXPECTED_CLOSER);
    }
  );

  // ZenUML rejects these too, so they stay errors.
  it.each(['if', 'if\nA.c()', '@Return', 'A->B: x\n@reply'])('%j stays an error', (body) => {
    expect(bySeverity(body, 'error')).not.toEqual([]);
  });
});

it('recovers the exact group color span and retains the group and following message', () => {
  for (const color of ['#12', '#F5F5o', '#abcde']) {
    const source = `group Backend ${color} {\n @Database DB as "Orders DB"\n A\n}\nA->DB: keep`;
    const { model, diagnostics } = parse(source);
    expect(model.groups[0]).toMatchObject({ label: 'Backend', participants: ['DB', 'A'] });
    expect(model.groups[0]?.color).toBeUndefined();
    expect(model.participants[0]).toMatchObject({ id: 'DB', label: 'Orders DB', kind: 'database' });
    expect(model.statements).toMatchObject([{ kind: 'async', from: 'A', to: 'DB', label: 'keep' }]);
    const warning = diagnostics.find((d) => d.code === 'ZENUML_INVALID_GROUP_COLOR');
    expect(warning).toBeDefined();
    const start = source.indexOf(color) + 'zenuml\n'.length;
    expect(warning?.range).toEqual({ start, end: start + color.length });
  }
});

it('recovers unsupported nested groups without consuming the following declarations or message', () => {
  const { model, diagnostics } = parse(`group Outer #abc {
 group Inner #def {
 A
 }
 B
}
A->B: Hello`);
  expect(diagnostics.map((d) => d.severity)).toEqual(['warning']);
  expect(model.groups.map((g) => [g.label, g.participants])).toEqual([['Inner', ['A']]]);
  expect(model.participants.map((p) => p.id)).toEqual(['A', 'B']);
  expect(model.statements).toMatchObject([{ kind: 'async', from: 'A', to: 'B', label: 'Hello' }]);
});
