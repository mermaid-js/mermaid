// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_hierarchy.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_hierarchy.go (d2 411e9ce52): the
// lanes of a hierarchy, `routingHierarchies`, `keepHierarchyLanes`, `newOVGForHierarchy`,
// `transpose`, `transformHierarchyOVGNodes`, `transposePortDirection` and
// `mirrorPortDirection`. The level points (`addHierarchyLevelNodes` and the functions it
// calls) are in ovg-hierarchy-levels.ts.

import { Orientation } from '../geo/orientation.ts';
import { log2 } from '../go-math/log.ts';
import { isHorizontalHierarchy } from '../hierarchy/orientation.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newHierarchy } from '../layoutgraph/hierarchy.ts';
import type { Hierarchy } from '../layoutgraph/hierarchy.ts';
import { compareEntityIds } from '../layoutgraph/id.ts';
import type { Node } from '../layoutgraph/node.ts';
import { hierarchyLevel, mirrorNode, transposeNode } from '../layoutgraph/node-routing.ts';
import { containerDirection } from '../layoutgraph/node-geometry.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import { sortFunc } from '../xsort/xsort.ts';
import { addCornerNodes, addNewBoundaryLayers } from './ovg-boundaries.ts';
import { newBuildOVG, reindexOccupiedPoints } from './ovg.ts';
import type { OVG } from './ovg.ts';
import { addHierarchyLevelNodes } from './ovg-hierarchy-levels.ts';
import { portOwners, setPortDirections, transformedDirections } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import { addNodesIntersections, addPorts } from './ovg-points.ts';
import type { OVGBuildGuard } from './ovg-resource.ts';
import { MAX_ROUTE_SEARCH_WORK_UNITS } from './route-search-guard.ts';
import { OVG_PADDING } from './tuning.ts';

/**
 * Go's `routingHierarchies`: the hierarchy whose lanes each node routes in. A hierarchy keeps
 * its placement lanes when their grid is affordable; a wide one across containers gets lanes
 * only for linked siblings, one group per hierarchy and container.
 */
export function routingHierarchies(graph: Graph, guard: OVGBuildGuard): Map<Node, Hierarchy> {
  const membership = new Map<Node, Hierarchy>();
  const whole = new Map<Hierarchy, boolean>();
  let needsLocalLanes = false;
  for (const node of graph.nodes) {
    guard.step();
    const h = node.hierarchy;
    if (h === undefined) continue;
    let keep = whole.get(h);
    if (keep === undefined) {
      keep = keepHierarchyLanes(h, node.container, graph.edges.length, guard);
      whole.set(h, keep);
      needsLocalLanes ||= !keep;
    }
    if (keep) membership.set(node, h);
  }
  if (needsLocalLanes) addLocalLanes(graph, whole, membership, guard);
  return membership;
}

/** A hierarchy's local lane groups, by the container they are in. */
type LaneGroups = Map<Hierarchy, Map<Node | undefined, Hierarchy>>;

/**
 * The second half of `routingHierarchies`: a local hierarchy for each hierarchy (that lost
 * its whole lanes) and container with an edge inside it, and its nodes.
 */
function addLocalLanes(
  graph: Graph,
  whole: ReadonlyMap<Hierarchy, boolean>,
  membership: Map<Node, Hierarchy>,
  guard: OVGBuildGuard
): void {
  const groups: LaneGroups = new Map();
  for (const edge of graph.edges) {
    guard.step();
    const { from, to } = edge;
    const h = from.hierarchy;
    if (isLoop(edge) || h === undefined || whole.get(h) === true) continue;
    if (h !== to.hierarchy || from.container !== to.container) continue;
    let byContainer = groups.get(h);
    if (byContainer === undefined) {
      byContainer = new Map();
      groups.set(h, byContainer);
    }
    if (!byContainer.has(from.container)) byContainer.set(from.container, newHierarchy());
  }
  for (const node of graph.nodes) {
    guard.step();
    const group = node.hierarchy && groups.get(node.hierarchy)?.get(node.container);
    if (group === undefined) continue;
    group.levels.set(node, hierarchyLevel(node));
    membership.set(node, group);
  }
}

