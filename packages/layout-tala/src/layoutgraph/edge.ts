// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/edge.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/edge.go (d2 411e9ce52): the edge
// record, `NewEdge`, `isLoop` and `LabelMinDimensions`. The route, port and label geometry of
// an edge comes with the routing and labeling tickets (#1474 to #1478).

import type { Point } from '../geo/point.ts';
import { PADDING } from '../label/position.ts';
import type { EdgeStyle, Arrowhead } from './edge-style.ts';
import { ROOT_ID } from './id.ts';
import type { EntityId } from './id.ts';
import type { Label } from './label.ts';
import { addEdgeToNode, removeEdgeFromNode } from './node.ts';
import type { Node } from './node.ts';

/** Go's `layoutgraph.Edge`. */
export interface Edge {
  d2Id: string | undefined;
  /** 0 when unset: Go's graph constructors leave it so. */
  id: EntityId;
  from: Node;
  to: Node;
  points: Point[];
  /** The author wrote the arrow at the source only, and the adapter turned the edge round. */
  reversedForLayout: boolean;
  keepExplicit: boolean;
  sourceArrowhead: Arrowhead;
  targetArrowhead: Arrowhead;
  sourceArrowheadLabel: Label | undefined;
  targetArrowheadLabel: Label | undefined;
  /** Go `int`: the room the edge's label needs between its ends. */
  minWidth: number;
  minHeight: number;
  label: Label | undefined;
  labelPercentage: number;
  isCurve: boolean;
  fromTableColumnIndex: number | undefined;
  toTableColumnIndex: number | undefined;
  isInvisible: boolean;
  style: EdgeStyle;
  /** Go's unexported `hierarchyRankWeight`, used only while a hierarchy is ranked (#1468). */
  hierarchyRankWeight: number;
  hierarchyRankWeightSet: boolean;
}

/** Go's `NewEdge`. It does not join the edge to its nodes or to a graph. */
export function newEdge(from: Node, to: Node): Edge {
  return {
    d2Id: undefined,
    id: ROOT_ID,
    from,
    to,
    points: [],
    reversedForLayout: false,
    keepExplicit: false,
    sourceArrowhead: '',
    targetArrowhead: '',
    sourceArrowheadLabel: undefined,
    targetArrowheadLabel: undefined,
    minWidth: 0,
    minHeight: 0,
    label: undefined,
    labelPercentage: 0,
    isCurve: false,
    fromTableColumnIndex: undefined,
    toTableColumnIndex: undefined,
    isInvisible: false,
    style: {},
    hierarchyRankWeight: 0,
    hierarchyRankWeightSet: false,
  };
}

/** Go's `(*Edge).isLoop`. */
export function isLoop(edge: Edge): boolean {
  return edge.from === edge.to;
}

/** Go's `(*Edge).reconnect` (exported as `Reconnect`): moves one end to `endpoint`. */
export function reconnect(edge: Edge, endpoint: Node, isTo: boolean): void {
  removeEdgeFromNode(isTo ? edge.to : edge.from, edge);
  addEdgeToNode(endpoint, edge);
  if (isTo) edge.to = endpoint;
  else edge.from = endpoint;
}

/**
 * Go's `(*Edge).LabelMinDimensions`: the room for a label of `width` by `height` and for the
 * edge's arrowhead labels. Go converts each allowance to an integer by truncation.
 */
export function labelMinDimensions(
  edge: Edge,
  width: number,
  height: number
): { minWidth: number; minHeight: number; branchHeight: number } {
  let minWidth = width + 2 * PADDING;
  let minHeight = height + 2 * PADDING;
  let branchHeight = minHeight;
  for (const annotation of [edge.sourceArrowheadLabel, edge.targetArrowheadLabel]) {
    if (annotation === undefined) continue;
    const allowance = Math.trunc(Math.max(annotation.width, annotation.height) + PADDING);
    minWidth += allowance;
    minHeight += allowance;
    branchHeight += Math.trunc(annotation.height + PADDING);
  }
  return { minWidth, minHeight, branchHeight };
}
