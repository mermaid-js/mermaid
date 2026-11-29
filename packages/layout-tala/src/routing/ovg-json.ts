// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg.go (d2 411e9ce52): the OVG's JSON
// form, `serializedOVG`, `MarshalJSON` and `UnmarshalJSON`. The routing snapshots of the
// oracle's goldens are this form.

import { newPoint } from '../geo/point.ts';
import { sortSlice } from '../go-sort/sort.ts';
import { addOVGNodeUnchecked, connectOVG, newOVG, PointMap } from './ovg.ts';
import type { OVG } from './ovg.ts';
import { newOVGNode } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';

/** Go's `serializedOVGNode`. */
export interface SerializedOVGNode {
  x: number;
  y: number;
}

/** Go's `serializedOVGEdge`. */
export interface SerializedOVGEdge {
  from: SerializedOVGNode;
  to: SerializedOVGNode;
}

/** Go's `serializedOVG`. An empty list is `null`, as Go writes a nil slice. */
export interface SerializedOVG {
  nodes: SerializedOVGNode[] | null;
  edges: SerializedOVGEdge[] | null;
}

function nodeOrder(n1: OVGNode, n2: OVGNode): boolean {
  if (n1.point.x === n2.point.x) return n1.point.y < n2.point.y;
  return n1.point.x < n2.point.x;
}

const at = (node: OVGNode): SerializedOVGNode => ({ x: node.point.x, y: node.point.y });

/**
 * Go's `(*OVG).MarshalJSON`, before encoding: the nodes by x then y, and the edges by their
 * ends, sorted as Go's `sort.Slice` sorts them (ties included).
 */
export function serializeOVG(ovg: OVG): SerializedOVG {
  const sortedNodes = [...ovg.nodes];
  sortSlice(sortedNodes, nodeOrder);
  const sortedEdges = [...ovg.edges];
  sortSlice(sortedEdges, (a, b) =>
    a.from === b.from ? nodeOrder(a.to, b.to) : nodeOrder(a.from, b.from)
  );
  return {
    nodes: sortedNodes.length === 0 ? null : sortedNodes.map(at),
    edges:
      sortedEdges.length === 0
        ? null
        : sortedEdges.map((e) => ({ from: at(e.from), to: at(e.to) })),
  };
}

/**
 * Go's `(*OVG).UnmarshalJSON`: an OVG of the serialized nodes and edges. An edge whose end is
 * not a node is an error.
 */
export function deserializeOVG(serialized: SerializedOVG): OVG {
  const ovg = newOVG([]);
  const positionToNode = new PointMap<OVGNode>();
  for (const node of serialized.nodes ?? []) {
    const n = newOVGNode(newPoint(node.x, node.y));
    addOVGNodeUnchecked(ovg, n);
    positionToNode.set(n.point, n);
  }
  for (const edge of serialized.edges ?? []) {
    const fromNode = positionToNode.get(edge.from);
    const toNode = positionToNode.get(edge.to);
    if (fromNode === undefined || toNode === undefined) {
      throw new Error(
        `OVG edge references a missing endpoint: {${edge.from.x} ${edge.from.y}} -> {${edge.to.x} ${edge.to.y}}`
      );
    }
    connectOVG(ovg, fromNode, toNode);
  }
  return ovg;
}
