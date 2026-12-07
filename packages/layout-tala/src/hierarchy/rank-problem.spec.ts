// Mermaid's own code, under the MIT License: see the NOTICE file.

// The safe-integer bound of the checked arithmetic of rank-problem.ts (D778). Go's
// `checkedSubInt64`, `checkedAddInt64` and `checkedMulInt64` (rank.go) test against the int64
// range and Go's hierarchy tests reach none of their overflow paths; the port's bound is
// 2^53 - 1, and these are its only assertions.
import { describe, expect, it } from 'vitest';
import { checkedAdd, checkedMul, checkedSub } from './rank-problem.ts';

const MAX = Number.MAX_SAFE_INTEGER;

describe('the checked rank arithmetic', () => {
  it('is exact up to the safe-integer bound', () => {
    expect(checkedAdd(MAX - 1, 1, 'x')).toBe(MAX);
    expect(checkedSub(-MAX + 1, 1, 'x')).toBe(-MAX);
    expect(checkedMul(MAX, 1, 'x')).toBe(MAX);
    expect(checkedMul(0, MAX, 'x')).toBe(0);
  });

  it('throws Go\'s "<what> overflow" past it', () => {
    expect(() => checkedAdd(MAX, 1, 'objective')).toThrow('objective overflow');
    expect(() => checkedSub(-MAX, 1, 'edge span')).toThrow('edge span overflow');
    expect(() => checkedMul(MAX, 2, 'dual value')).toThrow('dual value overflow');
  });
});
