// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/work_batch.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/work_batch.go (d2 411e9ce52):
// `batchedSteps`. Go's `contextPoll` is gone: the port has no cancellation, so every poll
// would answer "go on" (README, "Context"). Where Go keeps a second loop for a context with a
// Done channel and says that its units and outcome equal the stepped loop's, the port has the
// stepped loop only.

import { WorkGuard } from '../limits/work.ts';
import type { WorkStepper } from './work.ts';

/**
 * Go's `batchedSteps`: a run of `step` calls charged as one `add`. The units are charged
 * (`flush`) before every return and before any call that charges the guard directly, so the
 * guard's total and the first error a caller sees are those of the stepped loop. A stepper that
 * is not a `WorkGuard` is stepped directly.
 */
export class BatchedSteps {
  private pending = 0;
  private readonly stepper: WorkStepper;
  /** The guard when the stepper is a `WorkGuard` (Go's `direct`). */
  readonly direct: WorkGuard | undefined;

  constructor(stepper: WorkStepper) {
    this.stepper = stepper;
    this.direct = stepper instanceof WorkGuard ? stepper : undefined;
  }

  step(): void {
    if (this.direct === undefined) this.stepper.step();
    else this.pending += 1;
  }

  add(units: number): void {
    if (this.direct !== undefined) {
      this.pending += units;
      return;
    }
    for (let i = 0; i < units; i++) this.stepper.step();
  }

  flush(): void {
    if (this.pending === 0 || this.direct === undefined) return;
    const units = this.pending;
    this.pending = 0;
    this.direct.add(units);
  }

  /**
   * Go's `flushWith` for an error: the pending units first, so a work limit that the stepped
   * loop would have reached first wins, then `error` is thrown.
   */
  flushThrow(error: unknown): never {
    this.flush();
    throw error;
  }

  /** Go's `flushWith` for a returned value (a candidate rejection). */
  flushThen<T>(value: T): T {
    this.flush();
    return value;
  }
}
