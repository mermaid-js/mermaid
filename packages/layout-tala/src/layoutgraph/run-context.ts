// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph (d2 411e9ce52): what TALA carries
// in its `context.Context`. `ensureTransactionWorkGuard` is in transaction.go and is exported
// by hierarchy_access.go.

import { MAX_TRANSACTION_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import type { RenderWorkBudget } from '../limits/work.ts';

/**
 * The port of Go's `ctx context.Context` parameter. Go uses the context for two things:
 * cancellation, which the port does not have (a run stops only when a work guard's limit is
 * passed), and values that one run shares. Those values are fields here.
 *
 * A Go function that takes `ctx` takes a `RunContext` as its first parameter. A ticket that
 * ports a `context.WithValue` adds its value as an optional field, set by the code that Go
 * has call `WithValue`.
 */
export interface RunContext {
  /**
   * The run's transaction work guard: the one every `EnsureTransactionWorkGuard(ctx, …)` of a
   * run shares. Its limit is the work budget of the whole run.
   */
  readonly transactionWork: WorkGuard;
  /** Render-wide work budget shared across all seeds and guards of one render (D851). */
  readonly renderBudget?: RenderWorkBudget;
  /**
   * Go's `scoreMemoContextKey{}` (placement/optimizer_score_memo.go, tests only): the sized
   * optimizers placed under this context keep their score memo off (`off`) or count its hits.
   */
  readonly scoreMemoStats?: ScoreMemoStats;
  /**
   * Go's `containerOrientationDisabled{}` (placement/container_orientation.go): set by
   * `orientationContext` when the graph has a self-loop, so no source container is turned.
   */
  readonly containerOrientationDisabled?: boolean;
  /** Go's `orientationTrialKey{}` (placement/container_orientation.go, `WithOrientationTrial`). */
  readonly orientationTrial?: OrientationTrial;
  /**
   * Go's package variable `placement.skipIdlePasses` (tests flip it): `false` runs the passes
   * of a level whose nodes the optimizers may not move. Unset is Go's default, `true`.
   */
  readonly skipIdlePasses?: boolean;
  /**
   * Go's package variable `placement.skipKnownNoOpCompactions` (tests flip it): `false` runs
   * every compaction of a level. Unset is Go's default, `true`.
   */
  readonly skipKnownNoOpCompactions?: boolean;
}

/**
 * Go's `placement.OrientationTrial`: records orientation alternatives during an ordinary seed
 * and enables them only for a comparison against the selected complete drawing. It lives here
 * because `layoutgraph` may not import `placement`.
 */
export interface OrientationTrial {
  turnSources: boolean;
  sourceEligible: boolean;
  distinctDirections: boolean;
  directionEligible: boolean;
}

/**
 * Go's `placement.scoreMemoStats` (tests only): configures and observes the score memo of the
 * sized optimizers placed under a context carrying it. With `verify` set, every memo hit goes to
 * `hitCheck` and every skipped swap search or transpose is run and checked.
 */
export interface ScoreMemoStats {
  off: boolean;
  verify: boolean;
  lookups: number;
  hits: number;
  lowerBounded: number;
  quietSwaps: number;
  quietTransposes: number;
  compactionSkips: number;
  mismatches: number;
  firstMismatch: string;
  /** Go's package variable `scoreMemoHitCheck`, here per context (no module state). */
  hitCheck?: (stats: ScoreMemoStats, hit: unknown) => void;
}

/**
 * A context with a new transaction guard, as Go's `EnsureTransactionWorkGuard` makes for a
 * context that has none. `location` names the operation in the error.
 */
export function newRunContext(
  location: string,
  limit: number = MAX_TRANSACTION_WORK_UNITS,
  renderBudget?: RenderWorkBudget
): RunContext {
  return {
    transactionWork: new WorkGuard(location, limit, renderBudget),
    renderBudget,
  };
}

/**
 * Go's `EnsureTransactionWorkGuard`: the run's transaction guard. Go makes one when the
 * context has none; a `RunContext` always has one.
 */
export function ensureTransactionWorkGuard(ctx: RunContext): WorkGuard {
  return ctx.transactionWork;
}

/**
 * Go's `ContextWithTransactionWorkGuard` (packing_access.go): a context whose transaction guard
 * is `guard`, so that every transaction made with it charges `guard`. Trees (#1469) and bin
 * packing (#1473) give their stage its own budget this way. Go keeps the context when `guard`
 * is nil; here `guard` is always set.
 */
export function contextWithTransactionWorkGuard(ctx: RunContext, guard: WorkGuard): RunContext {
  return { ...ctx, transactionWork: guard };
}
