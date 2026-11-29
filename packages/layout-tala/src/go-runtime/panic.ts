// Mermaid's own code, under the MIT License: see the NOTICE file.

// Go's runtime behaviour, not a TALA file: a panic. Go's `runLocalSeed`
// (d2 d2layouts/d2talalayout/layout.go, d2 411e9ce52) recovers a panic as a failed seed;
// `adapter/seeds.ts` does that for this class, as for the errors Go's code returns. What the
// JavaScript runtime throws for a mistake in the port stops the layout instead (D786).

/**
 * A Go panic, ported: thrown where TALA's Go code panics (an explicit `panic`, a nil
 * dereference, an index out of range, a failed type assertion). A `TypeError` or `RangeError`
 * is left for the port's own checks, which have no Go counterpart, so a caller can tell a
 * ported panic from a JavaScript programming error.
 */
export class GoPanic extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GoPanic';
  }
}
