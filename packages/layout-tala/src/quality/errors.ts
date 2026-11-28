// The errors TALA's internal/quality returns with `fmt.Errorf` and no sentinel of its own
// (d2 d2layouts/d2talalayout/internal/quality, d2 411e9ce52). Go's callers tell an error from
// a panic; the port throws both, so these errors have a class of their own.

/** A quality error Go returns as a plain error value. */
export class QualityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'QualityError';
  }
}
