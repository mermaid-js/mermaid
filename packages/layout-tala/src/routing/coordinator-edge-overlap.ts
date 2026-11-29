// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/coordinator.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/coordinator.go (d2 411e9ce52): whether
// routes may share a segment (`edgeCanOverlapEdges`, `directedEdgesCanOverlap`,
// `isVerticalOrHorizontalOverlap`). Route search (#1475) needs them. The rest of
// coordinator.go is #1476's and #1477's, in files named after it; the package README says
// which lines are whose.

import type { Point } from '../geo/point.ts';
import { isDirected } from '../layoutgraph/edge-arrows.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Node } from '../layoutgraph/node.ts';
import { isBidirectional, isUndirected } from '../layoutgraph/node-placement-access.ts';
import {
  equivalentStyles,
  matchingArrowheads,
  ownArrowheadsMatch,
} from '../layoutgraph/routing-access.ts';
import { intersects } from './geometry.ts';

const hasArrowheadLabel = (edge: Edge): boolean =>
  edge.targetArrowheadLabel !== undefined || edge.sourceArrowheadLabel !== undefined;

/**
 * Go's `directedEdgesCanOverlap`: directed edges may share a segment when they share their
 * source or target and agree on styles and arrowheads, with no arrowhead labels.
 */
export function directedEdgesCanOverlap(edge: Edge, others: readonly Edge[]): boolean {
  if (hasArrowheadLabel(edge)) return false;
  return others.every(
    (other) =>
      isDirected(other) &&
      (edge.from === other.from || edge.to === other.to) &&
      edge.sourceArrowhead === other.sourceArrowhead &&
      edge.targetArrowhead === other.targetArrowhead &&
      !hasArrowheadLabel(other) &&
      equivalentStyles(edge, other)
  );
}

/** Every other edge touches a member of the cluster (Go's `!hasNon…ClusterEdge`). */
function allInCluster(
  otherEdges: readonly Edge[],
  clusterNodes: ReadonlyMap<Node, boolean> | undefined
): boolean {
  if (clusterNodes === undefined || clusterNodes.size === 0) return false;
  return otherEdges.every((e) => clusterNodes.has(e.from) || clusterNodes.has(e.to));
}

/** The arrowheads allow sharing: all bidirectional and matching, or all undirected. */
function arrowheadsAllowSharing(edge: Edge, otherEdges: readonly Edge[]): boolean {
  if (isBidirectional(edge) && ownArrowheadsMatch(edge)) {
    return otherEdges.every((other) => isBidirectional(other) && matchingArrowheads(edge, other));
  }
  return isUndirected(edge) && otherEdges.every((other) => isUndirected(other));
}

/** One node is an end of every edge. */
function hasSharedNode(edge: Edge, otherEdges: readonly Edge[]): boolean {
  const counts = new Map<Node, number>();
  const count = (node: Node): void => {
    counts.set(node, (counts.get(node) ?? 0) + 1);
  };
  count(edge.from);
  count(edge.to);
  for (const other of otherEdges) {
    count(other.from);
    count(other.to);
  }
  const total = otherEdges.length + 1;
  return [...counts.values()].includes(total);
}

/**
 * Go's `edgeCanOverlapEdges`: `edge` may share a segment with all of `otherEdges`. Directed
 * edges go to `directedEdgesCanOverlap`; others need equal styles, no arrowhead labels,
 * arrowheads that allow it, and either one cluster or a node that every edge touches.
 */
export function edgeCanOverlapEdges(
  edge: Edge,
  otherEdges: readonly Edge[],
  sourceClusterNodes: ReadonlyMap<Node, boolean> | undefined,
  targetClusterNodes: ReadonlyMap<Node, boolean> | undefined
): boolean {
  if (otherEdges.length === 0) return true;
  if (isDirected(edge)) return directedEdgesCanOverlap(edge, otherEdges);
  if (hasArrowheadLabel(edge)) return false;
  for (const e of otherEdges) {
    if (hasArrowheadLabel(e) || !equivalentStyles(edge, e)) return false;
  }
  const isClusterEdge =
    allInCluster(otherEdges, sourceClusterNodes) || allInCluster(otherEdges, targetClusterNodes);
  if (!arrowheadsAllowSharing(edge, otherEdges)) return false;
  // Edges between table columns count as cluster edges here (the router treats them so).
  if (isClusterEdge) return true;
  return hasSharedNode(edge, otherEdges);
}

/** Go's `isVerticalOrHorizontalOverlap`: two parallel axis segments that meet. */
export function isVerticalOrHorizontalOverlap(
  start: Point,
  end: Point,
  otherStart: Point,
  otherEnd: Point
): boolean {
  const bothVertical = start.x === end.x && otherStart.x === otherEnd.x;
  const bothHorizontal = start.y === end.y && otherStart.y === otherEnd.y;
  return (bothVertical || bothHorizontal) && intersects(otherStart, otherEnd, start, end);
}
