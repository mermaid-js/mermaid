// Ported from d2 d2layouts/d2talalayout/internal/placementcost/edge_length.go (d2 411e9ce52):
// the penalties of `evaluateNodeEdgeLength` for an edge whose end is a cluster. Go writes the
// penalties for the node's side and for the adjacent side out twice; the two are the same with
// the roles swapped, so the port has one function.

import { Orientation } from '../geo/orientation.ts';
import { COLUMN, ROW } from '../layoutgraph/cluster.ts';
import { graphTurnCost } from '../layoutgraph/graph-costs.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { center, orientation } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import { clusterExactlyTwoExternalConnectedNodes } from './cluster.ts';

/** The cost of one edge so far; the penalties are added one after the other, as Go adds them. */
export interface DistanceSum {
  distance: number;
}

const ABOVE: readonly Orientation[] = [Orientation.TopLeft, Orientation.Top, Orientation.TopRight];
const BELOW: readonly Orientation[] = [
  Orientation.BottomLeft,
  Orientation.Bottom,
  Orientation.BottomRight,
];
const LEFT_OF: readonly Orientation[] = [
  Orientation.TopLeft,
  Orientation.Left,
  Orientation.BottomLeft,
];
const RIGHT_OF: readonly Orientation[] = [
  Orientation.TopRight,
  Orientation.Right,
  Orientation.BottomRight,
];

/** A cluster should not have both its external nodes on the same side. */
function sameSidePenalty(
  arrangement: string,
  otherDirection: Orientation,
  thisDirection: Orientation,
  penalty: number,
  sum: DistanceSum
): void {
  let sides: readonly (readonly Orientation[])[] = [];
  if (arrangement === ROW) sides = [ABOVE, BELOW];
  else if (arrangement === COLUMN) sides = [LEFT_OF, RIGHT_OF];
  for (const side of sides) {
    if (side.includes(otherDirection)) {
      if (side.includes(thisDirection)) sum.distance += penalty;
      return;
    }
  }
}

/**
 * The penalties for an edge end at cluster `self`, with `other` at the far end. `edgeDir` is
 * the direction of the edge from the scored node's replacement to the adjacent one.
 */
export function clusterEndPenalties(
  sum: DistanceSum,
  graph: Graph,
  self: Node,
  other: Node,
  edgeDir: Orientation,
  badClusterArrangementPenalty: number
): void {
  const cluster = self.cluster;
  if (cluster === undefined) return;
  if (cluster.arrangement === ROW) {
    if (edgeDir === Orientation.Left || edgeDir === Orientation.Right) {
      sum.distance += badClusterArrangementPenalty * 2;
    }
  } else if (
    cluster.arrangement === COLUMN &&
    (edgeDir === Orientation.Top || edgeDir === Orientation.Bottom)
  ) {
    sum.distance += badClusterArrangementPenalty * 2;
  }

  // This is a unique penalty because otherwise, two nodes could sit above the cluster (if it
  // is a row) and avoid all other penalties (including symmetry).
  const thisClusterDirection = orientation(cluster.vessel, other);
  const { first, second, exactlyTwo } = clusterExactlyTwoExternalConnectedNodes(cluster);
  if (exactlyTwo) {
    const otherClusterNode = (first === other ? second : first) as Node;
    const otherClusterDirection = orientation(cluster.vessel, otherClusterNode);
    // Penalize being on the same side as the other external node.
    sameSidePenalty(
      cluster.arrangement,
      otherClusterDirection,
      thisClusterDirection,
      badClusterArrangementPenalty,
      sum
    );
  }

  // Reward being aligned with the center when on the right side.
  let cost = graphTurnCost(graph);
  if (cluster.arrangement === ROW) {
    if (thisClusterDirection === Orientation.Top || thisClusterDirection === Orientation.Bottom) {
      cost = Math.abs(center(cluster.vessel).x - center(other).x);
    }
  } else if (
    cluster.arrangement === COLUMN &&
    (thisClusterDirection === Orientation.Right || thisClusterDirection === Orientation.Left)
  ) {
    cost = Math.abs(center(cluster.vessel).y - center(other).y);
  }
  sum.distance += cost;
}
