// Ported from d2 d2layouts/d2talalayout/internal/invariant/errors.go (d2 411e9ce52).
//
// Go returns errors; the port throws them. `errors.Is(err, invariant.ErrViolation)` becomes
// `error instanceof InvariantError`.

/** Go's `invariant.ErrViolation`: an internal layout invariant does not hold. */
export class InvariantError extends Error {
  /** Go's `invariant.New`: the message is `layout invariant violated: <reason>`. */
  constructor(reason: string) {
    super(`layout invariant violated: ${reason}`);
    this.name = 'InvariantError';
  }
}
