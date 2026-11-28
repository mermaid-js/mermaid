// Ported from d2 d2layouts/d2talalayout/internal/grouping/clusters.go (d2 411e9ce52):
// `averageClusterDimensions` and `PaddingBetween`. The rest of the file comes with #1467.

import { round } from '../go-math/index.ts';
import { PADDING } from '../label/position.ts';
import { ROW } from '../layoutgraph/cluster.ts';
import type { Cluster } from '../layoutgraph/cluster.ts';
import { NODE_GAP } from '../layoutgraph/geometry-gaps.ts';
import { distanceTo } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';

/** Go's `averageClusterDimensions`: the members' mean width and height, rounded. */
function averageClusterDimensions(cluster: Cluster): { width: number; height: number } {
  let width = 0;
  let height = 0;
  for (const node of cluster.nodes) {
    width += node.width;
    height += node.height;
  }
  const count = cluster.nodes.length;
  return { width: round(width / count), height: round(height / count) };
}

/** Go's `grouping.PaddingBetween`: the room between neighbouring members of a cluster. */
export function paddingBetween(cluster: Cluster, considerPositions: boolean): number {
  const { width: averageWidth, height: averageHeight } = averageClusterDimensions(cluster);
  let hasIcon = false;
  let maxLabelWidth = 0;
  let maxLabelHeight = 0;
  for (const node of cluster.nodes) {
    hasIcon = hasIcon || node.icon !== undefined;
    if (node.label !== undefined) {
      maxLabelWidth = Math.max(maxLabelWidth, node.label.width);
      maxLabelHeight = Math.max(maxLabelHeight, node.label.height);
    }
  }
  let given: number;
  if (cluster.arrangement === ROW) {
    given = Math.max(NODE_GAP, Math.ceil(averageWidth) * 0.1);
    if (hasIcon) given = Math.max(given, 2 * PADDING + maxLabelWidth);
  } else {
    given = Math.max(NODE_GAP, Math.ceil(averageHeight) * 0.1);
    if (hasIcon) given = Math.max(given, 2 * PADDING + maxLabelHeight);
  }
  if (considerPositions) {
    let total = 0;
    for (let index = 0; index < cluster.nodes.length - 1; index++) {
      total += distanceTo(cluster.nodes[index] as Node, cluster.nodes[index + 1] as Node, true);
    }
    const positionedPadding = total / (cluster.nodes.length - 1);
    if (positionedPadding > 0) return round(Math.min(positionedPadding, given));
  }
  return round(given);
}
