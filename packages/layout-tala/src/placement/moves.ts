// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/moves.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/moves.go (d2 411e9ce52):
// `moveNodeToBest`, compaction's move of one node to its best candidate point.

import { copyPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { PRECISION, precisionCompare } from '../geo/precision.ts';
import { round } from '../go-math/index.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { effectiveContainer } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { OptimizationWorkGuard } from '../limits/optimization.ts';
import { columnCrossingCost, nodeEdgeLength, nodeSymmetry } from '../placementcost/index.ts';
import {
  chargeOptimizerScoring,
  optimizerCanMove,
  optimizerFixedOrigin,
  optimizerMoveNodeAbs,
} from './optimization-guard.ts';

/** Go's `moveNodeScores`: the pure scores of the graph's current geometry. */
interface MoveNodeScores {
  valid: boolean;
  hasEdgeLength: boolean;
  hasSymmetry: boolean;
  edgeLength: number;
  crossingCost: number;
  symmetry: number;
}

const freshScores = (valid: boolean): MoveNodeScores => ({
  valid,
  hasEdgeLength: false,
  hasSymmetry: false,
  edgeLength: 0,
  crossingCost: 0,
  symmetry: 0,
});

interface MoveSearch {
  graph: Graph;
  node: Node;
  edgeAbductions: readonly EdgeAbduction[] | undefined;
  includeSizes: boolean;
  guard: OptimizationWorkGuard;
  symmetryCost: number;
  currentX: number;
  currentY: number;
  fixedOrigin: Point | undefined;
  leastDistance: number;
  leastDistancePoint: Point;
  previous: MoveNodeScores;
}

/** Part of `scoreCandidate`: the point is past the fixed origin and the node may move there. */
function candidateAllowed(search: MoveSearch, point: Point): boolean {
  const { node, includeSizes, guard } = search;
  const { x, y } = point;
  if (search.fixedOrigin !== undefined && (x < search.fixedOrigin.x || y < search.fixedOrigin.y)) {
    return false;
  }
  if (x === search.currentX && y === search.currentY) return true;
  return optimizerCanMove(node, point, includeSizes, guard);
}

/**
 * Part of `scoreCandidate`: with sizes, the edge length plus crossings less symmetry, or
 * `undefined` when the edge length alone already loses.
 */
function sizedScore(search: MoveSearch, previous: MoveNodeScores): number | undefined {
  const { node, edgeAbductions } = search;
  let edgeLength = previous.edgeLength;
  if (
    search.leastDistance !== Infinity &&
    precisionCompare(edgeLength - search.symmetryCost, search.leastDistance, PRECISION) === 1
  ) {
    return undefined;
  }
  if (!previous.hasSymmetry) {
    previous.crossingCost = columnCrossingCost(node, edgeAbductions);
    previous.symmetry = nodeSymmetry(node, edgeAbductions);
    previous.hasSymmetry = true;
  }
  edgeLength += previous.crossingCost;
  edgeLength -= previous.symmetry * search.symmetryCost;
  return edgeLength;
}

/** The candidate's score, or `undefined` when it is skipped. */
function scoreCandidate(search: MoveSearch, point: Point): number | undefined {
  const { node, includeSizes, guard, edgeAbductions } = search;
  const { x, y } = point;
  if (!candidateAllowed(search, point)) {
    search.previous.valid = false;
    return undefined;
  }
  const unmoved = node.topLeft !== undefined && node.topLeft.x === x && node.topLeft.y === y;
  optimizerMoveNodeAbs(node, x, y, guard);
  chargeOptimizerScoring(node, edgeAbductions, includeSizes, guard);
  if (!search.previous.valid || !unmoved) search.previous = freshScores(true);
  const previous = search.previous;
  if (!previous.hasEdgeLength) {
    previous.edgeLength = nodeEdgeLength(node, {
      edgeAbductions,
      includeNodeSizes: includeSizes,
      enforceMinimumGap: false,
      penalizeDirection: true,
    });
    previous.hasEdgeLength = true;
  }
  return includeSizes ? sizedScore(search, previous) : previous.edgeLength;
}

/**
 * Go's `moveNodeToBest`: moves `node` to the candidate with the lowest placement cost (the
 * current position on a tie), charging compaction's shared guard. Reports whether it moved.
 * Go reuses the scores of a candidate that leaves the geometry as the last one scored; so does
 * this port, with every charge and comparison.
 */
export function moveNodeToBest(
  graph: Graph,
  node: Node,
  points: readonly (Point | undefined)[],
  edgeAbductions: readonly EdgeAbduction[] | undefined,
  includeSizes: boolean,
  guard: OptimizationWorkGuard
): boolean {
  const topLeft = node.topLeft;
  if (topLeft === undefined) throw new GoPanic(`TALA node ${String(node.id)} has no position`);
  const fixedOrigin = optimizerFixedOrigin(graph, effectiveContainer(node), guard);
  if (fixedOrigin !== undefined && !includeSizes) {
    fixedOrigin.x = round(fixedOrigin.x / graph.cellSize);
    fixedOrigin.y = round(fixedOrigin.y / graph.cellSize);
  }
  const search: MoveSearch = {
    graph,
    node,
    edgeAbductions,
    includeSizes,
    guard,
    symmetryCost: graph.cellSize * node.edges.length,
    currentX: topLeft.x,
    currentY: topLeft.y,
    fixedOrigin,
    leastDistance: Infinity,
    leastDistancePoint: copyPoint(topLeft),
    previous: freshScores(false),
  };
  for (const point of points) {
    guard.step();
    if (point === undefined) throw new Error(`TALA ${guard.location} found a nil placement point`);
    const edgeLength = scoreCandidate(search, point);
    if (edgeLength === undefined) continue;
    const order = precisionCompare(edgeLength, search.leastDistance, PRECISION);
    if (
      order === -1 ||
      (order === 0 && point.x === search.currentX && point.y === search.currentY)
    ) {
      search.leastDistance = edgeLength;
      search.leastDistancePoint = point;
    }
  }
  if (search.leastDistance === Infinity) {
    throw new Error('sizedOptimizer.moveNodeToBest: could not find any placement');
  }
  optimizerMoveNodeAbs(node, search.leastDistancePoint.x, search.leastDistancePoint.y, guard);
  const after = node.topLeft as Point;
  return after.x !== search.currentX || after.y !== search.currentY;
}
