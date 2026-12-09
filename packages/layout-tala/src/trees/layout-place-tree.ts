// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/trees/layout.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/trees/layout.go (d2 411e9ce52): the placement
// of one tree: `invertOrientationToBottom`, `constructToOrientation`,
// `treePlacementFixedOrigin`, `placeAtOrientationGuarded`, `normalizedAspectRatio`,
// `placeTree` and `positionTreeEdgeLabels`. `Place` and the loop over the trees are in
// layout.ts.
//
// Go's `guard.Check()` and `guard.Finish()` only poll the context, which the port does not
// have, so they are gone.

import { Orientation } from '../geo/orientation.ts';
import { getOpposite } from '../geo/orientation-methods.ts';
import type { Point } from '../geo/point.ts';
import { round } from '../go-math/index.ts';
import { boundingBox } from '../layoutgraph/bounds.ts';
import { isCandidateRejection } from '../layoutgraph/errors.ts';
import { direction as graphDirection } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { nodeFixedOrigin } from '../layoutgraph/node-fit.ts';
import { effectiveContainer } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import { contextWithTransactionWorkGuard } from '../layoutgraph/run-context.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import {
  addOp,
  clearTransaction,
  commitTransaction,
  newRequestTransaction,
  rollbackTransaction,
  updateTransactionState,
} from '../layoutgraph/transaction.ts';
import type { Transaction } from '../layoutgraph/transaction.ts';
import type { Tree } from '../layoutgraph/tree.ts';
import type { WorkGuard } from '../limits/work.ts';
import {
  centerAlignChildren,
  DIRECTION_PENALTY,
  flip,
  offsetSubtree,
  setOrientation,
  swapDimensions,
  validateBottomOrientation,
} from './geometry.ts';
import { positionEdgeLabels } from './geometry-labels.ts';
import { layoutTree } from './geometry-layout.ts';
import {
  isIsolatedTreeGuarded,
  reconnectTreeGuarded,
  treeDescendants,
  treePreprocessBadState,
} from './preprocess-helpers.ts';
import { INWARDS, requireSentinelEdge, requireTopLeft, treeEdgeDirection } from './types.ts';

/**
 * Go's `invertOrientationToBottom`: turns `t` so that code written for `Bottom` works for
 * `orientation`. Calling it again afterwards turns it back.
 */
function invertOrientationToBottom(t: Tree, orientation: Orientation, guard: WorkGuard): void {
  if (orientation === Orientation.Top) {
    flip(t, guard);
  } else if (orientation === Orientation.Right) {
    swapDimensions(t, guard);
  } else if (orientation === Orientation.Left) {
    swapDimensions(t, guard);
    flip(t, guard);
  }
}

/** Go's `constructToOrientation`: lays `placementTree` out toward `orientation`. */
function constructToOrientation(
  placementTree: Tree,
  orientation: Orientation,
  guard: WorkGuard
): void {
  setOrientation(placementTree, orientation, guard);
  invertOrientationToBottom(placementTree, orientation, guard);
  layoutTree(placementTree, guard);
  centerAlignChildren(placementTree, guard);
  invertOrientationToBottom(placementTree, orientation, guard);
}

/** Go's `treePlacementFixedOrigin`: the fixed origin of the first pinned node of `container`. */
function treePlacementFixedOrigin(
  graph: Graph,
  container: Node | undefined,
  guard: WorkGuard
): Point | undefined {
  for (const node of graph.nodes) {
    guard.step();
    if (effectiveContainer(node) !== container) continue;
    const point = nodeFixedOrigin(node);
    if (point !== undefined) return point;
  }
  return undefined;
}

/** The closures of Go's `placeAtOrientationGuarded`. */
interface OrientationMoves {
  positionOf(n: Node): number;
  moveTree(from: number, to: number): void;
  isFurtherOut(a: number, b: number): boolean;
}