/**
 * Go's `keepHierarchyLanes`: a hierarchy in one container keeps its lanes; one across
 * containers keeps them when the estimated search over their grid fits one search's budget.
 */
export function keepHierarchyLanes(
  h: Hierarchy,
  container: Node | undefined,
  edgeCount: number,
  guard: OVGBuildGuard
): boolean {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  let oneContainer = true;
  for (const n of h.levels.keys()) {
    guard.step();
    if (n.topLeft === undefined) {
      throw new Error('TALA routing hierarchy contains a node without a position');
    }
    oneContainer &&= n.container === container;
    left = Math.min(left, n.topLeft.x);
    top = Math.min(top, n.topLeft.y);
    right = Math.max(right, n.topLeft.x + n.width);
    bottom = Math.max(bottom, n.topLeft.y + n.height);
  }
  if (oneContainer) return true;
  // The footprint at the lane spacing, then one heap insertion per arrival direction per point
  // and arrow. The search guard charges the real work.
  const columns = 1 + Math.ceil((right - left) / OVG_PADDING);
  const rows = 1 + Math.ceil((bottom - top) / OVG_PADDING);
  const points = columns * rows;
  const heapLevels = 1 + Math.ceil(log2(points));
  const estimatedSearchWork = 2 * points * heapLevels * edgeCount;
  return estimatedSearchWork <= MAX_ROUTE_SEARCH_WORK_UNITS;
}

/**
 * Go's `newOVGForHierarchy`: the OVG of one hierarchy's lanes, built top to bottom. Its ports
 * are made first, since transposing changes a node's size and with it where its ports are. A
 * leftward or upward flow is mirrored first and a horizontal one transposed, and both are
 * undone before the OVG is returned.
 */
export function newOVGForHierarchy(graph: Graph, h: Hierarchy, guard: OVGBuildGuard): OVG {
  const { levels } = h;
  const nodes: Node[] = [];
  for (const n of levels.keys()) {
    guard.step();
    nodes.push(n);
  }
  guard.reserveSortWork(nodes.length);
  sortFunc(nodes, (a, b) => compareEntityIds(a.id, b.id));
  const ovg = newBuildOVG(nodes, guard);
  addPorts(ovg, graph, guard);
  // Descendants take their block's rank: only the blocks placed in ranks set the flow.
  const placementRoots: Node[] = [];
  for (const node of nodes) {
    guard.step();
    if (node.container === undefined || !levels.has(node.container)) placementRoots.push(node);
  }
  const flow = containerDirection(placementRoots[0] as Node);
  const mirrorX = flow === Orientation.Left;
  const mirrorY = flow === Orientation.Top;
  if (mirrorX || mirrorY) {
    guard.reserveHierarchyTransform(ovg, nodes.length);
    mirrorHierarchy(ovg, nodes, mirrorX, mirrorY);
  }
  try {
    buildTopToBottom(ovg, graph, h, nodes, placementRoots, guard);
  } finally {
    if (mirrorX || mirrorY) mirrorHierarchy(ovg, nodes, mirrorX, mirrorY);
  }
  return ovg;
}

/** The part of `newOVGForHierarchy` that runs on a flow mirrored to run down or right. */
function buildTopToBottom(
  ovg: OVG,
  graph: Graph,
  h: Hierarchy,
  nodes: readonly Node[],
  placementRoots: readonly Node[],
  guard: OVGBuildGuard
): void {
  guard.reserveWork(nodes.length);
  const horizontal = isHorizontalHierarchy(placementRoots);
  if (horizontal) {
    guard.reserveHierarchyTransform(ovg, ovg.nodesInsideBoundingBox.length);
    transposeOVG(ovg);
  }
  try {
    addNodesIntersections(ovg, graph, guard);
    addHierarchyLevelNodes(ovg, graph, h, guard);
    const { tl, br } = guard.ovgBoundingBox(ovg);
    addNewBoundaryLayers(ovg, graph, tl, br, guard);
    addCornerNodes(ovg, graph, tl, br, guard);
  } finally {
    if (horizontal) transposeOVG(ovg);
  }
}

