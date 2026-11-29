// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/moves_reuse_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/moves_reuse_test.go (d2 411e9ce52):
// TestMoveNodeToBestMatchesBaseline and TestShiftSubgraphsMatchesBaseline, with their references
// `moveNodeToBestBaseline` (before it reused the scores of a candidate that moves nothing) and
// `shiftSubgraphsBaseline` (before it reused the cost of a repeated zero-delta move). Go's guard
// `Finish` and `ctx.Err` polls have no counterpart (no cancellation).

import { describe, expect, it } from 'vitest';
import { copyPoint, newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { PRECISION, precisionCompare } from '../geo/precision.ts';
import { round } from '../go-math/index.ts';
import { GoRand } from '../go-rand/index.ts';
import { computeCellSize } from '../layoutgraph/graph-cell-size.ts';
import { isPointPastFixedOrigin } from '../layoutgraph/graph-validation.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { graphFixedNodes, numAdjacent } from '../layoutgraph/node-fit-placement.ts';
import { effectiveContainer } from '../layoutgraph/node-geometry.ts';
import { moveNodeWithChildren } from '../layoutgraph/node-overlap.ts';
import { doesOverlapAt } from '../layoutgraph/node-placement-access.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { MAX_OPTIMIZATION_WORK_UNITS, OptimizationWorkGuard } from '../limits/optimization.ts';
import {
  columnCrossingCost,
  nodeEdgeLength,
  nodesEdgeLength,
  nodeSymmetry,
  nodesSymmetry,
} from '../placementcost/index.ts';
import {
  candidateMoves,
  globallyFurthestBehind,
  inflateAlongAxis,
  nearestFrom,
  orderedAlongAxis,
  visibilityEdges,
} from './compaction-axis.ts';
import { shiftSubgraphs } from './compaction.ts';
import type { ShiftPass } from './compaction-axis.ts';
import { moveNodeToBest } from './moves.ts';
import {
  chargeOptimizerScoring,
  optimizerCanMove,
  optimizerFixedOrigin,
  optimizerMoveNodeAbs,
} from './optimization-guard.ts';
import {
  placementNonNilEquals,
  restoreNodePositions,
  snapshotNodePositionsContext,
} from './types.ts';

type MoveFunction = typeof moveNodeToBest;

/** The scored edge length of `node` where it is, or `undefined` to skip it. */
function baselineScore(
  graph: Graph,
  node: Node,
  includeSizes: boolean,
  leastDistance: number
): number | undefined {
  const symmetryCost = graph.cellSize * node.edges.length;
  let edgeLength = nodeEdgeLength(node, {
    edgeAbductions: undefined,
    includeNodeSizes: includeSizes,
    enforceMinimumGap: false,
    penalizeDirection: true,
  });
  if (includeSizes) {
    if (
      leastDistance !== Infinity &&
      precisionCompare(edgeLength - symmetryCost, leastDistance, PRECISION) === 1
    ) {
      return undefined;
    }
    edgeLength += columnCrossingCost(node, undefined);
    edgeLength -= nodeSymmetry(node, undefined) * symmetryCost;
  }
  return edgeLength;
}

/** Go's `moveNodeToBestBaseline`, for no edge abductions. */
const moveNodeToBestBaseline: MoveFunction = (
  graph,
  node,
  points,
  _edgeAbductions,
  includeSizes,
  guard
) => {
  const start = node.topLeft as Point;
  let leastDistance = Infinity;
  let leastDistancePoint = copyPoint(start);
  const currentX = start.x;
  const currentY = start.y;
  const fixedOrigin = optimizerFixedOrigin(graph, effectiveContainer(node), guard);
  if (fixedOrigin !== undefined && !includeSizes) {
    fixedOrigin.x = round(fixedOrigin.x / graph.cellSize);
    fixedOrigin.y = round(fixedOrigin.y / graph.cellSize);
  }
  for (const point of points) {
    guard.step();
    if (point === undefined) throw new Error(`TALA ${guard.location} found a nil placement point`);
    const { x, y } = point;
    if (fixedOrigin !== undefined && (x < fixedOrigin.x || y < fixedOrigin.y)) continue;
    const canMove =
      (x === currentX && y === currentY) || optimizerCanMove(node, point, includeSizes, guard);
    if (!canMove) continue;
    optimizerMoveNodeAbs(node, x, y, guard);
    chargeOptimizerScoring(node, undefined, includeSizes, guard);
    const edgeLength = baselineScore(graph, node, includeSizes, leastDistance);
    if (edgeLength === undefined) continue;
    const order = precisionCompare(edgeLength, leastDistance, PRECISION);
    if (order === -1 || (order === 0 && point.x === currentX && point.y === currentY)) {
      leastDistance = edgeLength;
      leastDistancePoint = point;
    }
  }
  if (leastDistance === Infinity) {
    throw new Error('sizedOptimizer.moveNodeToBest: could not find any placement');
  }
  optimizerMoveNodeAbs(node, leastDistancePoint.x, leastDistancePoint.y, guard);
  const end = node.topLeft as Point;
  return end.x !== currentX || end.y !== currentY;
};

const REUSE_FRACTIONS = [0, 0, 0, 0.1, 0.3, 1.0 / 3, 0.7];

/** Go's `reuseTestCoordinate`. */
function reuseTestCoordinate(random: GoRand, cells: number, step: number): number {
  return (
    random.intn(cells) * step + (REUSE_FRACTIONS[random.intn(REUSE_FRACTIONS.length)] as number)
  );
}

function runMove(seed: number, includeSizes: boolean, move: MoveFunction): string {
  const random = new GoRand(seed);
  const graph = newGraph();
  const nodes: Node[] = [];
  for (let i = 0; i < 8; i++) {
    const node = newNode(i + 1, 20, 20);
    node.topLeft = newPoint(reuseTestCoordinate(random, 6, 40), reuseTestCoordinate(random, 6, 40));
    addNewNodeToContainer(graph, undefined, node);
    nodes.push(node);
  }
  for (let i = 0; i < 10; i++) {
    const a = nodes[random.intn(nodes.length)] as Node;
    const b = nodes[random.intn(nodes.length)] as Node;
    if (a !== b) connect(graph, a, b);
  }
  computeCellSize(graph);
  const node = nodes[0] as Node;
  const points: Point[] = [];
  for (let k = 0, count = 3 + random.intn(6); k < count; k++) {
    const p = newPoint(reuseTestCoordinate(random, 8, 20), reuseTestCoordinate(random, 8, 20));
    points.push(p);
    while (random.intn(3) === 0) points.push(copyPoint(p));
  }
  points.push(copyPoint(node.topLeft as Point), copyPoint(node.topLeft as Point));
  const guard = new OptimizationWorkGuard('MoveTest', MAX_OPTIMIZATION_WORK_UNITS);
  let result: string;
  try {
    result = `moved ${move(graph, node, points, undefined, includeSizes, guard)}`;
  } catch (error) {
    result = `error ${(error as Error).message}`;
  }
  const tl = node.topLeft as Point;
  // `Object.is` keeps -0 apart, as Go's bit comparison does.
  const sign = (v: number): string => (Object.is(v, -0) ? '-0' : String(v));
  return `${result} at ${sign(tl.x)},${sign(tl.y)} units ${guard.used}`;
}

describe('moveNodeToBest', () => {
  it('matches the baseline that scores every candidate (TestMoveNodeToBestMatchesBaseline)', () => {
    for (let seed = 1; seed <= 200; seed++) {
      for (const includeSizes of [false, true]) {
        const want = runMove(seed, includeSizes, moveNodeToBestBaseline);
        const got = runMove(seed, includeSizes, moveNodeToBest);
        expect(got, `seed ${seed} sizes ${includeSizes}`).toBe(want);
      }
    }
  });
});

/** The subgraphs of the visibility graph, as `shiftSubgraphsBaseline` builds them. */
function baselineSubgraphs(pass: ShiftPass): { sets: Map<Node, Node[]>; roots: Node[] } {
  const sets = new Map<Node, Node[]>();
  const ordered: Node[] = [];
  for (const node of orderedAlongAxis(pass.graph, pass.isHorizontal)) {
    const from = nearestFrom(pass.vEdges, node, pass.isHorizontal, pass.includeSizes);
    if (from === undefined) {
      sets.set(node, [node]);
      ordered.push(node);
    } else {
      sets.set(from, [...(sets.get(from) ?? []), node]);
    }
  }
  const roots: Node[] = [];
  for (const root of ordered) {
    if ((sets.get(root) ?? []).some((n) => n.fixedTopLeft !== undefined)) sets.delete(root);
    else roots.push(root);
  }
  const along = (n: Node): number => (pass.isHorizontal ? n.topLeft?.x : n.topLeft?.y) as number;
  roots.sort((a, b) => (along(a) === along(b) ? Number(a.id) - Number(b.id) : along(a) - along(b)));
  return { sets, roots };
}

interface BaselineShift {
  pass: ShiftPass;
  subgraph: Node[];
  fixedNodes: Node[];
  nonSubgraphNodes: Node[];
}

function baselineOverlaps(shift: BaselineShift, delta: number): boolean {
  const { isHorizontal, includeSizes } = shift.pass;
  for (const n of shift.subgraph) {
    const p = copyPoint(n.topLeft as Point);
    if (isHorizontal) p.x -= delta;
    else p.y -= delta;
    if (shift.fixedNodes.length > 0 && isPointPastFixedOrigin(n, p.x, p.y, includeSizes)) {
      return true;
    }
    for (const other of shift.nonSubgraphNodes) {
      if (includeSizes ? doesOverlapAt(n, other, p) : placementNonNilEquals(other.topLeft, p)) {
        return true;
      }
    }
  }
  return false;
}

function moveAll(subgraph: readonly Node[], isHorizontal: boolean, delta: number): void {
  for (const node of subgraph) {
    if (isHorizontal) moveNodeWithChildren(node, -delta, 0);
    else moveNodeWithChildren(node, 0, -delta);
  }
}

function baselineDistance(shift: BaselineShift, symmetryCost: number): number {
  const options = {
    edgeAbductions: undefined,
    includeNodeSizes: shift.pass.includeSizes,
    enforceMinimumGap: false,
    penalizeDirection: true,
  };
  let distance = nodesEdgeLength(shift.subgraph, options);
  if (shift.pass.includeSizes) distance -= nodesSymmetry(shift.subgraph, undefined) * symmetryCost;
  return distance;
}

/** The best delta of one subgraph, scoring every candidate move. */
function baselineBestDelta(shift: BaselineShift, furthestBehind: Node, moves: Point[]): number {
  const { graph, isHorizontal, includeSizes } = shift.pass;
  const symmetryCost = (includeSizes ? graph.cellSize : 1.0) * numAdjacent(shift.subgraph);
  let bestEdgeDistance = nodesEdgeLength(shift.subgraph, {
    edgeAbductions: undefined,
    includeNodeSizes: includeSizes,
    enforceMinimumGap: false,
    penalizeDirection: true,
  });
  let bestDelta = 0;
  const originalPositions = snapshotNodePositionsContext('Compaction', shift.subgraph);
  for (const move of moves) {
    const tl = furthestBehind.topLeft as Point;
    const delta = isHorizontal ? tl.x - move.x : tl.y - move.y;
    if (baselineOverlaps(shift, delta)) continue;
    moveAll(shift.subgraph, isHorizontal, delta);
    const after = baselineDistance(shift, symmetryCost);
    restoreNodePositions(originalPositions);
    if (after < bestEdgeDistance) {
      bestEdgeDistance = after;
      bestDelta = delta;
    }
  }
  return bestDelta;
}

/** Go's `shiftSubgraphsBaseline`. */
function shiftSubgraphsBaseline(pass: ShiftPass): boolean {
  const { graph, isHorizontal, includeSizes, factor, vEdges } = pass;
  let changed = false;
  const { sets, roots } = baselineSubgraphs(pass);
  const fixedNodes = graphFixedNodes(graph) ?? [];
  const furthest = globallyFurthestBehind(graph, isHorizontal);
  const along = (n: Node): number => (isHorizontal ? n.topLeft?.x : n.topLeft?.y) as number;
  for (const furthestBehind of roots) {
    const subgraph = sets.get(furthestBehind) ?? [];
    const floorDecrease = along(furthestBehind) === along(furthest) ? 2 : 0;
    const node = furthestBehind;
    const moves = candidateMoves({
      graph,
      node,
      factor,
      isHorizontal,
      includeSizes,
      floorDecrease,
      vEdges,
    });
    moves.push(copyPoint(furthestBehind.topLeft as Point));
    const nonSubgraphNodes = [...fixedNodes, ...graph.nodes.filter((n) => !subgraph.includes(n))];
    const shift = { pass, subgraph, fixedNodes, nonSubgraphNodes };
    const bestDelta = baselineBestDelta(shift, furthestBehind, moves);
    if (bestDelta !== 0) {
      changed = true;
      moveAll(subgraph, isHorizontal, bestDelta);
    }
  }
  return changed;
}

function shiftGraph(random: GoRand): Graph {
  const graph = newGraph();
  const cells = random.perm(36);
  const nodes: Node[] = [];
  for (let i = 0, count = 6 + random.intn(8); i < count; i++) {
    const node = newNode(i + 1, 20 + random.intn(40), 20 + random.intn(40));
    const fx = REUSE_FRACTIONS[random.intn(REUSE_FRACTIONS.length)] as number;
    const x = ((cells[i] as number) % 6) * 120 + fx;
    const fy = REUSE_FRACTIONS[random.intn(REUSE_FRACTIONS.length)] as number;
    const y = Math.trunc((cells[i] as number) / 6) * 120 + fy;
    node.topLeft = newPoint(x, y);
    addNewNodeToContainer(graph, undefined, node);
    nodes.push(node);
  }
  if (random.intn(2) === 0) {
    const parent = nodes[random.intn(nodes.length)] as Node;
    const child = newNode(100, 4, 4);
    const ptl = parent.topLeft as Point;
    child.topLeft = newPoint(ptl.x + 2, ptl.y + 2);
    addNewNodeToContainer(graph, parent, child);
  }
  for (let k = 0, count = nodes.length + random.intn(nodes.length); k < count; k++) {
    const a = nodes[random.intn(nodes.length)] as Node;
    const b = nodes[random.intn(nodes.length)] as Node;
    if (a !== b) connect(graph, a, b);
  }
  computeCellSize(graph);
  return graph;
}

function runShift(
  seed: number,
  isHorizontal: boolean,
  includeSizes: boolean,
  shift: (pass: ShiftPass) => boolean
): { positions: number[]; changes: boolean[] } {
  const random = new GoRand(seed);
  const graph = shiftGraph(random);
  const vEdges: Edge[] = visibilityEdges(graph, isHorizontal, includeSizes);
  const factor = 1 + random.intn(3) * 0.7;
  inflateAlongAxis({ graph, isHorizontal, includeSizes, factor, vEdges, transition: false });
  const pass: ShiftPass = {
    graph,
    isHorizontal,
    includeSizes,
    factor,
    edgeAbductions: undefined,
    vEdges,
  };
  const changes: boolean[] = [];
  for (let i = 0; i < 6; i++) {
    const changed = shift(pass);
    changes.push(changed);
    if (!changed) break;
  }
  const positions = graph.nodes.flatMap((n) => [n.topLeft?.x as number, n.topLeft?.y as number]);
  return { positions, changes };
}

describe('shiftSubgraphs', () => {
  it('matches the baseline that scores every move (TestShiftSubgraphsMatchesBaseline)', () => {
    for (let seed = 1; seed <= 120; seed++) {
      for (const isHorizontal of [false, true]) {
        for (const includeSizes of [false, true]) {
          const label = `seed ${seed} horizontal ${isHorizontal} sizes ${includeSizes}`;
          const want = runShift(seed, isHorizontal, includeSizes, shiftSubgraphsBaseline);
          const got = runShift(seed, isHorizontal, includeSizes, shiftSubgraphs);
          expect(got.changes, label).toEqual(want.changes);
          // `toEqual` tells -0 from +0 here, as Go's bit comparison does.
          expect(got.positions, label).toEqual(want.positions);
        }
      }
    }
  }, 60_000);
});
