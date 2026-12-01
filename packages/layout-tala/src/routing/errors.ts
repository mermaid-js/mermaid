// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing), Copyright 2022 Terrastruct Inc.

// The errors routing returns in Go with `fmt.Errorf` or `errors.New` and no sentinel of its own
// (d2 d2layouts/d2talalayout/internal/routing, d2 411e9ce52). Go's callers tell an error from a
// panic; the port throws both, so these errors have a class of their own.

import { InvariantError } from '../invariant/errors.ts';
import { RenderWorkBudgetError, WorkLimitError } from '../limits/work.ts';
import { OVGResourceLimitError } from './ovg-resource.ts';

/** A routing error Go returns as a plain error value. */
export class RoutingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RoutingError';
  }
}

/**
 * Whether `error` is one Go returns (and its caller may handle) rather than a panic: a work
 * or resource limit, an invariant violation, or a plain routing error.
 */
export function isRoutingResult(error: unknown): error is Error {
  if (error instanceof RenderWorkBudgetError) return false;
  return (
    error instanceof RoutingError ||
    error instanceof WorkLimitError ||
    error instanceof InvariantError ||
    error instanceof OVGResourceLimitError
  );
}
