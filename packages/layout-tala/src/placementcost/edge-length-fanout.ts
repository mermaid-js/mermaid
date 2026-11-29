// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placementcost/edge_length_fanout.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placementcost/edge_length_fanout.go
// (d2 411e9ce52): `nodeEdgeLengthTerm`, `edgeLengthTermValue` and `sumNodeEdgeLengths`.
//
// Go evaluates the node terms of a large graph on helper goroutines and then sums them in node
// order, so the sum does not depend on who evaluated a term. The port has no threads and
// evaluates every term in node order (`edgeLengthWorkerCount`, `edgeLengthHelpers` and the
// batch type are not ported).

// cspell:ignore goroutines

import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import { nodeEdgeLength } from './edge-length.ts';
import type { EdgeLengthOptions } from './edge-length.ts';
import { columnCrossingCost, nodeSymmetryWith } from './symmetry.ts';

/**
 * Go's `edgeLengthTermValue`: combines a node's parts into its EdgeLength term. Every
 * evaluation path combines through this one function, so the floating-point operations are the
 * same everywhere. Plain IEEE arithmetic, never fused (D774).
 */
export function edgeLengthTermValue(
  nl: number,
  columnCrossing: number,
  symmetry: number,
  symmetryCost: number,
  edges: number
): number {
  let term = nl;
  term += columnCrossing;
  term -= symmetry * symmetryCost * edges;
  return term;
}

/** Go's `nodeEdgeLengthTerm`: node `n`'s contribution to EdgeLength. */
export function nodeEdgeLengthTerm(
  n: Node,
  options: EdgeLengthOptions,
  symmetryCost: number
): number {
  const nl = nodeEdgeLength(n, options);
  if (options.includeNodeSizes !== true) return nl;
  const columnCrossing = columnCrossingCost(n, options.edgeAbductions);
  const symmetry = nodeSymmetryWith(n, options.edgeAbductions, true);
  return edgeLengthTermValue(nl, columnCrossing, symmetry, symmetryCost, n.edges.length);
}

/** Go's `sumNodeEdgeLengths`: every node's EdgeLength term, summed in node order. */
export function sumNodeEdgeLengths(graph: Graph, options: EdgeLengthOptions): number {
  const symmetryCost = graph.cellSize;
  let totalSum = 0;
  for (const n of graph.nodes) totalSum += nodeEdgeLengthTerm(n, options, symmetryCost);
  return totalSum;
}
