// Copyright 2009, 2010 The Go Authors. All rights reserved.
// Use of this source code is governed by a BSD-style license that can be found in the NOTICE file.

// Ported from Go 1.27.4 src/math/bits.go, frexp.go, ldexp.go, modf.go, copysign.go and
// signbit.go (the pure-Go paths, D774).
// cspell:ignore copysign Frexp frexp frombits ldexp Ldexp Modf modf signbit subnormals

const SHIFT = 20; // exponent position in the high word
const EXP_MASK = 0x7ff;
const BIAS = 1023;
const SIGN_BIT = 0x80000000;

// Scratch for reading and writing the bits of a float64. It is written before every read
// and never kept past a call, so it holds no state between calls.
const scratchF = new Float64Array(1);
const scratchU = new Uint32Array(scratchF.buffer);
const LITTLE = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
const HI = LITTLE ? 1 : 0;
const LO = LITTLE ? 0 : 1;

/** The high 32 bits of the IEEE 754 representation of `x`. */
export function highWord(x: number): number {
  scratchF[0] = x;
  return scratchU[HI] as number;
}

/** The low 32 bits of the IEEE 754 representation of `x`. */
export function lowWord(x: number): number {
  scratchF[0] = x;
  return scratchU[LO] as number;
}

/** The float64 with the given high and low words (Go's `Float64frombits`). */
export function fromWords(hi: number, lo: number): number {
  scratchU[HI] = hi;
  scratchU[LO] = lo;
  return scratchF[0] as number;
}

/** Go's `Float64bits`, as a bigint. */
export function float64bits(x: number): bigint {
  return (BigInt(highWord(x)) << 32n) | BigInt(lowWord(x));
}

/** Go's `Float64frombits`. */
export function float64frombits(bits: bigint): number {
  return fromWords(Number(bits >> 32n), Number(bits & 0xffffffffn));
}

export function signbit(x: number): boolean {
  return (highWord(x) & SIGN_BIT) !== 0;
}

export function copysign(f: number, sign: number): number {
  const hi = highWord(f);
  return fromWords(((hi & ~SIGN_BIT) | (highWord(sign) & SIGN_BIT)) >>> 0, lowWord(f));
}

export function isInf(x: number, sign: number): boolean {
  return (sign >= 0 && x === Infinity) || (sign <= 0 && x === -Infinity);
}

/** Go's `normalize`: scales a subnormal into the normal range. */
function normalize(x: number): { y: number; exp: number } {
  if (Math.abs(x) < 2.2250738585072014e-308) {
    return { y: x * 2 ** 52, exp: -52 };
  }
  return { y: x, exp: 0 };
}

/** Go's `Frexp`: `f = frac * 2**exp` with `0.5 <= |frac| < 1`. */
export function frexp(f: number): { frac: number; exp: number } {
  if (f === 0 || !Number.isFinite(f)) {
    return { frac: f, exp: 0 };
  }
  const n = normalize(f);
  const hi = highWord(n.y);
  const exp = n.exp + ((hi >>> SHIFT) & EXP_MASK) - BIAS + 1;
  const frac = fromWords(((hi & 0x800fffff) | ((BIAS - 1) << SHIFT)) >>> 0, lowWord(n.y));
  return { frac, exp };
}

/** Go's `Ldexp`: `frac * 2**exp`, with Go's handling of underflow and subnormals. */
export function ldexp(fracIn: number, expIn: number): number {
  if (fracIn === 0 || !Number.isFinite(fracIn)) {
    return fracIn;
  }
  const n = normalize(fracIn);
  const hi = highWord(n.y);
  let exp = expIn + n.exp + ((hi >>> SHIFT) & EXP_MASK) - BIAS;
  if (exp < -1075) {
    return copysign(0, n.y);
  }
  if (exp > 1023) {
    return n.y < 0 ? -Infinity : Infinity;
  }
  let m = 1;
  if (exp < -1022) {
    exp += 53;
    m = 1 / 2 ** 53;
  }
  return m * fromWords(((hi & 0x800fffff) | ((exp + BIAS) << SHIFT)) >>> 0, lowWord(n.y));
}

/** Go's `Modf`: the integer and fractional parts of `f`, both with the sign of `f`. */
export function modf(f: number): { integer: number; fractional: number } {
  const integer = Math.trunc(f);
  return { integer, fractional: copysign(f - integer, f) };
}
