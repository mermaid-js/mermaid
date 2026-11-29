// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/shape/shape.go), Copyright 2022 Terrastruct Inc.

// The D2 shape type names of `KIND_TYPES` (nodeshape/shape.ts), by name: Go's
// `shape.<NAME>_TYPE` constants of d2 lib/shape/shape.go (d2 411e9ce52), which TALA compares a
// node's `Shape.GetType()` with (#1477). Comparing with `SHAPE_TYPES.Diamond` rather than a
// bare `'Diamond'` keeps one list of the names: a misspelt name does not compile.

import { KIND_TYPES } from './shape.ts';
import type { ShapeType } from './shape.ts';

/** Each of `KIND_TYPES` by its own name. */
export const SHAPE_TYPES = Object.freeze(
  Object.fromEntries(KIND_TYPES.map((type) => [type, type]))
) as { readonly [T in ShapeType]: T };
