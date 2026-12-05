// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/work.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/work.go (d2 411e9ce52).

/**
 * Go's `workStepper`: the part of a `limits.WorkGuard` a graph walk needs. Go's `Finish` only
 * polls the context, which the port does not have.
 */
export interface WorkStepper {
  step(): void;
}

/** Go's `unboundedWork`, for a walk that Go does not bound. It holds no state. */
export const UNBOUNDED_WORK: WorkStepper = { step: () => undefined };