/** Mirrors the hierarchy's nodes and its OVG's points over the axes (its own inverse). */
function mirrorHierarchy(ovg: OVG, nodes: readonly Node[], x: boolean, y: boolean): void {
  for (const node of nodes) mirrorNode(node, x, y);
  transformHierarchyOVGNodes(
    ovg,
    (node) => {
      if (x) node.point.x = -node.point.x;
      if (y) node.point.y = -node.point.y;
    },
    (direction) => mirrorPortDirection(direction, x, y)
  );
}

/**
 * Go's `(*OVG).transpose`: swaps the axes of each OVG point and owner role once (ports can be
 * listed more than once, so the port lists are not walked), and of the nodes in the bounds.
 */
export function transposeOVG(ovg: OVG): void {
  transformHierarchyOVGNodes(
    ovg,
    (node) => {
      const { x } = node.point;
      node.point.x = node.point.y;
      node.point.y = x;
    },
    transposePortDirection
  );
  for (const node of ovg.nodesInsideBoundingBox) transposeNode(node);
}

/** Go's `(*OVG).transformHierarchyOVGNodes`. */
export function transformHierarchyOVGNodes(
  ovg: OVG,
  transformPoint: (node: OVGNode) => void,
  transformDirection: (direction: Orientation) => Orientation
): void {
  for (const node of ovg.nodes) {
    transformPoint(node);
    for (const [owner, metadata] of portOwners(node)) {
      setPortDirections(
        node,
        owner,
        transformedDirections(metadata.directions, transformDirection)
      );
    }
  }
  reindexOccupiedPoints(ovg);
}

const TRANSPOSED: Readonly<Partial<Record<Orientation, Orientation>>> = {
  [Orientation.Top]: Orientation.Left,
  [Orientation.Bottom]: Orientation.Right,
  [Orientation.Left]: Orientation.Top,
  [Orientation.Right]: Orientation.Bottom,
  [Orientation.TopRight]: Orientation.BottomLeft,
  [Orientation.BottomLeft]: Orientation.TopRight,
};

/** Go's `transposePortDirection`. */
export function transposePortDirection(direction: Orientation): Orientation {
  return TRANSPOSED[direction] ?? direction;
}

const MIRRORED_X: Readonly<Partial<Record<Orientation, Orientation>>> = {
  [Orientation.Left]: Orientation.Right,
  [Orientation.Right]: Orientation.Left,
  [Orientation.TopLeft]: Orientation.TopRight,
  [Orientation.TopRight]: Orientation.TopLeft,
  [Orientation.BottomLeft]: Orientation.BottomRight,
  [Orientation.BottomRight]: Orientation.BottomLeft,
};

const MIRRORED_Y: Readonly<Partial<Record<Orientation, Orientation>>> = {
  [Orientation.Top]: Orientation.Bottom,
  [Orientation.Bottom]: Orientation.Top,
  [Orientation.TopLeft]: Orientation.BottomLeft,
  [Orientation.TopRight]: Orientation.BottomRight,
  [Orientation.BottomLeft]: Orientation.TopLeft,
  [Orientation.BottomRight]: Orientation.TopRight,
};

/** Go's `mirrorPortDirection`: over the y axis (`x`), then over the x axis (`y`). */
export function mirrorPortDirection(direction: Orientation, x: boolean, y: boolean): Orientation {
  let mirrored = direction;
  if (x) mirrored = MIRRORED_X[mirrored] ?? mirrored;
  if (y) mirrored = MIRRORED_Y[mirrored] ?? mirrored;
  return mirrored;
}
