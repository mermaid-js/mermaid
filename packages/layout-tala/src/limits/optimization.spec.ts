// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/limits/optimization_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/limits/optimization_test.go (all four tests)
// and reuse_test.go (TestAddProductOverflowMatchesDivisionTest) (d2 411e9ce52).
//
// Go's guard counts in uint64; the port's limit and count are safe integers (2^53 - 1), so
// `math.MaxUint64` limits become `Number.MAX_SAFE_INTEGER` and the product test draws values
// a double holds exactly. `shuffleIndex` is private: the rejected-draw test reaches it through
// `shuffle`'s first draw. Not ported from reuse_test.go: TestReusedWorkGuardsMatchNewGuards and
// TestAcquiredWorkGuardsDoNotAllocate test Go's pooled guards, which the port does not have.
import { describe, expect, it } from 'vitest';
import { GoRand } from '../go-rand/index.ts';
import {
  MAX_OPTIMIZATION_WORK_UNITS,
  OptimizationResourceLimitError,
  OptimizationWorkGuard,
  shuffle,
} from './optimization.ts';
import { WorkLimitError } from './work.ts';

const MAX = Number.MAX_SAFE_INTEGER;
const MAX_UINT64 = 2n ** 64n - 1n;

describe('OptimizationWorkGuard', () => {
  it('rejects work past its limit and products that overflow (TestOptimizationWorkGuardRejectsArithmeticOverflow)', () => {
    let guard = new OptimizationWorkGuard('test', MAX);
    guard.add(MAX);
    expect(() => guard.step()).toThrow(OptimizationResourceLimitError);
    expect(guard.used).toBe(MAX);

    guard = new OptimizationWorkGuard('test', MAX);
    expect(() => guard.addProduct(MAX, 2)).toThrow(OptimizationResourceLimitError);
    expect(guard.used).toBe(0);
    // Past a uint64, as Go's `AddProduct(MaxUint64, 2)`: the overflow case.
    expect(() => guard.addProduct(2 ** 63, 2)).toThrow('work arithmetic overflow');
    expect(guard.used).toBe(0);
  });

  it('allows no work with a limit of zero (TestOptimizationWorkGuardTreatsZeroAsZeroWork)', () => {
    const guard = new OptimizationWorkGuard('test', 0);
    expect(() => guard.add(0)).not.toThrow();
    expect(() => guard.step()).toThrow(OptimizationResourceLimitError);
    expect(() => guard.step()).toThrow(WorkLimitError);
  });

  it('fails a product exactly when it passes the limit (TestAddProductOverflowMatchesDivisionTest)', () => {
    const rng = new GoRand(5);
    const values = [0, 1, 2, 3, 2 ** 32 - 1, 2 ** 32, MAX, Math.floor(MAX / 2), 2 ** 52, 2 ** 26];
    for (let i = 0; i < 500; i++) {
      values.push(Number(rng.uint64() >> BigInt(11 + rng.intn(53))));
    }
    for (const a of values) {
      for (const b of values.slice(0, 64)) {
        for (const [x, y] of [
          [a, b],
          [b, a],
        ] as const) {
          const product = BigInt(x) * BigInt(y);
          const guard = new OptimizationWorkGuard('Product', MAX);
          if (product > BigInt(MAX)) {
            // Go's overflow case is a product past a uint64; below it, the limit is passed.
            const message = product > MAX_UINT64 ? 'work arithmetic overflow' : 'exceeds limit';
            expect(() => guard.addProduct(x, y)).toThrow(message);
            expect(guard.used).toBe(0);
          } else {
            guard.addProduct(x, y);
            expect(BigInt(guard.used)).toBe(product);
          }
        }
      }
    }
  });
});

describe('shuffle', () => {
  it('draws what math/rand.Shuffle draws (TestOptimizationShuffleMatchesMathRand)', () => {
    for (const count of [0, 1, 2, 3, 10, 127, 1024]) {
      const want = Array.from({ length: count }, (_, i) => i);
      const got = [...want];
      const wantRand = new GoRand(991);
      const gotRand = new GoRand(991);
      wantRand.shuffle(want.length, (i, j) => {
        const t = want[i] as number;
        want[i] = want[j] as number;
        want[j] = t;
      });
      const guard = new OptimizationWorkGuard('test', MAX_OPTIMIZATION_WORK_UNITS);
      shuffle(got, gotRand, guard);
      expect(got, `count ${count}`).toEqual(want);
      expect(gotRand.int63(), `count ${count} random state`).toBe(wantRand.int63());
    }
  });

  it('charges a step for each rejected draw (TestOptimizationShuffleRetriesRejectedDraw)', () => {
    const n = 1_431_655_766;
    const threshold = ((2 ** 32 - n) >>> 0) % n;
    let seed = 0;
    let want = 0;
    let draws = 0;
    for (; seed < 100; seed++) {
      const random = new GoRand(seed);
      draws = 0;
      for (;;) {
        draws++;
        const product = BigInt(random.uint32()) * BigInt(n);
        if (Number(product & 0xffffffffn) >= threshold) {
          want = Number(product >> 32n);
          break;
        }
      }
      if (draws > 1) break;
    }
    expect(draws).toBeGreaterThan(1);

    // `shuffle`'s first draw is `shuffleIndex(random, n)` and swaps index n - 1 with it; a
    // guard of `draws` units then stops the second draw.
    const values: unknown[] = Array.from({ length: n });
    values[want] = 'drawn';
    const guard = new OptimizationWorkGuard('test', draws);
    expect(() => shuffle(values, new GoRand(seed), guard)).toThrow(OptimizationResourceLimitError);
    expect(values[n - 1]).toBe('drawn');
    expect(guard.used).toBe(draws);
  });
});
