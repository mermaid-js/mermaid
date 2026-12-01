// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placementcost/cluster.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placementcost/cluster.go (d2 411e9ce52).

import type { Cluster, EdgeAbduction } from '../layoutgraph/cluster.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';

/**
 * The node outside the cluster that an abducted edge connects to, if it is placed in the
 * cluster's graph: an edge coming into the cluster comes from it, one leaving goes to it.
 */
function externalNodeOf(
  abduction: EdgeAbduction,
  currentGraph: Graph | undefined
): Node | undefined {
  let current: Node | undefined;
  if (abduction.originallyFrom === undefined && abduction.originallyTo !== undefined) {
    current = abduction.currentFrom;
  } else if (abduction.originallyTo === undefined && abduction.originallyFrom !== undefined) {
    current = abduction.currentTo;
  }
  return current?.topLeft !== undefined && current.graph === currentGraph ? current : undefined;
}

/**
 * Go's `clusterExactlyTwoExternalConnectedNodes`: the first two nodes outside the cluster that
 * its abducted edges connect to, and whether there are exactly two.
 */
export function clusterExactlyTwoExternalConnectedNodes(cluster: Cluster): {
  first: Node | undefined;
  second: Node | undefined;
  exactlyTwo: boolean;
} {
  const currentGraph = (cluster.nodes[0] as Node).graph;
  let first: Node | undefined;
  let second: Node | undefined;
  let moreThanTwo = false;
  for (const abduction of cluster.edgeAbductions) {
    const externalNode = externalNodeOf(abduction, currentGraph);
    if (externalNode === undefined || externalNode === first || externalNode === second) continue;
    if (first === undefined) first = externalNode;
    else if (second === undefined) second = externalNode;
    else moreThanTwo = true;
  }
  return { first, second, exactlyTwo: !moreThanTwo && first !== undefined && second !== undefined };
}
