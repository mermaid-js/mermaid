// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/limits/optimization.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/limits/optimization.go (d2 411e9ce52): the
// optimization work guard and the guarded `Shuffle`.
//
// Go's guard polls its context at a stride of 64 units; the port has no context, so the stride,
// `blockEnd`, `Check` and `Finish` only decide when Go polls and are gone. What stays is what
// Go charges and when it fails. Go's pooled guards (`AcquireOptimizationWorkGuard`, `Release`)
// are plain `new OptimizationWorkGuard(…)`.
// cspell:ignore Lemire's

import type { GoRand } from '../go-rand/index.ts';
import { bitsLen, mulHigh32 } from '../go-math/math-bits.ts';
import type { RenderWorkBudget } from './work.ts';
import { WorkLimitError } from './work.ts';
import { swap } from '../go-sort/pdqsort.ts';

/** Go's `limits.MaxOptimizationWorkUnits`: one hierarchy or placement optimization. */
export const MAX_OPTIMIZATION_WORK_UNITS = 250_000_000;

const MAX_UINT64 = 2n ** 64n - 1n;

/**
 * Go's `ErrOptimizationResourceLimit`, wrapped as Go wraps it. It is a `WorkLimitError`, so the
 * plugin's fallback to `layered` treats it as any other work limit. `overflow` is Go's "work
 * arithmetic overflow" case.
 */
export class OptimizationResourceLimitError extends WorkLimitError {
  constructor(location: string, limit: number, overflow = false) {
    super(location, limit);
    this.name = 'OptimizationResourceLimitError';
    this.message = overflow
      ? `TALA optimization resource limit exceeded: ${location} work arithmetic overflow`
      : `TALA optimization resource limit exceeded: TALA ${location} work exceeds limit ${limit}`;
  }
}

/**
 * Go's `limits.OptimizationWorkGuard`. Unlike `WorkGuard`, a charge that does not fit leaves
 * `used` where it was. Every limit TALA uses is far below 2^53, so the count is a number.
 */
export class OptimizationWorkGuard {
  private count = 0;
  private readonly ceiling: number;
  readonly location: string;
  private readonly renderBudget: RenderWorkBudget | undefined;

  /** Go's `NewOptimizationWorkGuard` (and `Init`). A limit of 0 allows no work. */
  constructor(location: string, limit: number, renderBudget?: RenderWorkBudget) {
    if (!Number.isSafeInteger(limit) || limit < 0) {
      throw new RangeError(`TALA ${location} work limit must be an integer from 0 to 2^53 - 1`);
    }
    this.location = location;
    this.ceiling = limit;
    this.renderBudget = renderBudget;
  }

  /** Go's `Step`: charges one unit. */
  step(): void {
    this.add(1);
  }

  /** Go's `Add` and `addSlow`: charges `amount` units; 0 charges nothing. */
  add(amount: number): void {
    if (amount === 0) return;
    if (!Number.isSafeInteger(amount) || amount < 0) {
      throw new OptimizationResourceLimitError(this.location, this.ceiling, true);
    }
    const next = this.count + amount;
    if (next > this.ceiling) {
      throw new OptimizationResourceLimitError(this.location, this.ceiling);
    }
    this.count = next;
    this.renderBudget?.charge(amount);
  }

  /** Go's `AddProduct`: charges `a * b`, failing when the product does not fit a uint64. */
  addProduct(a: number, b: number): void {
    const product = a * b;
    if (!Number.isSafeInteger(product)) {
      if (BigInt(a) * BigInt(b) > MAX_UINT64) {
        throw new OptimizationResourceLimitError(this.location, this.ceiling, true);
      }
      // A product past 2^53 is past every limit TALA uses.
      throw new OptimizationResourceLimitError(this.location, this.ceiling);
    }
    this.add(product);
  }

  /** Go's `AddSort`: the comparison bound for sorting `length` values. */
  addSort(length: number): void {
    if (length <= 1) return;
    this.addProduct(length, bitsLen(length - 1));
  }

  /** Go's `Used`: the units accepted. */
  get used(): number {
    return this.count;
  }

  /** The limit. */
  get limit(): number {
    return this.ceiling;
  }
}

/**
 * Go's `limits.Shuffle`: `math/rand.Shuffle`'s Fisher-Yates with a guard step before every
 * random draw, in the same order, so a seeded run draws what Go draws.
 */
export function shuffle(values: unknown[], random: GoRand, guard: OptimizationWorkGuard): void {
  let i = values.length - 1;
  for (; i > 2 ** 31 - 1 - 1; i--) {
    guard.step();
    const j = Number(random.int63n(BigInt(i + 1)));
    swap(values, i, j);
  }
  for (; i > 0; i--) {
    const j = shuffleIndex(random, i + 1, guard);
    swap(values, i, j);
  }
}

/** Go's `shuffleIndex`: Lemire's multiply-and-reject with a guard step before each draw. */
function shuffleIndex(random: GoRand, n: number, guard: OptimizationWorkGuard): number {
  guard.step();
  let v = random.uint32();
  let low = Math.imul(v, n) >>> 0;
  if (low < n) {
    const threshold = ((2 ** 32 - n) >>> 0) % n;
    while (low < threshold) {
      guard.step();
      v = random.uint32();
      low = Math.imul(v, n) >>> 0;
    }
  }
  return mulHigh32(v, n);
}
