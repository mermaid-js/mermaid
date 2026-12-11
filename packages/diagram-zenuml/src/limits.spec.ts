import { describe, expect, it } from 'vitest';
import type { DiagramParseContext } from '@mermaid-js/core';
import {
  checkSource,
  isLimitCode,
  LIMIT_CODES,
  LimitError,
  resolveLimits,
  type Limits,
} from '@mermaid-js/core/limits';
import { preprocess } from '@mermaid-js/core/preprocess';
import { ZENUML_INVALID_WIDTH } from './codes.ts';
import type { ZenumlStatement } from './model.ts';
import { zenuml } from './plugin.ts';

const parseWithLimits = (text: string, limits?: Partial<Limits>) =>
  zenuml.parse(text, {
    preprocessed: preprocess(text),
    ...(limits ? { limits: resolveLimits(undefined, limits) } : {}),
  } as unknown as DiagramParseContext);

const limitCodes = (text: string, limits?: Partial<Limits>): string[] => {
  const errors = parseWithLimits(text, limits).diagnostics.filter((d) => d.severity === 'error');
  expect(errors.filter((d) => !isLimitCode(d.code))).toEqual([]);
  return errors.map((d) => d.code);
};

const countMessages = (list: readonly ZenumlStatement[]): number =>
  list.reduce((n, s) => {
    switch (s.kind) {
      case 'sync':
      case 'create':
        return n + 1 + countMessages(s.statements);
      case 'async':
      case 'return':
        return n + 1;
      case 'fragment':
        return n + s.sections.reduce((m, sec) => m + countMessages(sec.statements), 0);
      case 'ref':
      case 'divider':
      default:
        return n;
    }
  }, 0);

const SAMPLE =
  'zenuml\n' + Array.from({ length: 6 }, (_, i) => `  P${i}->P${i + 1}: msg${i}`).join('\n');

describe('zenuml limits (R-SEC-5)', () => {
  it('enforces maxNodes across a sweep around the exact participant count', () => {
    const { model } = parseWithLimits(SAMPLE);
    expect(model.participants.length).toBe(7);
    for (let cap = 0; cap <= 9; cap++) {
      expect(limitCodes(SAMPLE, { maxNodes: cap }), `maxNodes: ${cap}`).toEqual(
        cap < 7 ? [LIMIT_CODES.maxNodes] : []
      );
    }
  });

  it('enforces maxEdges across a sweep around the exact message count', () => {
    const { model } = parseWithLimits(SAMPLE);
    expect(countMessages(model.statements)).toBe(6);
    for (let cap = 0; cap <= 8; cap++) {
      expect(limitCodes(SAMPLE, { maxEdges: cap }), `maxEdges: ${cap}`).toEqual(
        cap < 6 ? [LIMIT_CODES.maxEdges] : []
      );
    }
  });

  it('enforces maxDepth on nested calls and fragments', () => {
    const nested = `zenuml
      A.m1() {
        B.m2() {
          if(x) {
            C.m3()
          }
        }
      }`;
    expect(limitCodes(nested, { maxDepth: 2 })).toEqual([LIMIT_CODES.maxDepth]);
    expect(limitCodes(nested, { maxDepth: 4 })).toEqual([]);
  });

  it('enforces maxSourceLength via core source limit guard', () => {
    const limits = resolveLimits(undefined, { maxSourceLength: 20 });
    expect(() => checkSource(SAMPLE, limits)).toThrow(LimitError);
    expect(() => checkSource('zenuml\nA->B: hi', limits)).not.toThrow();
  });

  it('bounds explicit participant widths and ignores non-finite or excessive values', () => {
    const ok = parseWithLimits('zenuml\n  A 180\n  A.go()');
    expect(ok.diagnostics).toEqual([]);
    expect(ok.model.participants[0]?.width).toBe(180);

    for (const bad of ['0', '1000000000', '9'.repeat(400)]) {
      const res = parseWithLimits(`zenuml\n  A ${bad}\n  A.go()`);
      expect(res.model.participants[0]?.width, bad).toBeUndefined();
      expect(
        res.diagnostics.filter((d) => d.code === ZENUML_INVALID_WIDTH && d.severity === 'warning'),
        bad
      ).toHaveLength(1);
    }
  });
});
