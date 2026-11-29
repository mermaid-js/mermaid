// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/invariant/errors.go),
// Copyright 2022 Terrastruct Inc.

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

/**
 * The violation Go's `runAllStages` reports when a stage leaves the graph wider or taller than
 * `limits.MaxGraphSize`. Not a type of its own in Go: the port gives it one so that the adapter
 * can say it in plain words (#1515). The message and the name are the violation's, as in Go.
 */
export class GraphSizeError extends InvariantError {
  readonly width: number;
  readonly height: number;

  constructor(width: number, height: number, stage: string) {
    super(`Dimensions w:${width}, h:${height} reached after stage ${stage}`);
    this.width = width;
    this.height = height;
  }
}
