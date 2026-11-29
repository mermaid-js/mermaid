// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/quality), Copyright 2022 Terrastruct Inc.

// The errors TALA's internal/quality returns with `fmt.Errorf` and no sentinel of its own
// (d2 d2layouts/d2talalayout/internal/quality, d2 411e9ce52). Go's callers tell an error from
// a panic; the port throws both, so these errors have a class of their own.

import { GoPanic } from '../go-runtime/panic.ts';

/** A quality error Go returns as a plain error value. */
export class QualityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'QualityError';
  }
}

/**
 * A read through a pointer that is nil in Go, where Go panics. The port throws it where it
 * keeps such a read (the corner of an edge label's box whose position is not an edge
 * position). Go's seed coordination recovers the panic as a failed seed; so does the port.
 */
export class NilDereferenceError extends GoPanic {
  constructor(message: string) {
    super(message);
    this.name = 'NilDereferenceError';
  }
}
