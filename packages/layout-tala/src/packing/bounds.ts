// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/bounds.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/bounds.go (d2 411e9ce52):
// `packNodeBoundingBox`, `packBoundingBox` and `packFixedBoundingBox`.
//
// Go's file repeats graphbounds' `NodeBoundingBox`, `BoundingBox` and `FixedBoundingBox` with
// the corners kept as values, "the same guard steps in the same order, the same float
// operations and the same errors", so that Go allocates nothing per candidate. graphbounds'
// port (#1476) already returns plain values, so here they are graphbounds' functions under
// Go's packing names. `packOutsideLabelTopLeft`, `packNodeBounds`, `packContainerLevel` and
// `packFixedOrigin` are graphbounds' `labelTopLeft` path, `nodeBounds`, `containerLevel` and
// `fixedOrigin` of `graphbounds/bounds.ts`.

import { fixedBoundingBox, nodeBoundingBox, nodesBoundingBox } from '../graphbounds/bounds.ts';
import type { Bounds } from '../layoutgraph/node-fit.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { WorkStepper } from '../layoutgraph/work.ts';

/** Go's `packNodeBoundingBox`: graphbounds' `NodeBoundingBox`. */
export function packNodeBoundingBox(
  node: Node | undefined,
  allNodes: readonly Node[] | undefined,
  guard: WorkStepper
): Bounds {
  return nodeBoundingBox(node, allNodes, guard);
}

/** Go's `packBoundingBox`: graphbounds' `BoundingBox`. */
export function packBoundingBox(nodes: readonly Node[], guard: WorkStepper): Bounds {
  return nodesBoundingBox(nodes, guard);
}

/** Go's `packFixedBoundingBox`: graphbounds' `FixedBoundingBox`. */
export function packFixedBoundingBox(nodes: readonly Node[], guard: WorkStepper): Bounds {
  return fixedBoundingBox(nodes, guard);
}
