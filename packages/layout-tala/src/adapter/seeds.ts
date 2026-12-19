// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/layout.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/layout.go and result.go (d2 411e9ce52): the seed list
// (`normalizeSeeds`, `seedsFromData`), the order of results (`layoutScore.compare`) and the
// choice among them (`coordinateLocalSeeds` with `attemptSeeds` of seeds_nosched.go: one seed
// after another). What runs for each seed and what follows the choice is in select.ts.

import { InvariantError } from '../invariant/errors.ts';
import { RenderWorkBudgetError } from '../limits/work.ts';
import { compareScores } from '../quality/score.ts';
import type { Score } from '../quality/score.ts';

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

/**
 * Go's `layoutScore`, the order of completed attempts: a lower penalty is better, then a
 * smaller area. Its `compare` is `compareScores` of quality/score.ts, which is the same
 * function in Go too (`layoutScore.compare` and `quality.Score.Compare`).
 */
export type LayoutScore = Score;

/** Go's `coordinateLocalSeeds` result: the seed that won, with what its run gave. */
export interface SeedChoice<T> {
  readonly seed: number;
  readonly result: T;
  readonly score: LayoutScore;
}

/**
 * An error that ends one attempt but not the layout. Go's `runLocalSeed` takes every error and
 * every panic as a failed seed, and so does the port: TALA's error classes, the plain `Error`
 * that stands for a `fmt.Errorf`, and `GoPanic`, which the port throws where Go panics.
 *
 * What is left are the errors the JavaScript runtime throws for a mistake in the port's own
 * code (`TypeError`, `RangeError`, `ReferenceError`). Those are not a failed seed: they stop
 * the layout, and the engine draws with `layered` and warns `TALA_FAILED`, so that a bug in one
 * seed of three does not show only as a slightly different drawing (D786).
 */
export const isAttemptFailure = (error: unknown): error is Error =>
  error instanceof Error &&
  !(
    error instanceof RenderWorkBudgetError ||
    error instanceof TypeError ||
    error instanceof RangeError ||
    error instanceof ReferenceError
  );

/**
 * Go's `coordinateLocalSeeds`: runs every seed, one after another, and keeps the best result.
 * On an exact tie the later seed wins. A seed that fails as Go's can (`isAttemptFailure`) is
 * left out; when every seed fails, the first failure is thrown. Any other error is a bug and is
 * thrown at once.
 */
export function coordinateSeeds<T>(
  seeds: readonly number[],
  run: (seed: number) => T,
  score: (result: T) => LayoutScore
): SeedChoice<T> {
  let best: SeedChoice<T> | undefined;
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
