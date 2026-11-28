// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph (d2 411e9ce52): what TALA carries
// in its `context.Context`. `ensureTransactionWorkGuard` is in transaction.go and is exported
// by hierarchy_access.go.

import { MAX_TRANSACTION_WORK_UNITS, WorkGuard } from '../limits/work.ts';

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
}

/**
 * A context with a new transaction guard, as Go's `EnsureTransactionWorkGuard` makes for a
 * context that has none. `location` names the operation in the error.
 */
export function newRunContext(
  location: string,
  limit: number = MAX_TRANSACTION_WORK_UNITS
): RunContext {
  return { transactionWork: new WorkGuard(location, limit) };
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
