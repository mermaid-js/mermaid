// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/graph.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/graph.go (d2 411e9ce52):
// `ComputeCellSize`.

import type { Graph } from './graph.ts';

/** Go's `minCellSize`. */
const MIN_CELL_SIZE = 10;

/**
 * Go's `(*Graph).ComputeCellSize`: the graph's cell size from its smallest and largest node
 * sides. Placement scores distances and gaps in cells.
 */
export function computeCellSize(graph: Graph): void {
  let minHeight = Infinity;
  let minWidth = Infinity;
  let maxHeight = -Infinity;
  let maxWidth = -Infinity;
  for (const node of graph.nodes) {
    minWidth = Math.min(minWidth, node.width);
    minHeight = Math.min(minHeight, node.height);
    maxWidth = Math.max(maxWidth, node.width);
    maxHeight = Math.max(maxHeight, node.height);
  }
  const minLength = Math.min(minWidth, minHeight);
  const maxLength = Math.max(maxWidth, maxHeight);
  if (maxLength < 3.0 * minLength) graph.cellSize = Math.ceil(maxLength);
  else graph.cellSize = Math.ceil((3.0 * minLength) / 2.0);
  graph.cellSize = Math.max(graph.cellSize, MIN_CELL_SIZE);
}
