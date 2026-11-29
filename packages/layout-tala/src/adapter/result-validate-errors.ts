// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/result_validate.go), Copyright 2022 Terrastruct Inc.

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
