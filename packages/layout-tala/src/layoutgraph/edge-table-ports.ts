// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/edge.go and node.go
// (d2 411e9ce52): `facingTablePorts` (exported as `FacingTablePortValues`) and
// `tableColumnPortValue`.
//
// What is missing: Go's `tableColumnPortValue` falls back to the n-th snap point of the shape
// (`nthPortOnSideValue`) when the node is not a table. Snap points come with #1478 (the port
// and label policy of `nodeshape`). Only an edge with a table column index reaches this, and
// the Mermaid adapter writes none; until #1478 a column index on a node that is not a table
// is an invariant violation here.

import { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { InvariantError } from '../invariant/errors.ts';
import { tableColumnPortValue } from '../nodeshape/table.ts';
import { hasTableColumn } from './edge-arrows.ts';
import type { Edge } from './edge.ts';
import { orientation } from './node-geometry.ts';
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

/** Go's `(Node).tableColumnPortValue`: the table's port on `side` for a column. */
function nodeTableColumnPort(
  node: Node,
  side: Orientation,
  columnIndex: number
): Point | undefined {
  const port = tableColumnPortValue(node.shape, side, columnIndex);
  if (port !== undefined) return port;
  throw new InvariantError(`a table column port needs a table, got shape "${node.shape.type}"`);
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
    ports.from = nodeTableColumnPort(from, fromSide, edge.fromTableColumnIndex);
    ports.hasFrom = ports.from !== undefined;
  }
  if (edge.toTableColumnIndex !== undefined) {
    ports.to = nodeTableColumnPort(to, toSide, edge.toTableColumnIndex);
    ports.hasTo = ports.to !== undefined;
  }
  return ports;
}
