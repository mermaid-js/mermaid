import { describe, expect, it } from 'vitest';
import { ZENUML_INCOMPLETE } from '../codes.ts';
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

    it('stays an error when more text follows the broken line', () => {
      expect(bySeverity('A ->\nB->C: x', 'error')).not.toEqual([]);
      expect(bySeverity('ret =\nA.m()', 'error')).not.toEqual([]);
    });
  });

  // ZenUML rejects these too, so they stay errors.
  it.each([
    'try',
    'try {} catch',
    'try {} finally',
    'if',
    'if\nA.c()',
    '@Return',
    'A->B: x\n@reply',
  ])('%j stays an error', (body) => {
    expect(bySeverity(body, 'error')).not.toEqual([]);
  });
});
