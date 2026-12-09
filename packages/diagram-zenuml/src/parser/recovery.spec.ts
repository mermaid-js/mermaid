import { describe, expect, it } from 'vitest';
import { ZENUML_UNCLOSED_BLOCK, ZENUML_UNEXPECTED_CLOSER } from '../codes.ts';
import { parseZenuml } from './index.ts';

const RAW_TOKEN_PATTERN = /\b(IDENT|LBRACE|RBRACE|LPAREN|RPAREN|ASYNC_TEXT|RETURN_ARROW)\b/;

describe('parseZenuml — error recovery and diagnostics', () => {
  it('never throws on malformed input and reports human-friendly messages', () => {
    const broken = [
      '',
      'notzenuml',
      'zenuml\n  A ->',
      'zenuml\n  A.',
      'zenuml\n  a =',
      'zenuml\n  if (x) {',
      'zenuml\n  if (x',
      'zenuml\n  "unclosed',
      'zenuml\n  }',
      'zenuml\n  group G',
    ];
    for (const src of broken) {
      const res = parseZenuml(src);
      expect(
        res.diagnostics.length,
        `expected diagnostics for ${JSON.stringify(src)}`
      ).toBeGreaterThan(0);
      for (const d of res.diagnostics) {
        expect(d.message).not.toMatch(RAW_TOKEN_PATTERN);
        expect(d.range.start).toBeGreaterThanOrEqual(0);
        expect(d.range.end).toBeGreaterThanOrEqual(d.range.start);
      }
    }
  });

  it('recovers across multiple independent errors (N errors -> N diagnostics)', () => {
    const src = [
      'zenuml',
      '  A ->',
      '  Alice->Bob: valid line',
      '  B.',
      '  Bob->Alice: also valid',
      '  x =',
    ].join('\n');
    const res = parseZenuml(src);
    expect(res.diagnostics).toHaveLength(3);
    expect(res.model.statements).toHaveLength(2);
    expect(res.model.statements[0]).toMatchObject({ kind: 'async', label: 'valid line' });
    expect(res.model.statements[1]).toMatchObject({ kind: 'async', label: 'also valid' });
  });

  it('reports unclosed blocks and stray closing braces with specific codes', () => {
    const unclosed = parseZenuml('zenuml\n  A.run() {\n    B.step()');
    expect(unclosed.diagnostics.some((d) => d.code === ZENUML_UNCLOSED_BLOCK)).toBe(true);

    const stray = parseZenuml('zenuml\n  A->B: hi\n  }');
    expect(stray.diagnostics.some((d) => d.code === ZENUML_UNEXPECTED_CLOSER)).toBe(true);

    const unclosedAccDescr = parseZenuml('zenuml\n  accDescr {abc');
    expect(unclosedAccDescr.diagnostics.some((d) => d.code === ZENUML_UNCLOSED_BLOCK)).toBe(true);
    expect(unclosedAccDescr.model.accDescr).toBeUndefined();

    const colonWithBrace = parseZenuml('zenuml\n  accDescr: keeps { brace\n  A->B: hi');
    expect(colonWithBrace.diagnostics).toEqual([]);
    expect(colonWithBrace.model.accDescr).toBe('keeps { brace');
  });

  it('reports unclosed strings and unclosed parentheses without hanging', () => {
    const unclosedStr = parseZenuml('zenuml\n  "Alice -> Bob: hi');
    expect(unclosedStr.diagnostics.length).toBeGreaterThan(0);

    const unclosedParen = parseZenuml('zenuml\n  A.call(x, y\n  B->A: ok');
    expect(unclosedParen.diagnostics.length).toBeGreaterThan(0);
  });
});
