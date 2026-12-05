// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/node.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/node.go and routing_access.go
// (d2 411e9ce52): `(Node).pointToPortOrientation`, exported as `(*Node).PortOrientation`, and
// `(Node).nthPort` (#1477, for routing's `traceToShapeBorder`).

import { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { portIndices } from '../nodeshape/ports.ts';
import type { Node } from './node.ts';
import { nthPortValue } from './node-ports.ts';

const SIDES = [Orientation.Top, Orientation.Right, Orientation.Left, Orientation.Bottom] as const;

/**
 * Go's `(*Node).PortOrientation`: the side whose port is at `p`, tried top, right, left,
 * bottom, or `NONE`.
 */
export function portOrientation(node: Node, p: Point): Orientation {
  for (const o of SIDES) {
    for (const i of portIndices(node.shape, o)) {
      // Go's `nthPort` is nil past the last port, and `p.Equals(nil)` is false.
      const port = nthPortValue(node, i);
      if (port !== undefined && p.x === port.x && p.y === port.y) return o;
    }
  }
  return Orientation.NONE;
}
