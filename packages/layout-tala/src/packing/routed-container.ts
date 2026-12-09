// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/routed_container.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/routed_container.go (d2 411e9ce52):
// whether a routed container may take the smaller box bin packing proposes for it.
// `binPackCanUseRoutedContainerBox` and its decisions; the geometry is in
// routed-container-geometry.ts.

import type { Box } from '../geo/box.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { allDescendantNodesWithWorkGuard } from '../layoutgraph/graph-placement.ts';
import { canContain } from '../layoutgraph/node-fit-placement.ts';
import { isContainerNode } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import { modifierElementAdjustments } from '../layoutgraph/nodes-bounds.ts';
import type { WorkGuard } from '../limits/work.ts';
import { isRectangular } from '../shape/fit.ts';
import { binPackIsDescendantOf } from './guard.ts';
import {
  routedContainerBoxCovers,
  routedContainerBoxIsFinite,
  routedContainerEndpointKeepsSides,
  routedContainerRoutesStayInsideShrink,
} from './routed-container-geometry.ts';

/** Go's `routedContainerBoxDecision`. */
export type RoutedContainerBoxDecision =
  | 'deferToSideConstraints'
  | 'keepOriginalBox'
  | 'useProposedBox';

/** Go's `routedContainerDeferToSideConstraints`. */
export const ROUTED_CONTAINER_DEFER_TO_SIDE_CONSTRAINTS: RoutedContainerBoxDecision =
  'deferToSideConstraints';
/** Go's `routedContainerKeepOriginalBox`. */
export const ROUTED_CONTAINER_KEEP_ORIGINAL_BOX: RoutedContainerBoxDecision = 'keepOriginalBox';
/** Go's `routedContainerUseProposedBox`. */
export const ROUTED_CONTAINER_USE_PROPOSED_BOX: RoutedContainerBoxDecision = 'useProposedBox';

const KEEP = ROUTED_CONTAINER_KEEP_ORIGINAL_BOX;

/** The edges with an end at `root` or under it, in graph order, each once; `undefined` to keep. */
function affectedEdges(
  graph: Graph,
  root: Node,
  guard: WorkGuard
): { edges: Edge[]; set: Set<Edge> } | undefined {
  const descendants = new Set<Node>();
  for (const node of allDescendantNodesWithWorkGuard(graph, root, true, guard)) {
    guard.step();
    descendants.add(node);
  }
  const edges: Edge[] = [];
  const set = new Set<Edge>();
  for (const edge of graph.edges) {
    guard.step();
    const touches =
      edge.from === root ||
      edge.to === root ||
      descendants.has(edge.from) ||
      descendants.has(edge.to);
    if (!touches) continue;
    if (set.has(edge)) return undefined;
    set.add(edge);
    edges.push(edge);
  }
  return { edges, set };
}

/** The root's routed edges as a set; `undefined` when one is not at the root or not affected. */
function graphIncidentSet(
  root: Node,
  graphIncidentEdges: readonly Edge[],
  affected: ReadonlySet<Edge>,
  guard: WorkGuard
): Set<Edge> | undefined {
  const graphEdges = new Set<Edge>();
  for (const edge of graphIncidentEdges) {
    guard.step();
    if (edge.from !== root && edge.to !== root) return undefined;
    if (graphEdges.has(edge) || !affected.has(edge)) return undefined;
    graphEdges.add(edge);
  }
  return graphEdges;
}

/** Go's checks of the root's shape and of the proposed box against the original. */
function rootShapeAdmits(root: Node, original: Box): boolean {
  if (!isContainerNode(root) || !canContain(root) || !isRectangular(root.shape)) return false;
  const { dx, dy } = modifierElementAdjustments(root);
  if (dx !== 0 || dy !== 0) return false;
  if (!routedContainerBoxIsFinite(root) || !routedContainerBoxIsFinite(original)) return false;
  if (!routedContainerBoxCovers(original, root)) return false;
  const topLeft = root.topLeft;
  const originalTopLeft = original.topLeft;
  return !(
    root.fixedTopLeft !== undefined &&
    topLeft !== undefined &&
    originalTopLeft !== undefined &&
    (topLeft.x !== originalTopLeft.x || topLeft.y !== originalTopLeft.y)
  );
}

/** One edge of the root: attached on a side the proposed box keeps, to a node outside it. */
function rootEdgeAdmits(root: Node, original: Box, edge: Edge, guard: WorkGuard): boolean {
  const first = edge.points[0];
  const last = edge.points.at(-1);
  if (first === undefined || last === undefined) return false;
  if (edge.from === root) {
    guard.step();
    if (!routedContainerEndpointKeepsSides(original, root, first)) return false;
  }
  if (edge.to === root) {
    guard.step();
    if (!routedContainerEndpointKeepsSides(original, root, last)) return false;
  }
  const other = edge.from === root ? edge.to : edge.from;
  // A route to a descendant may leave and re-enter the proposed box even while its end at
  // the root stays attached.
  return !binPackIsDescendantOf(other, root, guard);
}

/** Go's loop over `root.Edges`: every root edge admits the box, and one has an end at it. */
function rootEdgesAdmit(
  root: Node,
  original: Box,
  graphEdges: ReadonlySet<Edge>,
  guard: WorkGuard
): boolean {
  let checkedEndpoint = false;
  const rootEdges = new Set<Edge>();
  for (const edge of root.edges) {
    guard.step();
    if (edge.from === edge.to || edge.points.length < 2) return false;
    if (!graphEdges.has(edge) || rootEdges.has(edge)) return false;
    rootEdges.add(edge);
    if (edge.from !== root && edge.to !== root) return false;
    checkedEndpoint = true;
    if (!rootEdgeAdmits(root, original, edge, guard)) return false;
  }
  return rootEdges.size === graphEdges.size && checkedEndpoint;
}

/**
 * Go's `binPackCanUseRoutedContainerBox`: whether the box now on `root` keeps every affected
 * routed segment and every route end at the root as they were in `original`. It is narrow on
 * purpose: a self-loop at the root, a route from the root to a descendant and a curved route
 * keep the original box. Without a route at the root, the ordinary side constraints decide.
 * The new box lies inside the old one, and every side a root end touches stays as it was.
 */
export function binPackCanUseRoutedContainerBox(
  graph: Graph,
  root: Node,
  original: Box,
  graphIncidentEdges: readonly Edge[],
  guard: WorkGuard
): RoutedContainerBoxDecision {
  guard.step();
  if (root.graph !== graph) return KEEP;
  // With no route at the root, the ordinary side constraints decide which coordinates the
  // wrapped box may change.
  if (graphIncidentEdges.length === 0) return ROUTED_CONTAINER_DEFER_TO_SIDE_CONSTRAINTS;
  if (root.topLeft === undefined || original.topLeft === undefined) return KEEP;
  const affected = affectedEdges(graph, root, guard);
  if (affected === undefined) return KEEP;
  const graphEdges = graphIncidentSet(root, graphIncidentEdges, affected.set, guard);
  if (graphEdges === undefined) return KEEP;
  if (!rootShapeAdmits(root, original)) return KEEP;
  if (!rootEdgesAdmit(root, original, graphEdges, guard)) return KEEP;
  const preserved = routedContainerRoutesStayInsideShrink(affected.edges, original, root, guard);
  return preserved ? ROUTED_CONTAINER_USE_PROPOSED_BOX : KEEP;
}
