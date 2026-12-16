import { describe, expect, it } from 'vitest';
import { ZENUML_PARSE, ZENUML_INCOMPLETE, ZENUML_UNEXPECTED_CLOSER } from '../codes.ts';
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
      ['ret =', []],
      ['a = new', []],
      ['new', []],
      ['group', []],
      ['group A', []],
      ['@Actor', []],
      ['@Starter', []],
      ['<<x>>', []],
    ])('%j retains earlier participants but reports missing operands', (body, participants) => {
      expect(bySeverity(body, 'error')).toEqual([ZENUML_PARSE]);
      expect(parse(body).model.participants.map((p) => p.id)).toEqual(participants);
    });
    it.each([
      ['B.', ['B']],
      ['A->B.', ['A', 'B']],
      ['A as', ['A']],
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

    it.each(['B.\n', 'B.\r\n'])('%j still draws the preceding message', (line) => {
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
      expect(bySeverity('A ->\nB->C: x', 'error')).toEqual([ZENUML_PARSE]);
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
      const { model, diagnostics } = parse(`${header}\nIgnored->Audit: keep\nB.go()`);
      expect(diagnostics.filter((d) => d.severity === 'error').map((d) => d.message)).toContain(
        'Expected `{` to open a block, got `Ignored`.'
      );
      expect(model.statements).toMatchObject([
        { kind: 'fragment' },
        { kind: 'async', from: 'Ignored', to: 'Audit', label: 'keep' },
        { kind: 'sync', to: 'B', method: 'go' },
      ]);
    }
  );

  it.each([
    ['try', 'try'],
    ['try {} catch', 'catch'],
    ['try {} finally', 'finally'],
  ] as const)('%s uses an unpaired closing brace to recover its body', (header, branch) => {
    const body = `${header}\nIgnored\nB.go() {\n  C.step()\n}\n}\nD.after()`;
    const { model, ast, diagnostics } = parse(body);
    expect(diagnostics.map(({ code, severity }) => [code, severity])).toEqual([
      [ZENUML_PARSE, 'error'],
      [ZENUML_UNEXPECTED_CLOSER, 'warning'],
    ]);
    const [fragment, following] = model.statements;
    expect(model.statements).toHaveLength(2);
    expect(following).toMatchObject({ kind: 'sync', to: 'D', method: 'after' });
    if (fragment?.kind !== 'fragment') throw new Error('Expected a fragment');
    expect(fragment.sections.find(({ kind }) => kind === branch)?.statements).toMatchObject([
      { kind: 'sync', method: 'Ignored' },
      {
        kind: 'sync',
        to: 'B',
        method: 'go',
        statements: [{ kind: 'sync', from: 'B', to: 'C', method: 'step' }],
      },
    ]);
    const source = `zenuml\n${body}`;
    const close = source.lastIndexOf('}');
    expect(diagnostics.map(({ range }) => source.slice(range.start, range.end))).toEqual([
      'Ignored',
      '}',
    ]);
    expect(ast.children.find((node) => node.type === 'ZenumlFragment')?.range.end).toBe(close + 1);
    expect(ast.children.at(-1)?.range.start).toBe(source.indexOf('D.after'));
    expect(bySeverity(body + '\n}', 'error')).toEqual([ZENUML_PARSE, ZENUML_UNEXPECTED_CLOSER]);
    expect(bySeverity('}\n' + body, 'error')).toEqual([ZENUML_UNEXPECTED_CLOSER, ZENUML_PARSE]);
  });

  it('does not use a closing brace paired with a real nested opener', () => {
    const input = 'try\nB.go() {\n  C.step()\n}\nD.after()';
    const { model } = parse(input);
    expect(model.statements).toMatchObject([
      { kind: 'fragment', sections: [{ kind: 'try', statements: [] }] },
      { kind: 'sync', method: 'go', statements: [{ method: 'step' }] },
      { kind: 'sync', method: 'after' },
    ]);
    expect(bySeverity(input, 'warning')).toEqual([]);
    expect(bySeverity(input, 'error')).toEqual([ZENUML_PARSE]);
  });

  it('preserves preceding calls and rejects an incomplete assignment despite trailing whitespace', () => {
    const input = 'A->B: ok\nret =\n  \n';
    expect(bySeverity(input, 'error')).toEqual([ZENUML_PARSE]);
    expect(parse(input).model.statements[0]).toMatchObject({ kind: 'async', label: 'ok' });
  });
  it.each(['try\nA.go()\ncatch\nB.log()\n}', 'try\nA.send(})\nB.next()'])(
    'does not borrow a brace in %j',
    (input) => {
      const parsed = parse(input);
      expect(bySeverity(input, 'error')).toContain(ZENUML_PARSE);
      expect(parsed.model.statements[0]).toMatchObject({
        kind: 'fragment',
        sections: [{ kind: 'try', statements: [] }],
      });
      expect(parsed.model.statements[1]).toMatchObject({ kind: 'sync', to: 'A' });
    }
  );
  it('reports a single unclosed literal after unmatched guards', () => {
    const parsed = parse('if(\n'.repeat(50) + 'A.call("unclosed');
    expect(parsed.diagnostics.filter((d) => d.message.includes('Unclosed string'))).toHaveLength(1);
  });
  // ZenUML rejects these too, so they stay errors.
  it.each(['if', 'if\nA.c()', '@Return', '@return A->', 'A->B: x\n@reply'])(
    '%j stays an error',
    (body) => {
      expect(bySeverity(body, 'error')).not.toEqual([]);
    }
  );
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
