// Ported from d2 d2layouts/d2talalayout/layout.go and result.go (d2 411e9ce52): the seed list
// (`normalizeSeeds`, `seedsFromData`), the order of results (`layoutScore.compare`) and the
// choice among them (`coordinateLocalSeeds` with `attemptSeeds` of seeds_nosched.go: one seed
// after another). Scoring a finished graph (`quality`, `evaluateSeedResult`) comes with #1479;
// until then the caller passes its own `score`.

import { InvariantError } from '../invariant/errors.ts';
import { WorkLimitError } from '../limits/work.ts';

/** Go's `DefaultOptions().Seeds`. */
export const DEFAULT_SEEDS: readonly number[] = [1, 2, 3];
/** Go's `maxSeeds`: the most distinct seeds of one layout. */
export const MAX_SEEDS = 16;
/** Go's `maxSeedEntries`: the most entries of a seed list, duplicates included. */
export const MAX_SEED_ENTRIES = MAX_SEEDS * 4;

/** The seeds to run, or why the configured list cannot be used. */
export type SeedList =
  | { readonly seeds: readonly number[]; readonly problem?: undefined }
  | { readonly seeds?: undefined; readonly problem: string };

/**
 * Go's `seedsFromData` and `normalizeSeeds` on the `tala.seeds` config value: a list of 1 to
 * 16 distinct integers, duplicates dropped in first-seen order. Go's seeds are int64; a config
 * number is exact only up to 2^53 - 1, so a seed is a safe integer.
 */
export function normalizeSeeds(raw: unknown): SeedList {
  if (!Array.isArray(raw)) return { problem: 'tala.seeds must be a list of integers' };
  if (raw.length === 0) return { problem: 'tala requires at least one seed' };
  if (raw.length > MAX_SEED_ENTRIES) {
    return { problem: `tala accepts at most ${MAX_SEED_ENTRIES} seed entries` };
  }
  const unique = new Set<number>();
  for (const [index, seed] of raw.entries()) {
    if (typeof seed !== 'number' || !Number.isSafeInteger(seed)) {
      return {
        problem: `invalid tala seed at index ${index} (${String(seed)}): must be an integer`,
      };
    }
    unique.add(seed);
    if (unique.size > MAX_SEEDS) {
      return { problem: `tala supports at most ${MAX_SEEDS} unique seeds` };
    }
  }
  return { seeds: [...unique] };
}

/** Go's `layoutScore`: a lower penalty is better, then a smaller area. */
export interface LayoutScore {
  readonly penalty: number;
  readonly area: number;
}

/** Go's `cmp.Compare` on two floats that are not NaN. */
const compareNumbers = (left: number, right: number): number => {
  if (left < right) return -1;
  return left > right ? 1 : 0;
};

function compareValid(leftValid: boolean, rightValid: boolean): number | undefined {
  if (leftValid && !rightValid) return -1;
  if (!leftValid && rightValid) return 1;
  return leftValid ? undefined : 0;
}

/**
 * Go's `layoutScore.compare`: negative when `score` is better than `other`. A penalty that is
 * not finite, or an area that is not finite or is negative, loses to one that is. The
 * comparison is exact: a tolerance would not be transitive.
 */
export function compareScores(score: LayoutScore, other: LayoutScore): number {
  const penalty =
    compareValid(Number.isFinite(score.penalty), Number.isFinite(other.penalty)) ??
    compareNumbers(score.penalty, other.penalty);
  if (penalty !== 0) return penalty;
  return (
    compareValid(
      Number.isFinite(score.area) && score.area >= 0,
      Number.isFinite(other.area) && other.area >= 0
    ) ?? compareNumbers(score.area, other.area)
  );
}

/** The result of the seed that won. */
export interface SeedResult<T> {
  readonly seed: number;
  readonly result: T;
  readonly score: LayoutScore;
}

/** An error that ends one seed's attempt but not the layout: TALA's own failures. */
const isAttemptFailure = (error: unknown): error is Error =>
  error instanceof WorkLimitError || error instanceof InvariantError;

/**
 * Go's `coordinateLocalSeeds`: runs every seed, one after another, and keeps the best result.
 * On an exact tie the later seed wins. A seed that fails with one of TALA's errors is left
 * out; when every seed fails, the first failure is thrown. Any other error is a bug and is
 * thrown at once.
 */
export function coordinateSeeds<T>(
  seeds: readonly number[],
  run: (seed: number) => T,
  score: (result: T) => LayoutScore
): SeedResult<T> {
  let best: SeedResult<T> | undefined;
  let firstFailure: Error | undefined;
  for (const seed of seeds) {
    try {
      const result = run(seed);
      const attempt = { seed, result, score: score(result) };
      // Seeds run in order, so an attempt that ties is the later one.
      if (best === undefined || compareScores(attempt.score, best.score) <= 0) best = attempt;
    } catch (error) {
      if (!isAttemptFailure(error)) throw error;
      firstFailure ??= error;
    }
  }
  if (best !== undefined) return best;
  throw firstFailure ?? new InvariantError('no TALA seed produced a layout');
}
