// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/errors.go (d2 411e9ce52).
//
// Go tests these two errors with `errors.Is` to reject one speculative candidate and go on, so
// they stay return values (README, "Errors"): an operation, a check and `commitTransaction`
// return a `CandidateRejection` where Go returns one of them, and throw every other error.

/** Go's `ErrInvalidCandidate`: the candidate's geometry cannot be committed. */
export const INVALID_CANDIDATE = 'invalid layout candidate';
/** Go's `ErrNonImprovingCandidate`: the candidate is valid and does not improve the layout. */
export const NON_IMPROVING_CANDIDATE = 'layout candidate did not improve';

/** A rejection of the current speculative candidate only. */
export type CandidateRejection = typeof INVALID_CANDIDATE | typeof NON_IMPROVING_CANDIDATE;

/** Go's `IsCandidateRejection`. */
export function isCandidateRejection(value: unknown): value is CandidateRejection {
  return value === INVALID_CANDIDATE || value === NON_IMPROVING_CANDIDATE;
}
