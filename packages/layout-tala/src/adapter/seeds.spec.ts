// #1466: the seed list and the choice among the seeds' results (layout.go, result.go).
import { describe, expect, it } from 'vitest';
import { InvariantError } from '../invariant/errors.ts';
import { WorkLimitError } from '../limits/work.ts';
import { compareScores, coordinateSeeds, normalizeSeeds } from './seeds.ts';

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

  it('does not hide a bug as a failed seed', () => {
    const run = (): number => {
      throw new TypeError('bug');
    };
    expect(() => coordinateSeeds([1, 2], run, scored({}))).toThrow(TypeError);
  });
});
