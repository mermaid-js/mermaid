// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/proximity/common_uncle.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/proximity/common_uncle.go (d2 411e9ce52):
// `CommonUncleSiblings`.

import { containerRdfsOrder } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { adjacent } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import { UNBOUNDED_WORK } from '../layoutgraph/work.ts';
import { compareNumbers } from '../go-sort/index.ts';
import { sortFunc } from '../xsort/index.ts';

/**
 * Edges are visited together for each sibling, so a repeated sibling is always the last
 * member of its group.
 */
function addCousin(siblings: Node[], node: Node): void {
  if (siblings.length === 0 || siblings[siblings.length - 1] !== node) siblings.push(node);
}

/** A new group for `uncle`, which keeps the place it was first seen in across the graph. */
function firstCousins(firstSeen: Map<Node, number>, uncle: Node): Node[] {
  if (!firstSeen.has(uncle)) firstSeen.set(uncle, firstSeen.size);
  return [];
}

/** Part of Go's `CommonUncleSiblings`: the siblings' groups by uncle, in first-seen order. */
function collectUncles(
  graph: Graph,
  container: Node,
  uncleToCousins: Map<Node, Node[]>,
  firstSeen: Map<Node, number>
): Node[] {
  const orderedUncles: Node[] = [];
  for (const node of graph.containers.get(container) ?? []) {
    for (const edge of node.edges) {
      const uncle = adjacent(node, edge);
      if (uncle.container !== container.container) continue;
      let siblings = uncleToCousins.get(uncle);
      if (siblings === undefined) {
        siblings = firstCousins(firstSeen, uncle);
        orderedUncles.push(uncle);
        uncleToCousins.set(uncle, siblings);
      }
      addCousin(siblings, node);
    }
  }
  return orderedUncles;
}

/** Part of Go's `CommonUncleSiblings`: each sibling keeps the largest group it is in. */
function recordLargestGroups(
  common: Map<Node, Node[]>,
  uncleToCousins: Map<Node, Node[]>,
  orderedUncles: readonly Node[]
): void {
  for (const uncle of orderedUncles) {
    const siblings = uncleToCousins.get(uncle) as Node[];
    if (siblings.length < 2) continue;
    for (const sibling of siblings) {
      const existing = common.get(sibling);
      if (existing === undefined || existing.length < siblings.length) {
        common.set(sibling, siblings);
      }
    }
  }
}

/**
 * Go's `proximity.CommonUncleSiblings`: for each node, the largest set of its siblings that
 * connect to one node at their parent's level. Placement uses it as a proximity hint.
 */
export function commonUncleSiblings(graph: Graph): Map<Node, Node[]> {
  const uncleToCousins = new Map<Node, Node[]>();
  const common = new Map<Node, Node[]>();
  const firstSeen = new Map<Node, number>();
  for (const container of containerRdfsOrder(graph, undefined, UNBOUNDED_WORK)) {
    const orderedUncles = collectUncles(graph, container, uncleToCousins, firstSeen);
    // Equal-sized groups keep the first destination found across the graph. Only
    // destinations in this container can win.
    sortFunc(orderedUncles, (a, b) =>
      compareNumbers(firstSeen.get(a) as number, firstSeen.get(b) as number)
    );
    recordLargestGroups(common, uncleToCousins, orderedUncles);
    uncleToCousins.clear();
  }
  return common;
}
