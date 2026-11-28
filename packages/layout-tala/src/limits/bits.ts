// Ported from Go 1.27.4 src/math/bits/bits.go: `bits.Len`, which d2
// d2layouts/d2talalayout/internal/limits/optimization.go (d2 411e9ce52) calls in `AddSort`.

const TWO_32 = 2 ** 32;

/**
 * Go's `bits.Len(uint(n))`: the number of bits needed to write `n`, 0 for 0. `n` is a
 * non-negative safe integer, so values up to 2^53 - 1 are exact.
 */
export function bitsLen(n: number): number {
  if (!Number.isSafeInteger(n) || n < 0) {
    throw new RangeError(`bits.Len takes a non-negative safe integer, got ${n}`);
  }
  if (n < TWO_32) return 32 - Math.clz32(n);
  return 64 - Math.clz32(Math.floor(n / TWO_32));
}
