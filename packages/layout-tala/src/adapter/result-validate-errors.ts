// Ported from d2 d2layouts/d2talalayout/result_validate.go (d2 411e9ce52): Go's result
// validation returns plain `fmt.Errorf` errors. The port throws them as one class, so that the
// seed coordinator (seeds.ts) can tell a rejected result from a fault of the port.

/** An error of result_validate.go: the laid-out graph of a seed cannot be used. */
export class ResultValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ResultValidationError';
  }
}
