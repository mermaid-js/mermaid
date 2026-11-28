// Ported from Go 1.27.4 src/math/mod.go (pure-Go `mod`) and the Round function of floor.go.
// cspell:ignore frexp ldexp rexp subnormals

import { fromWords, frexp, highWord, lowWord, ldexp } from './bits.ts';

/** Go's `math.Mod`: the floating-point remainder with the sign of `x`. */
export function mod(x: number, yIn: number): number {
  if (yIn === 0 || !Number.isFinite(x) || Number.isNaN(yIn)) {
    return NaN;
  }
  const y = Math.abs(yIn);
  const yf = frexp(y);
  let r = x < 0 ? -x : x;
  while (r >= y) {
    const rf = frexp(r);
    let rexp = rf.exp;
    if (rf.frac < yf.frac) {
      rexp = rexp - 1;
    }
    r = r - ldexp(y, rexp - yf.exp);
  }
  return x < 0 ? -r : r;
}

/** Go's `math.Round`: nearest integer, half away from zero. Not `Math.round`. */
export function round(x: number): number {
  let hi = highWord(x);
  let lo = lowWord(x);
  const e = (hi >>> 20) & 0x7ff;
  if (e < 1023) {
    // abs(x) < 1, including subnormals: +-0, or +-1 when abs(x) >= 0.5.
    hi = (hi & 0x80000000) >>> 0;
    lo = 0;
    if (e === 1022) {
      hi = (hi | 0x3ff00000) >>> 0;
    }
    return fromWords(hi, lo);
  }
  if (e < 1023 + 52) {
    // A fractional component exists: add half, then clear the fraction bits.
    const shift = e - 1023;
    let bits = (BigInt(hi) << 32n) | BigInt(lo);
    bits += (1n << 51n) >> BigInt(shift);
    bits &= ~(((1n << 52n) - 1n) >> BigInt(shift));
    bits &= 0xffffffffffffffffn;
    return fromWords(Number(bits >> 32n), Number(bits & 0xffffffffn));
  }
  return x;
}
