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
