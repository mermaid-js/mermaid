// cspell:words betax wardleyx
import { describe, expect, it } from 'vitest';
import { detectWardley } from './detect.ts';
import { parseWardley } from './parser.ts';

/**
 * One-line probes of the wardley parser's surface (#489, D946): detection as
 * `/^\s*wardley(?:-beta)?(?![\w-])/i` and what the parse returns. The multi-line behaviour (model,
 * AST, symbols, messages, recovery, the probe) is checked on corpus files in
 * `packages/conformance/src/wardley/` (`parser.spec.ts`, `recovery.spec.ts`, `parity.spec.ts`).
 */
const errors = (src: string) => parseWardley(src).diagnostics.filter((d) => d.severity === 'error');

describe('wardley detection', () => {
  it('detects bare `wardley` and `wardley-beta` case-insensitively with word boundaries (D946)', () => {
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
    const bare = parseWardley('wardley\ncomponent wardley [0.5, 0.5]\n');
    const beta = parseWardley('wardley-beta\ncomponent wardley [0.5, 0.5]\n');
    expect(bare.diagnostics).toEqual([]);
    expect(bare.model).toEqual(beta.model);
  });
});

describe('wardley parse', () => {
  it('keeps the tokens on request', () => {
    expect(parseWardley('wardley-beta', { keepTokens: true }).tokens?.length).toBeGreaterThan(0);
    expect(parseWardley('wardley-beta').tokens).toBeUndefined();
  });
});