function orientationMoves(
  placementTree: Tree,
  orientation: Orientation,
  guard: WorkGuard
): OrientationMoves {
  return {
    positionOf(n) {
      const topLeft = requireTopLeft(n);
      if (orientation === Orientation.Left) return topLeft.x;
      if (orientation === Orientation.Right) return topLeft.x + n.width;
      if (orientation === Orientation.Top) return topLeft.y;
      return topLeft.y + n.height;
    },
    moveTree(from, to) {
      let dx = 0.0;
      let dy = 0.0;
      if (orientation === Orientation.Left || orientation === Orientation.Right) {
        dx = round(to - from);
      } else if (orientation === Orientation.Top || orientation === Orientation.Bottom) {
        dy = round(to - from);
      }
      for (const child of placementTree.children) {
        guard.step();
        offsetSubtree(child, dx, dy, guard);
      }
    },
    isFurtherOut(a, b) {
      if (orientation === Orientation.Left || orientation === Orientation.Top) return a < b;
      return a > b;
    },
  };
}

/** Step 0 of Go's `placeAtOrientationGuarded`: the outermost position of the other nodes. */
function borderPositionOf(
  graph: Graph,
  isNodeOfTree: ReadonlySet<Node>,
  rootPosition: number,
  moves: OrientationMoves,
  guard: WorkGuard
): number {
  let borderPosition = rootPosition;
  for (const n of graph.nodes) {
    guard.step();
    if (n.topLeft === undefined) {
      throw treePreprocessBadState('tree placement encountered an incomplete graph node');
    }
    if (!isNodeOfTree.has(n)) {
      const position = moves.positionOf(n);
      if (moves.isFurtherOut(position, borderPosition)) borderPosition = position;
    }
  }
  return borderPosition;
}

/** Step 1 of Go's `placeAtOrientationGuarded`: a tree node left of or above a fixed origin. */
function hasNodeBeforeOrigin(
  placementNodes: readonly Tree[],
  fixedOrigin: Point,
  guard: WorkGuard
): boolean {
  for (const tree of placementNodes) {
    guard.step();
    const topLeft = requireTopLeft(tree.node);
    if (topLeft.x < fixedOrigin.x || topLeft.y < fixedOrigin.y) return true;
  }
  return false;
}

/** Step 2 of Go's `placeAtOrientationGuarded`: the trials next to each obstacle. */
function tryObstaclePositions(
  txn: Transaction,
  obstaclePositions: readonly number[],
  rootPosition: number,
  best: { position: number; distance: number },
  moves: OrientationMoves,
  guard: WorkGuard
): void {
  for (const obstaclePosition of obstaclePositions) {
    guard.step();
    // 2c. Try moving the tree next to the obstacle.
    addOp(txn, () => {
      moves.moveTree(best.position, obstaclePosition);
    });
    // 2d. Undo if it overlaps or is too close to other nodes.
    let rejection: ReturnType<typeof commitTransaction>;
    try {
      rejection = commitTransaction(txn);
    } catch (error) {
      clearTransaction(txn);
      throw error;
    }
    if (rejection !== undefined && isCandidateRejection(rejection)) {
      clearTransaction(txn);
      continue;
    }
    // 2e. Keep the position if it is closer to the root, else undo the move.
    const obstacleDistance = Math.abs(obstaclePosition - rootPosition);
    if (obstacleDistance < best.distance) {
      best.position = obstaclePosition;
      best.distance = obstacleDistance;
      try {
        updateTransactionState(txn);
      } catch (error) {
        clearTransaction(txn);
        throw error;
      }
    } else {
      rollbackTransaction(txn);
    }
    clearTransaction(txn);
  }
}

/**
 * Go's `placeAtOrientationGuarded`: moves `placementTree`, laid out toward `orientation`, to
 * the border of the other nodes, then as close to its root as it fits. Returns the distance
 * from the root's position (infinite when a fixed origin rules the border out).
 */
