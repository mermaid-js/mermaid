// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout), Copyright 2022 Terrastruct Inc.

// #1466, #1479: the seed list and the choice among the seeds' results (layout.go, result.go;
// Go's TestScoreCompare and the selection cases of seed_selection_test.go).
import { describe, expect, it } from 'vitest';
import { GoPanic } from '../go-runtime/panic.ts';
import { InvariantError } from '../invariant/errors.ts';
import { RenderWorkBudgetError, WorkLimitError } from '../limits/work.ts';
import { NilDereferenceError, QualityError } from '../quality/errors.ts';
import { compareScores } from '../quality/score.ts';
import { coordinateSeeds, normalizeSeeds } from './seeds.ts';

describe('normalizeSeeds', () => {
  it('drops duplicates in first-seen order', () => {
    expect(normalizeSeeds([3, 1, 3, 2, 1])).toEqual({ seeds: [3, 1, 2] });
    expect(normalizeSeeds([0, -7])).toEqual({ seeds: [0, -7] });
  });

  it('takes 16 distinct seeds, written up to 64 times', () => {
    const sixteen = Array.from({ length: 16 }, (_, i) => i);
    expect(normalizeSeeds(sixteen).seeds).toEqual(sixteen);
    expect(normalizeSeeds([...sixteen, ...sixteen, ...sixteen, ...sixteen]).seeds).toEqual(sixteen);
  });

  it.each([
    ['an empty list', [], /at least one seed/],
    ['17 distinct seeds', Array.from({ length: 17 }, (_, i) => i), /at most 16 unique seeds/],
    ['65 entries', Array.from({ length: 65 }, () => 1), /at most 64 seed entries/],
    ['a fraction', [1, 1.5], /index 1 \(1\.5\): must be an integer/],
    ['a string', ['1'], /must be an integer/],
    ['a number too large to be exact', [2 ** 53], /must be an integer/],
    ['NaN', [Number.NaN], /must be an integer/],
    ['something that is not a list', { 0: 1 }, /must be a list/],
  ])('refuses %s', (_name, raw, problem) => {
    expect(normalizeSeeds(raw).problem).toMatch(problem);
  });
});

describe('compareScores', () => {
  it('orders by penalty, then by area, exactly', () => {
    expect(compareScores({ penalty: 1, area: 9 }, { penalty: 2, area: 1 })).toBe(-1);
    expect(compareScores({ penalty: 2, area: 1 }, { penalty: 2, area: 3 })).toBe(-1);
    expect(compareScores({ penalty: 2, area: 3 }, { penalty: 2, area: 3 })).toBe(0);
    expect(compareScores({ penalty: 1 + 1e-12, area: 0 }, { penalty: 1, area: 9 })).toBe(1);
  });

  it('puts a score that is not finite, or a negative area, last', () => {
    expect(compareScores({ penalty: Infinity, area: 1 }, { penalty: 5, area: 1 })).toBe(1);
    expect(compareScores({ penalty: Number.NaN, area: 1 }, { penalty: Infinity, area: 2 })).toBe(
      -1
    );
    expect(compareScores({ penalty: 1, area: -1 }, { penalty: 1, area: 100 })).toBe(1);
    expect(compareScores({ penalty: 1, area: Number.NaN }, { penalty: 1, area: -3 })).toBe(0);
  });
});

