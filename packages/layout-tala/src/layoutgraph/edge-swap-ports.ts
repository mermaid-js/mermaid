// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/edge.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/edge.go (d2 411e9ce52): what
// routing's port swapping (#1477, routing/swap-ports*.ts) reads of an edge and Go has in
// edge.go: `isTreeEdge` (Go's exported `IsTreeEdge` of routing_access.go).

import type { Edge } from './edge.ts';

/** Go's `(*Edge).isTreeEdge`: an end of the edge is a node of a tree of its graph. */
export function isTreeEdge(edge: Edge): boolean {
  if (edge.from.graph?.nodeToTree.has(edge.from) === true) return true;
  return edge.to.graph?.nodeToTree.has(edge.to) === true;
}
