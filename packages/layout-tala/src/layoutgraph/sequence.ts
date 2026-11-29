// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/sequence.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/sequence.go (d2 411e9ce52): the
// sequence record and `isActive`. Laying a sequence out is in sequence-geometry.ts (#1488) and
// node-sequences.ts, finding sequences in grouping/ (#1467).

import type { EdgeAbduction } from './cluster.ts';
import type { Graph } from './graph.ts';
import type { Node } from './node.ts';

/** Go's `layoutgraph.Sequence`: a chain of nodes laid out as one unit. */
export interface Sequence {
  vessel: Node;
  nodes: Node[];
  graph: Graph | undefined;
  edgeAbductions: EdgeAbduction[];
  container: Node | undefined;
}

/** Go's `(*Sequence).isActive`: the sequence's vessel is in a graph. */
export function isActiveSequence(sequence: Sequence | undefined): boolean {
  return sequence?.vessel.graph !== undefined;
}
