// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/edge.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/edge.go (d2 411e9ce52):
// `facingTablePorts` (exported as `FacingTablePortValues`). The node's column port, with the
// fallback to the n-th snap point of a shape that is not a table, is node-ports.ts's (#1478).

import { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { hasTableColumn } from './edge-arrows.ts';
import type { Edge } from './edge.ts';
import { orientation } from './node-geometry.ts';
import { nodeTableColumnPortValue } from './node-ports.ts';
import type { Node } from './node.ts';

/** Go's `facingTablePortValues`: the ports of two facing tables and how they face. */
export interface FacingTablePorts {
  from: Point | undefined;
  to: Point | undefined;
  /** Go's `hasFrom`: `from` is set. */
  hasFrom: boolean;
  hasTo: boolean;
  orientation: Orientation;
}

/**
 * Go's `(*Edge).FacingTablePortValues`: the ports related to the connected tables if they are
 * properly aligned. If one table is on top of the other, there is no way to choose the
 * direction and so there are no ports. `abductionFrom` and `abductionTo` stand in for the
 * edge's ends where set.
 */
export function facingTablePorts(
  edge: Edge,
  abductionFrom: Node | undefined,
  abductionTo: Node | undefined
): FacingTablePorts {
  const none: FacingTablePorts = {
    from: undefined,
    to: undefined,
    hasFrom: false,
    hasTo: false,
    orientation: Orientation.NONE,
  };
  if (!hasTableColumn(edge)) return none;
  const from = abductionFrom ?? edge.from;
  const to = abductionTo ?? edge.to;
  const facing = orientation(from, to);
  const ports: FacingTablePorts = { ...none, orientation: facing };
  let fromSide: Orientation;
  let toSide: Orientation;
  switch (facing) {
    case Orientation.TopLeft:
    case Orientation.BottomLeft:
    case Orientation.Left:
      fromSide = Orientation.Right;
      toSide = Orientation.Left;
      break;
    case Orientation.Right:
    case Orientation.TopRight:
    case Orientation.BottomRight:
      fromSide = Orientation.Left;
      toSide = Orientation.Right;
      break;
    case Orientation.NONE:
    case Orientation.Top:
    case Orientation.Bottom:
      return none;
  }
  if (edge.fromTableColumnIndex !== undefined) {
    ports.from = nodeTableColumnPortValue(from, fromSide, edge.fromTableColumnIndex);
    ports.hasFrom = ports.from !== undefined;
  }
  if (edge.toTableColumnIndex !== undefined) {
    ports.to = nodeTableColumnPortValue(to, toSide, edge.toTableColumnIndex);
    ports.hasTo = ports.to !== undefined;
  }
  return ports;
}
