// Ported from d2 d2layouts/d2talalayout/internal/routing/work.go and the `workBudget`
// interface of route_search_guard.go (d2 411e9ce52). Go's `cachedContextErr` only polls a
// context for cancellation, which the port does not have, so it is gone.

/**
 * Go's `workBudget`: what routing's guards share. A charge that does not fit throws, where Go
 * returns the error. Go's `check` only polls the context and is gone.
 *
 * `stepN`, when a budget has it, charges `n` units exactly as `n` calls of `step` would: the
 * same count and the same failure. Go's route search guard has that fast path
 * (`chargeSkippedRouteWork`); #1475 gives its guard the method.
 */
export interface WorkBudget {
  step(): void;
  add(units: number): void;
  stepN?(units: number): void;
}

/**
 * Go's `chargeSkippedRouteWork`: charges the steps of a linear scan whose irrelevant prefix a
 * binary search skipped, so that the work is the same as the scan's.
 */
export function chargeSkippedRouteWork(guard: WorkBudget | undefined, amount: number): void {
  if (guard === undefined || amount === 0) return;
  if (guard.stepN !== undefined) {
    guard.stepN(amount);
    return;
  }
  for (let i = 0; i < amount; i++) guard.step();
}
