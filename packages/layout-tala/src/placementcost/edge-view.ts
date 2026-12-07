// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placementcost/edge_length.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placementcost/edge_length.go (d2 411e9ce52):
// the per-edge values that `evaluateNodeEdgeLength` computes lazily and shares between the
// parts of one edge's cost. Go keeps them as closures (`getCenters`, `getEdgeDirection`) and
// local variables of one very long function; the port keeps them in one record so that the
// parts can be separate functions.

// cspell:ignore sizeless

import type { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { newPoint } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { orientation } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import { sizelessOrientation } from './geometry.ts';

/** What `prepareNodeEdgeLength` works out once for a node: Go's `edgeLengthStatic`. */
export interface EdgeLengthStatic {
  direction: Orientation;
  directionFactor: number;
}

/**
 * One edge of the node being scored, with the nodes that stand in for its ends (the
 * replacements; `abductions` and containers can put a child in the node's place).
 */
export class EdgeView {
  readonly node: Node;
  readonly adjacentNode: Node;
  readonly edge: Edge;
  readonly nodeReplacement: Node;
  readonly adjacentReplacement: Node;
  readonly includeSizes: boolean;
  private direction: Orientation | undefined;
  private nodeCenterPoint: Point | undefined;
  private adjacentCenterPoint: Point | undefined;

  constructor(
    node: Node,
    adjacentNode: Node,
    edge: Edge,
    nodeReplacement: Node,
    adjacentReplacement: Node,
    includeSizes: boolean
  ) {
    this.node = node;
    this.adjacentNode = adjacentNode;
    this.edge = edge;
    this.nodeReplacement = nodeReplacement;
    this.adjacentReplacement = adjacentReplacement;
    this.includeSizes = includeSizes;
  }

  /** Go's `getEdgeDirection`: where the replacement lies from the adjacent one, computed once. */
  edgeDirection(): Orientation {
    this.direction ??= this.includeSizes
      ? orientation(this.nodeReplacement, this.adjacentReplacement)
      : sizelessOrientation(this.nodeReplacement, this.adjacentReplacement);
    return this.direction;
  }

  /** Go's `getCenters`: the centers of the two replacements, computed once. */
  centers(): { node: Point; adjacent: Point } {
    if (this.nodeCenterPoint === undefined || this.adjacentCenterPoint === undefined) {
      const a = this.nodeReplacement;
      const b = this.adjacentReplacement;
      const aTopLeft = a.topLeft as Point;
      const bTopLeft = b.topLeft as Point;
      this.nodeCenterPoint = newPoint(aTopLeft.x + a.width / 2, aTopLeft.y + a.height / 2);
      this.adjacentCenterPoint = newPoint(bTopLeft.x + b.width / 2, bTopLeft.y + b.height / 2);
    }
    return { node: this.nodeCenterPoint, adjacent: this.adjacentCenterPoint };
  }
}