describe('coordinateSeeds', () => {
  const scored = (penalties: Record<number, number>) => (seed: number) => ({
    penalty: penalties[seed] ?? 0,
    area: 1,
  });

  it('keeps the best result', () => {
    const best = coordinateSeeds([1, 2, 3], (seed) => seed, scored({ 1: 5, 2: 1, 3: 4 }));
    expect(best).toMatchObject({ seed: 2, result: 2 });
  });

  it('gives an exact tie to the later seed', () => {
    expect(coordinateSeeds([1, 2, 3], (seed) => seed, scored({})).seed).toBe(3);
    expect(coordinateSeeds([3, 1], (seed) => seed, scored({})).seed).toBe(1);
  });

  it('runs every seed once, in order', () => {
    const ran: number[] = [];
    coordinateSeeds([5, 3, 8], (seed) => ran.push(seed), scored({}));
    expect(ran).toEqual([5, 3, 8]);
  });

  it('leaves a seed that fails out, and still chooses among the rest', () => {
    const run = (seed: number): number => {
      if (seed === 2) throw new WorkLimitError('Stage', 10);
      return seed;
    };
    expect(coordinateSeeds([1, 2], run, scored({})).seed).toBe(1);
  });

  it('throws the first failure when every seed fails', () => {
    const run = (seed: number): number => {
      throw seed === 1 ? new WorkLimitError('Stage', 10) : new InvariantError('later');
    };
    expect(() => coordinateSeeds([1, 2], run, scored({}))).toThrow(WorkLimitError);
  });

  it('leaves out a seed that fails as Go reports it: an error, a panic, a nil read', () => {
    const run = (seed: number): number => {
      if (seed === 1) throw new QualityError('cannot evaluate');
      if (seed === 3) throw new NilDereferenceError('nil corner');
      if (seed === 4) throw new GoPanic('invalid argument to Intn');
      if (seed === 5) throw new Error('missed initializing node n19');
      return seed;
    };
    expect(coordinateSeeds([1, 2, 3, 4, 5], run, scored({})).seed).toBe(2);
  });

  it('throws the first panic when every seed panics', () => {
    const run = (seed: number): number => {
      throw new GoPanic(`seed ${seed}`);
    };
    expect(() => coordinateSeeds([1, 2], run, scored({}))).toThrow(new GoPanic('seed 1'));
  });

  it('gives a tie to the later seed in the list, whatever the seeds are', () => {
    // Go compares the attempt's index, not the seed's value.
    expect(coordinateSeeds([9, 4, 7], (seed) => seed, scored({ 9: 2, 4: 1, 7: 1 })).seed).toBe(7);
    expect(coordinateSeeds([7, 4, 9], (seed) => seed, scored({ 9: 2, 4: 1, 7: 1 })).seed).toBe(4);
  });

  it('does not let a later, worse seed replace the best', () => {
    const best = coordinateSeeds(
      [1, 2, 3],
      (seed) => seed,
      (seed) => ({
        penalty: 1,
        area: seed === 2 ? 10 : 20,
      })
    );
    expect(best.seed).toBe(2);
  });

  // Go's TestSeedSelectionAcrossCompletionOrders. Go runs the three attempts in every order of
  // completion; the port runs seeds one after another, so there is one order.
  it.each([
    {
      name: 'near penalties',
      // Neighbours are within the tolerance Go once had; the first and the last are not.
      scores: [
        { penalty: 1 - 1 / 115, area: 300 },
        { penalty: 1 - 1 / 116, area: 200 },
        { penalty: 1 - 1 / 117, area: 100 },
      ],
      want: 0,
    },
    {
      name: 'adjacent floating point penalties',
      scores: [
        { penalty: 1 + Number.EPSILON, area: 1 },
        { penalty: 1, area: 300 },
        { penalty: 2, area: 1 },
      ],
      want: 1,
    },
    {
      name: 'area breaks exact penalty ties',
      scores: [
        { penalty: 1, area: 300 },
        { penalty: 1, area: 100 },
        { penalty: 1, area: 200 },
      ],
      want: 1,
    },
    {
      name: 'later seed breaks exact score ties',
      scores: [
        { penalty: 1, area: 100 },
        { penalty: 1, area: 100 },
        { penalty: 1, area: 100 },
      ],
      want: 2,
    },
  ])('selects as Go does: $name', ({ scores, want }) => {
    const best = coordinateSeeds(
      [1, 2, 3],
      (seed) => seed - 1,
      (index) => scores[index] as (typeof scores)[number]
    );
    expect(best.result).toBe(want);
  });

  it('does not hide a bug as a failed seed: it stops at once', () => {
    const ran: number[] = [];
    const run = (seed: number): number => {
      ran.push(seed);
      if (seed === 1) throw new TypeError('bug');
      return seed;
    };
    expect(() => coordinateSeeds([1, 2], run, scored({}))).toThrow(TypeError);
    expect(ran).toEqual([1]);
    for (const bug of [new RangeError('bug'), new ReferenceError('bug')]) {
      const fail = (): number => {
        throw bug;
      };
      expect(() => coordinateSeeds([1, 2], fail, scored({}))).toThrow(bug);
    }
  });

  it('aborts immediately when the render work budget is exhausted (D851)', () => {
    const ran: number[] = [];
    const run = (seed: number): number => {
      ran.push(seed);
      if (seed === 2) throw new RenderWorkBudgetError(500);
      return seed;
    };
    expect(() => coordinateSeeds([1, 2, 3], run, scored({}))).toThrow(RenderWorkBudgetError);
    // Seed 3 is never started, and seed 1's result is not returned silently.
    expect(ran).toEqual([1, 2]);
  });
});
