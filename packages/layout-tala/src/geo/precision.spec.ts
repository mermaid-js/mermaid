// Mermaid's own code, under the MIT License: see the NOTICE file.

// d2's lib/geo tests use PrecisionCompare only inside vector tests; these cover the functions
// themselves (lib/geo/math.go, d2 411e9ce52).
import { describe, expect, it } from 'vitest';
import { PRECISION, precisionCompare, truncateDecimals } from './precision.ts';

describe('precisionCompare', () => {
  it('treats values closer than e as equal', () => {
    expect(precisionCompare(1, 1 + PRECISION / 2, PRECISION)).toBe(0);
    expect(precisionCompare(1, 1 + 2 * PRECISION, PRECISION)).toBe(-1);
    expect(precisionCompare(2, 1, PRECISION)).toBe(1);
    expect(precisionCompare(1, 2, PRECISION)).toBe(-1);
  });
  it('compares NaN above', () => {
    expect(precisionCompare(NaN, 0, PRECISION)).toBe(1);
  });
});

describe('truncateDecimals', () => {
  it('keeps three digits, truncating toward zero', () => {
    expect(truncateDecimals(0.12399)).toBe(0.123);
    expect(truncateDecimals(-0.12399)).toBe(-0.123);
    // Go's int() has no -0: a value just below 0 gives +0.
    expect(Object.is(truncateDecimals(-0.0004), 0)).toBe(true);
    expect(truncateDecimals(5)).toBe(5);
  });
});