function placeAtOrientationGuarded(
  ctx: RunContext,
  graph: Graph,
  placementTree: Tree | undefined,
  orientation: Orientation,
  guard: WorkGuard
): number {
  const stageCtx = contextWithTransactionWorkGuard(ctx, guard);
  if (placementTree?.node.topLeft === undefined) {
    throw treePreprocessBadState('tree placement encountered an incomplete placement tree');
  }
  const moves = orientationMoves(placementTree, orientation, guard);
  // 0. The root position and the border position.
  const rootPosition = moves.positionOf(placementTree.node);
  const descendants = treeDescendants(placementTree, guard);
  const isNodeOfTree = new Set<Node>([placementTree.node]);
  for (const descendant of descendants) {
    guard.step();
    isNodeOfTree.add(descendant.node);
  }
  const borderPosition = borderPositionOf(graph, isNodeOfTree, rootPosition, moves, guard);
  // 1. Move the tree to the border. The trials start here, where nothing overlaps.
  const best = { position: borderPosition, distance: Math.abs(borderPosition - rootPosition) };
  moves.moveTree(0, borderPosition);
  // With fixed nodes in the container, the first placement has no coordinate before the origin.
  const fixedOrigin = treePlacementFixedOrigin(
    graph,
    effectiveContainer(placementTree.node),
    guard
  );
  if (
    fixedOrigin !== undefined &&
    hasNodeBeforeOrigin([placementTree, ...descendants], fixedOrigin, guard)
  ) {
    best.distance = Infinity;
  }
  // 2a. The nodes between the root and the border give placements closer to the root.
  const obstaclePositions: number[] = [];
  for (const n of graph.nodes) {
    guard.step();
    if (isNodeOfTree.has(n)) continue;
    const position = moves.positionOf(n);
    if (
      moves.isFurtherOut(borderPosition, position) &&
      moves.isFurtherOut(position, rootPosition)
    ) {
      obstaclePositions.push(position);
    }
  }
  // 2b. The root position is an option too; the border was the start.
  obstaclePositions.push(rootPosition);
  const txn = newRequestTransaction(graph, stageCtx, {});
  tryObstaclePositions(txn, obstaclePositions, rootPosition, best, moves, guard);
  return best.distance;
}

/**
 * Go's `normalizedAspectRatio`: the graph's aspect ratio, or its inverse, whichever is at
 * least 1. Go charges the walk of `BoundingBox`, which takes no guard, first: a unit per node
 * pair and per route point. `add(n)` charges `n` units as `n` calls of `step()` do.
 */
function normalizedAspectRatio(graph: Graph, guard: WorkGuard): number {
  for (const node of graph.nodes) {
    guard.step();
    if (node.topLeft === undefined) {
      throw treePreprocessBadState('tree placement encountered an incomplete graph node');
    }
    guard.add(graph.nodes.length);
  }
  for (const edge of graph.edges) {
    guard.step();
    guard.add(edge.points.length);
  }
  const box = boundingBox(graph);
  if (box === undefined) {
    throw treePreprocessBadState('tree placement could not compute a graph bounding box');
  }
  const width = box.br.x - box.tl.x;
  const height = box.br.y - box.tl.y;
  if (width >= height) return width / height;
  return height / width;
}

const DEFAULT_ORDER: readonly Orientation[] = [
  Orientation.Bottom,
  Orientation.Top,
  Orientation.Left,
  Orientation.Right,
];

/** The container direction `placeTree` favours, against an incoming branch of a fixed root. */
function favouredDirection(
  graph: Graph,
  placementTree: Tree,
  container: Node | undefined,
  isIsolatedTree: boolean,
  guard: WorkGuard
): Orientation {
  let direction = graphDirection(graph, container);
  if (
    direction !== Orientation.NONE &&
    isIsolatedTree &&
    placementTree.node.fixedTopLeft !== undefined
  ) {
    // The orientation places the neighbours relative to the fixed root, so an incoming branch
    // sits upstream of the root.
    let incoming = placementTree.children.length > 0;
    for (const child of placementTree.children) {
      guard.step();
      if (treeEdgeDirection(placementTree.node, requireSentinelEdge(child)) !== INWARDS) {
        incoming = false;
        break;
      }
    }
    if (incoming) direction = getOpposite(direction);
  }
  return direction;
}

