// Mermaid's own code, under the MIT License: see the NOTICE file.

import { describe, expect, it } from 'vitest';
import { GoPanic } from '../go-runtime/panic.ts';
import { BigIntSource } from './bigint-reference.ts';
import { GoRand } from './rand.ts';
import { RngSource } from './source.ts';

describe('GoRand', () => {
  it('counts the steps its source has taken, as the oracle counts them', () => {
    const r = new GoRand(123);
    expect(r.draws).toBe(0);
    r.intn(1000);
    r.float64();
    r.int63();
    expect(r.draws).toBe(3);
    // Perm(3) and Shuffle(3) step once for each swap they consider: i = 0, 1, 2 and i = 2, 1.
    r.perm(3);
    expect(r.draws).toBe(6);
    r.shuffle(3, () => undefined);
    expect(r.draws).toBe(8);
  });

  it('discards steps to reach a place in the stream', () => {
    const walked = new GoRand(123);
    for (let i = 0; i < 40; i++) walked.int63();
    const skipped = new GoRand(123);
    skipped.discard(40);
    expect(skipped.draws).toBe(40);
    expect(skipped.int63()).toBe(walked.int63());
  });

  it('gives one stream for one seed, from independent instances', () => {
    const a = new GoRand(123);
    const b = new GoRand(123);
    const first = Array.from({ length: 50 }, () => a.intn(1000));
    // `a` has moved on; `b` is untouched by it.
    expect(Array.from({ length: 50 }, () => b.intn(1000))).toEqual(first);
  });

  it('interleaves two generators without one disturbing the other', () => {
    const a = new GoRand(7);
    const b = new GoRand(8);
    const alone = new GoRand(7);
    const mixed = Array.from({ length: 100 }, () => {
      b.int63();
      return a.int31();
    });
    expect(mixed).toEqual(Array.from({ length: 100 }, () => alone.int31()));
  });

  it('takes a number or a bigint seed alike', () => {
    expect(new GoRand(42).int63()).toBe(new GoRand(42n).int63());
  });

  it('matches the BigInt reference source on a long stream', () => {
    for (const seed of [0n, 1n, -5n, 123n, 4397197029139916149n]) {
      const words = new GoRand(seed);
      const big = new BigIntSource(seed);
      for (let i = 0; i < 2000; i++) {
        expect(words.uint64()).toBe(big.uint64());
      }
    }
  });

  it('rejects an argument Go panics on', () => {
    const r = new GoRand(1);
    expect(() => r.intn(0)).toThrow(GoPanic);
    expect(() => r.int31n(-1)).toThrow(GoPanic);
    expect(() => r.int63n(0n)).toThrow(GoPanic);
    expect(() => r.shuffle(-1, () => undefined)).toThrow(GoPanic);
  });

  it('draws floats in [0, 1) and permutations of 0..n-1', () => {
    const r = new GoRand(99);
    for (let i = 0; i < 1000; i++) {
      const f = r.float64();
      expect(f >= 0 && f < 1).toBe(true);
    }
    expect(r.perm(40).sort((x, y) => x - y)).toEqual(Array.from({ length: 40 }, (_, i) => i));
  });

  it('rejects a number seed that is not a safe integer instead of rounding it', () => {
    expect(() => new GoRand(Number(4397197029139916149n))).toThrow(RangeError);
    expect(() => new GoRand(2 ** 53)).toThrow(RangeError);
    expect(() => new GoRand(1.5)).toThrow(RangeError);
    expect(() => new GoRand(Number.NaN)).toThrow(RangeError);
    expect(() => new GoRand(Number.MAX_SAFE_INTEGER)).not.toThrow();
    expect(() => new GoRand(4397197029139916149n)).not.toThrow();
    expect(() => new RngSource(1).seed(2 ** 60)).toThrow(RangeError);
  });

  it('rejects an intn bound that is not a safe integer', () => {
    const r = new GoRand(1);
    expect(() => r.intn(2 ** 53)).toThrow(RangeError);
    expect(() => r.intn(2.5)).toThrow(RangeError);
    expect(() => r.intn(Number.NaN)).toThrow(RangeError);
    expect(() => r.intn(Number.MAX_SAFE_INTEGER)).not.toThrow();
  });
});
