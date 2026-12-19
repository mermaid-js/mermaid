// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/brandes_kopf_test.go),
// Copyright 2022 Terrastruct Inc.

// Test helpers for the Brandes-Köpf specs, from d2
// d2layouts/d2talalayout/internal/hierarchy/brandes_kopf_test.go (d2 411e9ce52):
// `buildHierarchicalGraph`, `mustCreateAlignmentNodes` and `mustMarkConflicts`.
// cspell:ignore Köpf

import { Orientation } from '../../geo/orientation.ts';
import { newPoint } from '../../geo/point.ts';
import { addNode } from '../../layoutgraph/graph-validation.ts';
import { connect, newGraph } from '../../layoutgraph/graph.ts';
import { newHierarchy } from '../../layoutgraph/hierarchy.ts';
import { newNode } from '../../layoutgraph/node.ts';
import type { Node } from '../../layoutgraph/node.ts';
import { sortSlice } from '../../go-sort/index.ts';
import { markConflicts } from '../brandes-kopf-compaction.ts';
import type { Conflicts } from '../brandes-kopf-compaction.ts';
import { createAlignmentNodes } from '../brandes-kopf-nodes.ts';
import type { AlignmentNode } from '../brandes-kopf-nodes.ts';
import { initializeRanks, levelNodes } from '../crossing.ts';
import type { ByLevel } from '../crossing.ts';
import {
  connectPlacementNodes,
  createPlacementNodes,
  groupPlacementNodesByLevel,
} from '../placement-levels.ts';

/** Go's `mustCreateAlignmentNodes`, with `Placement{}` (no compact spacing). */
export function mustCreateAlignmentNodes(
  byLevel: ByLevel,
  vertical: Orientation,
  horizontal: Orientation
): AlignmentNode[] {
  return createAlignmentNodes(byLevel, vertical, horizontal, false);
}

/** Go's `mustMarkConflicts`: the conflicts of the top-left sweep. */
export function mustMarkConflicts(byLevel: ByLevel): Conflicts {
  return markConflicts(mustCreateAlignmentNodes(byLevel, Orientation.Top, Orientation.Left));
}

/**
 * Go's `buildHierarchicalGraph`: a, b, c on level 0; d, e on level 1; f, g on level 2;
 * a→d, b→d, c→e, c→g, d→f, d→g. Each level is ordered by x.
 */
export function buildHierarchicalGraph(): ByLevel {
  const graph = newGraph();
  const hierarchy = newHierarchy();
  const specs = [
    [50, 0, 0, 0],
    [45, 100, 0, 0],
    [50, 200, 0, 0],
    [50, 0, 100, 1],
    [30, 100, 100, 1],
    [75, 0, 200, 2],
    [50, 100, 200, 2],
  ] as const;
  const nodes = specs.map(([width, x, y, level], i) => {
    const node = addNode(graph, newNode(i + 1, width, 50));
    node.topLeft = newPoint(x, y);
    hierarchy.levels.set(node, level);
    node.hierarchy = hierarchy;
    return node;
  });
  const [a, b, c, d, e, f, g] = nodes as [Node, Node, Node, Node, Node, Node, Node];
  connect(graph, a, d);
  connect(graph, b, d);
  connect(graph, c, e);
  connect(graph, c, g);
  connect(graph, d, f);
  connect(graph, d, g);
  const pns = createPlacementNodes(graph, graph.nodes, undefined);
  connectPlacementNodes(graph, pns);
  const byLevel = groupPlacementNodesByLevel(pns);
  for (let l = 0; l < byLevel.size; l++) {
    sortSlice(
      levelNodes(byLevel, l),
      (p, q) => (p.graphNode?.topLeft?.x ?? 0) < (q.graphNode?.topLeft?.x ?? 0)
    );
  }
  initializeRanks(byLevel);
  return byLevel;
}