/** Step 2 of Go's `placeTree` with more than one placed side: tries each orientation. */
function bestOrientationOf(
  ctx: RunContext,
  graph: Graph,
  placementTree: Tree,
  order: readonly Orientation[],
  direction: Orientation,
  guard: WorkGuard
): Orientation {
  let bestOrientation: Orientation = Orientation.TopLeft;
  let bestDistance = Infinity;
  let bestRatio = Infinity;
  for (const orientation of order) {
    guard.step();
    constructToOrientation(placementTree, orientation, guard);
    let distance = placeAtOrientationGuarded(ctx, graph, placementTree, orientation, guard);
    const ratio = normalizedAspectRatio(graph, guard);
    // Slightly favour the container direction.
    if (orientation !== direction) distance += DIRECTION_PENALTY;
    if (distance < bestDistance) {
      bestOrientation = orientation;
      bestDistance = distance;
      bestRatio = ratio;
    } else if (distance === bestDistance && ratio < bestRatio) {
      // Break ties with the ratio closest to 1 (most square).
      bestOrientation = orientation;
      bestRatio = ratio;
    }
  }
  return bestOrientation;
}

/**
 * Go's `placeTree`: puts `placementTree` back into `graph` in its best orientation, the one
 * closest to its root, and returns that orientation.
 */
export function placeTree(
  ctx: RunContext,
  graph: Graph,
  placementTree: Tree,
  container: Node | undefined,
  existingPlacements: ReadonlySet<Orientation>,
  guard: WorkGuard
): Orientation {
  // 0. Every node gets a top-left for placement.
  const descendants = treeDescendants(placementTree, guard);
  for (const t of descendants) {
    guard.step();
    t.node.topLeft = { x: 0, y: 0 };
  }
  // 1. Restore the tree to the graph.
  reconnectTreeGuarded(graph, placementTree, container, guard);
  // 2. Find the orientation that places the tree closest to its root.
  let bestOrientation: Orientation = Orientation.TopLeft;
  const isIsolatedTree = isIsolatedTreeGuarded(graph, placementTree.node, guard);
  if (existingPlacements.size === 1) {
    const placed = DEFAULT_ORDER.find((o) => existingPlacements.has(o));
    if (placed !== undefined) bestOrientation = getOpposite(placed);
  } else {
    let order: readonly Orientation[] = DEFAULT_ORDER;
    // An isolated tree does not go on a side where a tree of its root already is.
    if (isIsolatedTree) {
      order = DEFAULT_ORDER.filter((o) => !existingPlacements.has(o));
      // Out of unused sides.
      if (order.length === 0) order = DEFAULT_ORDER;
    }
    const direction = favouredDirection(graph, placementTree, container, isIsolatedTree, guard);
    bestOrientation = bestOrientationOf(ctx, graph, placementTree, order, direction, guard);
  }
  // 3. Place with the best orientation.
  guard.step();
  constructToOrientation(placementTree, bestOrientation, guard);
  placeAtOrientationGuarded(ctx, graph, placementTree, bestOrientation, guard);
  positionTreeEdgeLabels(placementTree, isIsolatedTree, guard);
  return bestOrientation;
}

/**
 * Go's `positionTreeEdgeLabels`: places the edge labels of the tree's branches in the bottom
 * frame. Go's deferred turn back runs on failure too, and keeps the first error.
 */
export function positionTreeEdgeLabels(
  placementTree: Tree,
  isIsolatedTree: boolean,
  guard: WorkGuard
): void {
  const orientation = placementTree.orientation;
  invertOrientationToBottom(placementTree, orientation, guard);
  try {
    positionBranchLabels(placementTree, isIsolatedTree, guard);
  } catch (error) {
    try {
      invertOrientationToBottom(placementTree, orientation, guard);
    } catch {
      // Go keeps the first error.
    }
    throw error;
  }
  invertOrientationToBottom(placementTree, orientation, guard);
}

function positionBranchLabels(
  placementTree: Tree,
  isIsolatedTree: boolean,
  guard: WorkGuard
): void {
  const labelTrees: Tree[] = [];
  for (const root of placementTree.children) {
    guard.step();
    // An isolated tree also places its root's sentinel edge label: that edge is routed in an
    // s-shape.
    if (isIsolatedTree) {
      labelTrees.push(root);
    } else {
      for (const child of root.children) {
        guard.step();
        labelTrees.push(child);
      }
    }
  }
  for (const tree of labelTrees) {
    guard.step();
    validateBottomOrientation(tree, guard);
  }
  for (const tree of labelTrees) {
    guard.step();
    positionEdgeLabels(tree, guard);
  }
}
