// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/work.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/work.go and the `workBudget`
// interface of route_search_guard.go (d2 411e9ce52). Go's `cachedContextErr` only polls a
// context for cancellation, which the port does not have, so it is gone.

/**
 * Go's `workBudget`: what routing's guards share. A charge that does not fit throws, where Go
 * returns the error, and leaves the count as it was (Go's `routeWorkGuard.add` and
 * `routeSearchWorkGuard.add` do not charge a batch that does not fit). Go's `check` only polls
 * the context and is gone.
 *
 * - `remaining` is how many units `add` would still accept: Go's build guard reads it from the
 *   stage guard (`syncStageRoom`, `limit - used`) to charge a batch of steps as single steps
 *   would. `Infinity` for a budget without a limit.
 * - `stepN`, when a budget has it, charges `n` units exactly as `n` calls of `step` would, and
 *   `chargeSkippedRouteWork` uses it. Go takes that fast path only for a route search guard
 *   whose aggregate is absent or deferred (`work.go`): `RouteSearchWorkGuard.stepN` (#1475)
 *   steps one at a time when its aggregate is live, so its charges are Go's either way.
 */
export interface WorkBudget {
  step(): void;
  add(units: number): void;
  remaining(): number;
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
