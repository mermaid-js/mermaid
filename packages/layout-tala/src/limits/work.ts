// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/limits/work.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/limits/work.go (d2 411e9ce52).
//
// Go's `WorkGuard` counts work units and polls its `context` for cancellation. The port has no
// context: a layout engine is synchronous (D172), so the work limit is the only way a run
// stops early. `step` and `add` throw `WorkLimitError` where Go returns the error, and `check`
// and `finish`, which only poll the context in Go, are gone. Go's pooled guards
// (`AcquireWorkGuard`, `Release`) are plain `new WorkGuard(…)`: nothing is kept between runs.

/** Go's `limits.MaxEngineNodes`: the most nodes one attempt lays out. */
export const MAX_ENGINE_NODES = 10_000;
/** Go's `limits.MaxEngineEdges`. */
export const MAX_ENGINE_EDGES = 50_000;
/** Go's `limits.MaxEngineRoutePoints`: all route points of a graph together. */
export const MAX_ENGINE_ROUTE_POINTS = 1_000_000;
/** Go's `limits.MaxEngineTreeDepth`. */
export const MAX_ENGINE_TREE_DEPTH = 256;
/** Go's `limits.MaxGraphSize`: the widest or tallest a graph may be after a pipeline stage. */
export const MAX_GRAPH_SIZE = 30_000;

const WORK_UNITS_PER_ENTITY = 1024;

/** Go's `limits.MaxEngineWorkUnits`: the default work budget of one operation on a graph. */
export const MAX_ENGINE_WORK_UNITS = (MAX_ENGINE_NODES + MAX_ENGINE_EDGES) * WORK_UNITS_PER_ENTITY;
/** Go's `limits.MaxTransactionWorkUnits`: the budget of one whole layout's transactions. */
export const MAX_TRANSACTION_WORK_UNITS = 1_000_000_000;
/** Go's `limits.MaxTransactionOverlapReferences`. */
export const MAX_TRANSACTION_OVERLAP_REFERENCES = 4_000_000;
/** Go's `limits.MaxBinPackWorkUnits`. */
export const MAX_BIN_PACK_WORK_UNITS = 1_000_000_000;
/** Go's `limits.MaxPlaceTreesWorkUnits`. */
export const MAX_PLACE_TREES_WORK_UNITS = 68_000_000;
/** Go's `limits.MaxLabelPlacementWorkUnits`. */
export const MAX_LABEL_PLACEMENT_WORK_UNITS = 50_000_000;

/**
 * An operation used more work than its limit. The message is Go's: "TALA (location) work
 * exceeds limit (limit)". The plugin catches this, reports `TALA_WORK_LIMIT` and falls back
 * to `layered`.
 */
export class WorkLimitError extends Error {
  readonly location: string;
  readonly limit: number;

  constructor(location: string, limit: number) {
    super(`TALA ${location} work exceeds limit ${limit}`);
    this.name = 'WorkLimitError';
    this.location = location;
    this.limit = limit;
  }
}

/**
 * A render used more work across all seeds and stages than its render-wide budget (D851).
 * Subclass of `WorkLimitError` so the adapter reports `TALA_WORK_LIMIT` and falls back to
 * `layered`, while distinct from per-guard limits so neither seed coordination nor optional
 * refinements swallow it.
 */
export class RenderWorkBudgetError extends WorkLimitError {
  constructor(limit: number) {
    super('render', limit);
    this.name = 'RenderWorkBudgetError';
    this.message = `TALA render work budget exceeds limit ${limit}`;
  }
}

/**
 * One deterministic work-unit account shared by every guard across every seed and trial of a
 * TALA render (D851). Charges throw `RenderWorkBudgetError` once the total passes `limit`.
 */
export class RenderWorkBudget {
  private count = 0;
  readonly limit: number;

  constructor(limit: number) {
    if (!Number.isSafeInteger(limit) || limit < 0) {
      throw new RangeError('TALA render work budget must be an integer from 0 to 2^53 - 1');
    }
    this.limit = limit;
  }

  /** Charges one unit against the render budget. */
  step(): void {
    this.count += 1;
    if (this.count > this.limit) throw new RenderWorkBudgetError(this.limit);
  }

  /** Charges `units` against the render budget; `used` reports `limit + 1` once exceeded. */
  charge(units: number): void {
    if (units <= 0) return;
    if (units > this.limit || this.count > this.limit - units) {
      this.count = this.limit + 1;
      throw new RenderWorkBudgetError(this.limit);
    }
    this.count += units;
  }

  /** Units charged so far, or `limit + 1` once exceeded. */
  get used(): number {
    return this.count;
  }

  /** Units still available before the render budget is exhausted. */
  remaining(): number {
    return this.count >= this.limit ? 0 : this.limit - this.count;
  }
}

/**
 * Shared guard counter, ceiling, location, and optional render budget for `WorkGuard` and
 * `OptimizationWorkGuard`.
 */
export class WorkGuardBase {
  protected count = 0;
  protected ceiling: number;
  readonly location: string;
  protected readonly renderBudget: RenderWorkBudget | undefined;

  /** Constructs a guard with a non-negative safe-integer `limit`. */
  constructor(location: string, limit: number, renderBudget?: RenderWorkBudget) {
    if (!Number.isSafeInteger(limit) || limit < 0) {
      throw new RangeError(`TALA ${location} work limit must be an integer from 0 to 2^53 - 1`);
    }
    this.location = location;
    this.ceiling = limit;
    this.renderBudget = renderBudget;
  }

  /** Go's `Used`: the units accepted or charged so far. */
  get used(): number {
    return this.count;
  }

  /** The limit now in force. */
  get limit(): number {
    return this.ceiling;
  }
}

/**
 * Go's `limits.WorkGuard`: the work account of one operation. Every limit TALA uses is far
 * below 2^53, so the count is a number; the constructor checks that.
 */
export class WorkGuard extends WorkGuardBase {
  /** Go's `Step`: charges one unit. */
  step(): void {
    this.count += 1;
    if (this.count > this.ceiling) throw new WorkLimitError(this.location, this.ceiling);
    this.renderBudget?.step();
  }

  /**
   * Go's `Add`: charges several units at once. When they do not fit, `used` reports the first
   * rejected unit, as in Go.
   */
  add(units: number): void {
    if (!Number.isSafeInteger(units) || units < 0) {
      throw new RangeError(`TALA ${this.location} work charge must not be negative`);
    }
    if (units > this.ceiling || this.count > this.ceiling - units) {
      this.count = this.ceiling + 1;
      throw new WorkLimitError(this.location, this.ceiling);
    }
    this.count += units;
    this.renderBudget?.charge(units);
  }

  /** Go's `SetLimit`: changes the limit and keeps the work already charged. */
  setLimit(limit: number): void {
    this.ceiling = limit;
  }
}
