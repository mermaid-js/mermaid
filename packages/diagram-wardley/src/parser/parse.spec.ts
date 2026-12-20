// cspell:words betax wardleyx
import { describe, expect, it } from 'vitest';
import { detectWardley } from './detect.ts';
import { parseWardley } from './parser.ts';

/**
 * One-line probes of the wardley parser's surface (#489, D946): detection as
 * `/^\s*wardley(?:-beta|(?![\w-]))/i` and what the parse returns. The multi-line behaviour (model,
 * AST, symbols, messages, recovery, the probe) is checked on corpus files in
 * `packages/conformance/src/wardley/` (`parser.spec.ts`, `recovery.spec.ts`, `parity.spec.ts`).
 */
const errors = (src: string) => parseWardley(src).diagnostics.filter((d) => d.severity === 'error');

describe('wardley detection', () => {
  it('detects bare `wardley` with a word/hyphen boundary and `wardley-beta` as in v12, case-insensitively (D946)', () => {
    expect(detectWardley('wardley')).toBe(true);
    expect(detectWardley('  Wardley')).toBe(true);
    expect(detectWardley('wardley-beta')).toBe(true);
    expect(detectWardley('  Wardley-Beta')).toBe(true);
    expect(detectWardley('%% c\nwardley')).toBe(true);
    expect(detectWardley('%% c\nwardley-beta')).toBe(true);
    expect(detectWardley('wardleyx')).toBe(false);
    expect(detectWardley('wardley-betax')).toBe(true);
    expect(detectWardley('wardley-bet')).toBe(false);
    expect(detectWardley('flowchart')).toBe(false);
  });

  it('is rejected by the parser where the grammar disagrees', () => {
    expect(errors('Wardley')).toHaveLength(1);
    expect(errors('Wardley-Beta')).toHaveLength(1);
    expect(errors('wardley-betax')).toHaveLength(1);
    expect(errors('wardley')).toEqual([]);
    expect(errors('wardley-beta')).toEqual([]);
  });

  it('parses bare `wardley` identically to `wardley-beta` and keeps `wardley` valid as a name (D946)', () => {
    const body = [
      'component wardley [0.5, 0.5]',
      'component wardley map [0.6, 0.4]',
      'component wardley&Co [0.7, 0.3]',
      'component wardley(v2) [0.8, 0.2]',
      'component Tea [0.4, 0.6]',
      'wardley map -> Tea',
      '',
    ].join('\n');
    const bare = parseWardley(`wardley\n${body}`);
    const beta = parseWardley(`wardley-beta\n${body}`);
    expect(bare.diagnostics).toEqual([]);
    expect(bare.model).toEqual(beta.model);
    expect(errors('wardley\nwardley-beta\n')).toHaveLength(1);
    expect(errors('wardley-beta\nwardley-beta\n')).toHaveLength(1);
  });
});

describe('wardley parse', () => {
  it('keeps the tokens on request', () => {
    expect(parseWardley('wardley-beta', { keepTokens: true }).tokens?.length).toBeGreaterThan(0);
    expect(parseWardley('wardley-beta').tokens).toBeUndefined();
  });

  it('reports unclosed quotes and pipelines without line numbers and links where the pipeline stops (D947)', () => {
    const quote = errors('wardley-beta\ncomponent "Open [0.5, 0.5]')[0];
    expect(quote?.code).toBe('UNCLOSED_STRING');
    expect(quote?.message).toBe(
      'Unclosed quote: the `"` has no closing `"`. Add `"` after the text.'
    );
    const eofSrc =
      'wardley-beta\ncomponent Kettle [0.5, 0.5]\npipeline Kettle {\n  component A [0.2]';
    const eof = errors(eofSrc)[0];
    expect(eof?.code).toBe('UNCLOSED_PIPELINE');
    expect(eof?.message).toBe(
      'Unclosed pipeline: the `{` of `pipeline Kettle` has no `}`. Add a line with `}` after its components.'
    );
    expect(eof?.related).toEqual([
      { message: 'The text ends here.', range: { start: eofSrc.length, end: eofSrc.length } },
    ]);
    const nextSrc =
      'wardley-beta\ncomponent Kettle [0.5, 0.5]\npipeline Kettle {\n  component A [0.2]\nnote "hi" [0.1, 0.1]';
    const next = errors(nextSrc)[0];
    expect(next?.related).toEqual([
      {
        message: 'The next statement starts here.',
        range: { start: nextSrc.indexOf('note'), end: nextSrc.indexOf('note') + 4 },
      },
    ]);
  });
});
