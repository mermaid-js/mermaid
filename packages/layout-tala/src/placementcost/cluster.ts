// Ported from d2 d2layouts/d2talalayout/internal/placementcost/cluster.go (d2 411e9ce52).

import type { Cluster } from '../layoutgraph/cluster.ts';
import type { Node } from '../layoutgraph/node.ts';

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
    let externalNode: Node | undefined;
    if (abduction.originallyFrom === undefined && abduction.originallyTo !== undefined) {
      // an edge coming into the cluster
      const current = abduction.currentFrom;
      if (current?.topLeft !== undefined && current.graph === currentGraph) externalNode = current;
    } else if (abduction.originallyTo === undefined && abduction.originallyFrom !== undefined) {
      // an edge exiting from the cluster
      const current = abduction.currentTo;
      if (current?.topLeft !== undefined && current.graph === currentGraph) externalNode = current;
    }
    if (externalNode === undefined || externalNode === first || externalNode === second) continue;
    if (first === undefined) {
      first = externalNode;
      continue;
    }
    if (second === undefined) {
      second = externalNode;
      continue;
    }
    moreThanTwo = true;
  }
  return { first, second, exactlyTwo: !moreThanTwo && first !== undefined && second !== undefined };
}
