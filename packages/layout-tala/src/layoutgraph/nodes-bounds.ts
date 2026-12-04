// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/node.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/node.go (d2 411e9ce52):
// `modifierElementAdjustments`.
//
// Go's `Node.boundingBoxValues` and `Nodes.boundingBox` (exported as `Nodes.BoundingBox`),
// with their outside label and icon parts, are `labelledBoundingBoxValues` and
// `labelledNodesBoundingBox` in node-fit.ts (#1488). #1470 had a second copy here, without the
// label parts; #1478 removed it so that there is one port.

import { MULTIPLE_OFFSET, THREE_D_OFFSET } from './geometry-policy.ts';
import { SHAPE_TYPES } from '../nodeshape/shape-types.ts';
import type { Node } from './node.ts';

/** Go's `(*Node).modifierElementAdjustments`: the room a 3D or multiple node's extra faces take. */
export function modifierElementAdjustments(node: Node): { dx: number; dy: number } {
  if (node.is3D) {
    return {
      dx: THREE_D_OFFSET,
      // Go divides the integer constant: 15 / 2 is 7.
      dy: node.shape.type === SHAPE_TYPES.Hexagon ? Math.trunc(THREE_D_OFFSET / 2) : THREE_D_OFFSET,
    };
  }
  if (node.isMultiple) return { dx: MULTIPLE_OFFSET, dy: MULTIPLE_OFFSET };
  return { dx: 0, dy: 0 };
}
