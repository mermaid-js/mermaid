// Mermaid's own code, under the MIT License: see the NOTICE file.

import { describe, expect, it } from 'vitest';
import { BigIntSource } from './bigint-reference.ts';
import { GoRand } from './rand.ts';

const DRAWS = 1_000_000;

/** The best of three timings of `run`, in milliseconds, to shed scheduler noise. */
function best(run: () => number): { ms: number; sum: number } {
  let ms = Infinity;
  let sum = 0;
  for (let rep = 0; rep < 3; rep++) {
    const start = performance.now();
    sum = run();
    ms = Math.min(ms, performance.now() - start);
  }
  return { ms, sum };
}

// Why the source keeps its state as pairs of uint32 words and not as BigInt (see README.md).
// Measured: Intn is about 3.7 times faster with words; Int63, which must make a BigInt either
// way, is about 1.3 times slower. TALA draws Intn, Perm, Shuffle and Float64, never Int63.
describe('the paired-word source against a BigInt one', () => {
  it('draws Intn at least twice as fast, with the same values', () => {
    const words = best(() => {
      const r = new GoRand(1);
      let h = 0;
      for (let i = 0; i < DRAWS; i++) {
        h = (h + r.intn(1000)) | 0;
      }
      return h;
    });
    const big = best(() => {
      const s = new BigIntSource(1n);
      let h = 0;
      for (let i = 0; i < DRAWS; i++) {
        // Int31n(1000) for a bound that is not a power of two, rejection included.
        let v = Number(s.int63() >> 32n);
        while (v > 2147483647 - (2147483648 % 1000)) {
          v = Number(s.int63() >> 32n);
        }
        h = (h + (v % 1000)) | 0;
      }
      return h;
    });
    expect(words.sum).toBe(big.sum);
    expect(big.ms / words.ms).toBeGreaterThan(2);
  });
});
