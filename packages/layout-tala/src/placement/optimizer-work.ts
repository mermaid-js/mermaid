// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/optimizer_work.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/optimizer_work.go (d2 411e9ce52): the
// optimizer's context poll and `chargeOrReplay`.
//
// Go's `optimizerPoll` only decides how often a guard looks at its context for cancellation.
// The port has no cancellation, so its `finish` does nothing; it stays so that the optimizer's
// call sites read as Go's.

import { OptimizationResourceLimitError } from '../limits/optimization.ts';
import type { OptimizationWorkGuard } from '../limits/optimization.ts';

/**
 * Go's `chargeOrReplay`: charges `units` that a pure computation counted. When the guard rejects
 * the charge for its limit (it then keeps its state), `replay` runs the stepped computation from
 * the same guard state, and the result is `true`. `replay` throws where Go's returns an error.
 */
export function chargeOrReplay(
  guard: OptimizationWorkGuard,
  units: number,
  replay: () => void
): boolean {
  if (units === 0) return false;
  try {
    guard.add(units);
  } catch (error) {
    if (error instanceof OptimizationResourceLimitError) {
      replay();
      return true;
    }
    throw error;
  }
  return false;
}
