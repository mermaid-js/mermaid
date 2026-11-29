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
 * Go's `limits.WorkGuard`: the work account of one operation. Every limit TALA uses is far
 * below 2^53, so the count is a number; the constructor checks that.
 */
export class WorkGuard {
  private count = 0;
  private ceiling: number;
  readonly location: string;

  /** Go's `NewWorkGuard`. A limit of 0 allows no work. */
  constructor(location: string, limit: number) {
    if (!Number.isSafeInteger(limit) || limit < 0) {
      throw new RangeError(`TALA ${location} work limit must be an integer from 0 to 2^53 - 1`);
    }
    this.location = location;
    this.ceiling = limit;
  }

  /** Go's `Step`: charges one unit. */
  step(): void {
    this.count += 1;
    if (this.count > this.ceiling) throw new WorkLimitError(this.location, this.ceiling);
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
  }

  /** Go's `SetLimit`: changes the limit and keeps the work already charged. */
  setLimit(limit: number): void {
    this.ceiling = limit;
  }

  /** Go's `Used`: the units charged, or the first rejected unit. */
  get used(): number {
    return this.count;
  }

  /** The limit now in force. */
  get limit(): number {
    return this.ceiling;
  }
}
