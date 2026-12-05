// Mermaid's own code, under the MIT License: see the NOTICE file.

// Specs for `bitsLen`, the port of Go's `math/bits.Len` (Go 1.27.4 src/math/bits/bits.go) that
// d2 d2layouts/d2talalayout/internal/limits/optimization.go calls in `AddSort`. Expected values
// are Go's `bits.Len(uint(n))`.
import { describe, expect, it } from 'vitest';
import { bitsLen } from './math-bits.ts';

describe('bitsLen', () => {
  it.each([
    [0, 0],
    [1, 1],
    [2, 2],
    [3, 2],
    [255, 8],
    [256, 9],
    [2 ** 31 - 1, 31],
    [2 ** 31, 32],
    [2 ** 32 - 1, 32],
    [2 ** 32, 33],
    [2 ** 32 + 1, 33],
    [2 ** 52, 53],
    [2 ** 53 - 1, 53],
  ])('bits.Len(%d) is %d', (n, want) => {
    expect(bitsLen(n)).toBe(want);
  });

  it('refuses what is not a non-negative safe integer', () => {
    expect(() => bitsLen(-1)).toThrow(RangeError);
    expect(() => bitsLen(0.5)).toThrow(RangeError);
    expect(() => bitsLen(2 ** 53)).toThrow(RangeError);
  });
});
