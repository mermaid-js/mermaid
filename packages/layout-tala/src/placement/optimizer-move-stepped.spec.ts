// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/move_stepped_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/move_stepped_test.go (d2 411e9ce52):
// TestMoveNodeToBestWithoutSearchMatchesStepped, with its reference `moveNodeToBestStepped` and
// case builder `nilSearchMoveCase`, and the helpers it uses from optimizer_search3_test.go
// (`buildSearch3Case`, `rowSpacingGraph`, `nestedMoveGraph`, `levelGraph`, `allPositions`).
//
// The port's `moveNodeToBest` always runs Go's `moveNodeToBestWith` with a nil search (see
// optimizer-move.ts); the spec reaches it through `moveNodeToBestAfterSearch`, whose search is
// never prepared. Go runs every trial twice, with and without a Done channel; the port has no
// context, so each trial runs once and the spec asserts half of Go's tallies. A Go panic (a nil
// dereference) is a `GoPanic` from the port and the runtime's `TypeError` from the stepped
// reference; the messages differ, so the result leaves them out.
//
// Not ported from move_stepped_test.go: nothing else. Not ported from optimizer_unoccupied_test.go:
// TestSwapSearchAfterMoveMatchesFresh, whose swap search reuses the scores the counted
// `moveNodeToBest` records; the port's stepped loop records none (optimizer-move.ts), so there is
// nothing to reuse (Go asserts 259 reuses).
//
// `nestedMoveGraph` makes a cluster with `grouping.CreateVessel` and `grouping.AddCluster`, which
// are not ported yet (#1472); the spec does what they do for a row cluster of two placed members.
// cspell:ignore optim

import { describe, expect, it } from 'vitest';
import type { Box } from '../geo/box.ts';
import { boxesOverlap } from '../geo/box.ts';
import { copyPoint, newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { PRECISION, precisionCompare } from '../geo/precision.ts';
import { GoRand } from '../go-rand/index.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { ROW } from '../layoutgraph/cluster.ts';
import type { Cluster } from '../layoutgraph/cluster.ts';
import { resizeCluster, UNMETERED_GROUP_GEOMETRY } from '../layoutgraph/cluster-geometry.ts';
import { CONTAINER_PADDING, NODE_GAP } from '../layoutgraph/geometry-gaps.ts';
import { graphTurnCost } from '../layoutgraph/graph-costs.ts';
import { copyEntitiesFrom } from '../layoutgraph/graph-placement.ts';
import {
  addNewNodeToContainer,
  addNodeUnchecked,
  connect,
  newGraph,
} from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { isContainerNode } from '../layoutgraph/node-geometry.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { MAX_OPTIMIZATION_WORK_UNITS, OptimizationWorkGuard } from '../limits/optimization.ts';
import {
  columnCrossingCost,
  newNodeEdgeLengthSweepScorer,
  nodeSymmetry,
} from '../placementcost/index.ts';
import { chargeOptimizerScoring } from './optimization-guard.ts';
import { moveNodeToBestAfterSearch } from './optimizer-move.ts';
import { positionsExact } from './optimizer-score-memo.ts';
import {
  indexedCanMove,
  nodeMayMoveDescendants,
  rebuildSpatialIndex,
} from './optimizer-spatial-index.ts';
import { placeUnplaced, randomSpacingGraph } from './optimizer-spec-helpers.ts';
import { SizedOptimizer } from './sized-optimizer.ts';
import { restoreNodePositions, roundToNearestCellSize } from './types.ts';

const ctx = newRunContext('move stepped spec');
const UNLIMITED = Number.MAX_SAFE_INTEGER;

/** The candidate's full score, or `undefined` when it is clearly worse than the best. */
function steppedScore(
  optim: SizedOptimizer,
  node: Node,
  scorer: ReturnType<typeof newNodeEdgeLengthSweepScorer>,
  leastDistance: number,
  guard: OptimizationWorkGuard
): number | undefined {
  const symmetryCost = optim.cellSize * node.edges.length;
  let edgeLength = scorer.scoreUnlessAbove(symmetryCost, leastDistance);
  if (
    leastDistance !== Infinity &&
    precisionCompare(edgeLength - symmetryCost, leastDistance, PRECISION) === 1
  ) {
    return undefined;
  }
  edgeLength += columnCrossingCost(node, optim.edgeAbductions);
  edgeLength -= nodeSymmetry(node, optim.edgeAbductions) * symmetryCost;
  for (const o of optim.obstacles) {
    guard.step();
    const tl = o.topLeft as Point;
    if (tl.x === -CONTAINER_PADDING && tl.y === -CONTAINER_PADDING) continue;
    if (boxesOverlap(node, o)) edgeLength += 3 * graphTurnCost(optim.g);
  }
  return edgeLength;
}

/** Go's `moveNodeToBestStepped`: the loop without the search, every unit charged as taken. */
function moveNodeToBestStepped(
  optim: SizedOptimizer,
  node: Node,
  points: readonly Point[],
  mustImprove: boolean,
  guard: OptimizationWorkGuard
): boolean {
  const scorer = newNodeEdgeLengthSweepScorer(node, {
    edgeAbductions: optim.edgeAbductions,
    includeNodeSizes: true,
    enforceMinimumGap: false,
    penalizeDirection: true,
  });
  try {
    const symmetryCost = optim.cellSize * node.edges.length;
    let leastDistance = Infinity;
    if (mustImprove) {
      chargeOptimizerScoring(node, optim.edgeAbductions, true, guard);
      leastDistance = scorer.score();
      leastDistance += columnCrossingCost(node, optim.edgeAbductions);
      leastDistance -= nodeSymmetry(node, optim.edgeAbductions) * symmetryCost;
    }
    const start = node.topLeft as Point;
    let leastDistancePoint = copyPoint(start);
    const currentX = start.x;
    const currentY = start.y;
    const movement = optim.moveScratch.candidateMovement(node, guard);
    const originalPositions = movement.positions;
    let complete = false;
    try {
      for (const point of points) {
        guard.step();
        const { x, y } = point;
        const fo = optim.fixedOrigin;
        if (fo !== undefined && (x < fo.x || y < fo.y)) continue;
        const canMove =
          (x === currentX && y === currentY) || indexedCanMove(optim, node, point, guard);
        if (!canMove) continue;
        movement.moveAbs(x, y, guard);
        chargeOptimizerScoring(node, optim.edgeAbductions, true, guard);
        const edgeLength = steppedScore(optim, node, scorer, leastDistance, guard);
        if (edgeLength === undefined) continue;
        const order = precisionCompare(edgeLength, leastDistance, PRECISION);
        if (order === -1 || (order === 0 && point.x === currentX && point.y === currentY)) {
          leastDistance = edgeLength;
          leastDistancePoint = point;
        }
      }
      if (leastDistance === Infinity)
        throw new Error('sizedOptimizer: could not find any placement');
      movement.moveAbs(leastDistancePoint.x, leastDistancePoint.y, guard);
      complete = true;
    } finally {
      if (!complete) restoreNodePositions(originalPositions);
    }
    optim.moveExact = positionsExact(originalPositions);
    const end = node.topLeft as Point;
    return end.x !== currentX || end.y !== currentY;
  } finally {
    scorer.close();
  }
}

interface MoveCase {
  optim: SizedOptimizer;
  node: Node;
  nodes: Node[];
  points: Point[];
  mustImprove: boolean;
  limit: number;
}

/** Go's test literal `&sizedOptimizer{g, cellSize, symmetryCost: cellSize, randGenerator}`. */
function literalOptimizer(
  g: Graph,
  seed: number,
  fixedOrigin?: Point,
  obstacles: Box[] = []
): SizedOptimizer {
  const optim = new SizedOptimizer(g, undefined, undefined, new GoRand(seed), obstacles);
  (optim as { fixedOrigin: Point | undefined }).fixedOrigin = fixedOrigin;
  return optim;
}

/** Go's `rowSpacingGraph`: a row of equal-height nodes `NODE_GAP` apart. */
function rowSpacingGraph(random: GoRand, count: number): { g: Graph; nodes: Node[] } {
  const g = newGraph();
  const nodes: Node[] = [];
  let x = random.intn(10) * 20 - 100;
  for (let i = 0; i < count; i++) {
    const width = 40 + 20 * random.intn(2);
    const node = newNode(i + 1, width, 40);
    node.topLeft = newPoint(x, 0);
    x += width + NODE_GAP;
    addNodeUnchecked(g, node);
    nodes.push(node);
  }
  for (let i = 0; i < count; i++) {
    for (let j = i + 2; j < count; j++) {
      if (random.intn(3) === 0) connect(g, nodes[i] as Node, nodes[j] as Node);
    }
  }
  g.cellSize = NODE_GAP;
  return { g, nodes };
}

function search3Points(
  random: GoRand,
  node: Node,
  cellSize: number,
  negativeZero: boolean
): Point[] {
  const tl = node.topLeft as Point;
  const points: Point[] = [];
  const spread = 4 + random.intn(20);
  // Go's loop condition draws again on every iteration.
  for (let k = 0; k < 3 + random.intn(50); k++) {
    points.push({
      x: roundToNearestCellSize(tl.x + (random.intn(2 * spread) - spread) * cellSize, cellSize),
      y: roundToNearestCellSize(tl.y + (random.intn(2 * spread) - spread) * cellSize, cellSize),
    });
    if (random.intn(8) === 0) points.push({ ...tl });
    if (negativeZero && random.intn(4) === 0) points.push({ x: -0, y: tl.y });
    if (random.intn(10) === 0 && points.length > 1) {
      points.push(points[random.intn(points.length - 1)] as Point);
    }
  }
  return points;
}

/** Go's `buildSearch3Case`, the fields the nil-search test reads. */
function buildSearch3Case(seed: number): MoveCase {
  const random = new GoRand(seed);
  let cellSize = [5, 10, 20][random.intn(3)] as number;
  let built: { g: Graph; nodes: Node[] };
  if (random.intn(3) === 0) {
    built = rowSpacingGraph(random, 3 + random.intn(8));
    cellSize = built.g.cellSize;
  } else {
    built = randomSpacingGraph(random, 2 + random.intn(14), cellSize);
  }
  const { g, nodes } = built;
  placeUnplaced(random, nodes);
  const node = nodes[random.intn(nodes.length)] as Node;
  let fixedOrigin: Point | undefined;
  if (random.intn(5) === 0) {
    fixedOrigin = newPoint(random.intn(30) * 10 - 200, random.intn(30) * 10 - 200);
  }
  const obstacles: Box[] = [];
  if (random.intn(3) === 0) {
    const x = random.intn(40) * 10 - 100;
    obstacles.push({ topLeft: newPoint(x, random.intn(40) * 10 - 100), width: 80, height: 60 });
  }
  const optim = literalOptimizer(g, seed, fixedOrigin, obstacles);
  const negativeZero = random.intn(5) === 0;
  if (negativeZero) (node.topLeft as Point).x = 0;
  const points = search3Points(random, node, cellSize, negativeZero);
  let limit = UNLIMITED;
  switch (random.intn(4)) {
    case 0:
      limit = random.intn(4000);
      break;
    case 1:
      limit = random.intn(40000);
      break;
  }
  return { optim, node, nodes: g.nodes, points, mustImprove: random.intn(2) === 0, limit };
}

/** Go's `grouping.CreateVessel` and `grouping.AddCluster` for a row cluster at the top level. */
function addRowCluster(g: Graph, members: Node[], vesselId: number): Node {
  const vessel = newNode(vesselId, 0, 0);
  vessel.isClusterVessel = true;
  const cluster: Cluster = {
    vessel,
    nodes: members,
    arrangement: ROW,
    desiredArrangement: ROW,
    graph: g,
    edgeAbductions: [],
    padding: 0,
    fixedSize: false,
    container: undefined,
  };
  resizeCluster(cluster, vessel, UNMETERED_GROUP_GEOMETRY);
  // Every member is placed here: CreateVessel sorts them by x and puts the vessel at their minimum.
  members.sort((a, b) => (a.topLeft as Point).x - (b.topLeft as Point).x);
  vessel.topLeft = newPoint(
    Math.min(...members.map((n) => (n.topLeft as Point).x)),
    Math.min(...members.map((n) => (n.topLeft as Point).y))
  );
  addNewNodeToContainer(g, undefined, vessel);
  for (const node of members) node.cluster = cluster;
  g.containers.set(
    undefined,
    (g.containers.get(undefined) ?? []).filter((child) => child.cluster !== cluster)
  );
  for (const node of members) {
    g.nodes = g.nodes.filter((n) => n !== node);
    node.container = undefined;
  }
  g.clusters.set(vessel, cluster);
  return vessel;
}

/** Go's `nestedMoveGraph`: containers, a cluster vessel, a sequence vessel; nodes carry descendants. */
function nestedMoveGraph(
  random: GoRand,
  unplaced: boolean,
  nilChild: boolean
): { g: Graph; all: Node[] } {
  const g = newGraph();
  let id = 1;
  const all: Node[] = [];
  const add = (container: Node | undefined): Node => {
    const node = newNode(id, 10 + random.intn(60), 10 + random.intn(40));
    id++;
    const x = random.intn(40) * 10 - 200 + random.intn(3) / 4;
    node.topLeft = newPoint(x, random.intn(40) * 10 - 200);
    addNewNodeToContainer(g, container, node);
    all.push(node);
    return node;
  };
  // Go's loop conditions draw again on every iteration.
  for (let i = 0; i < 2 + random.intn(4); i++) {
    const top = add(undefined);
    for (let k = 0; k < random.intn(4); k++) {
      const child = add(top);
      for (let j = 0; j < random.intn(3); j++) add(child);
    }
  }
  if (random.intn(2) === 0) {
    const members = [add(undefined), add(undefined)];
    const vessel = addRowCluster(g, members, id);
    id++;
    vessel.topLeft = newPoint(0, 0);
    all.push(vessel);
  }
  if (random.intn(3) === 0) {
    const vessel = add(undefined);
    const nodes = [add(undefined), add(undefined), add(undefined)];
    g.sequences.set(vessel, { vessel, nodes, graph: g, edgeAbductions: [], container: undefined });
  }
  if (unplaced) (all[random.intn(all.length)] as Node).topLeft = undefined;
  if (nilChild) {
    const parent = all[random.intn(all.length)] as Node;
    if (isContainerNode(parent)) g.containers.get(parent)?.push(undefined as unknown as Node);
  }
  return { g, all };
}

/** Go's `levelGraph`: the top-level nodes of `g` in a graph sharing its entities. */
function levelGraph(g: Graph, all: readonly Node[]): { level: Graph; top: Node[] } {
  const level = newGraph();
  copyEntitiesFrom(level, g);
  const top: Node[] = [];
  for (const n of g.containers.get(undefined) ?? []) {
    addNodeUnchecked(level, n);
    top.push(n);
  }
  for (const n of all) n.graph = level;
  level.cellSize = 10;
  return { level, top };
}

/** Go's `nilSearchMoveCase`. */
function nilSearchMoveCase(seed: number): MoveCase {
  const random = new GoRand(seed);
  if (random.intn(2) === 0) return buildSearch3Case(seed);
  const { g: full, all } = nestedMoveGraph(random, random.intn(6) === 0, random.intn(8) === 0);
  const { level, top } = levelGraph(full, all);
  const node = top[random.intn(top.length)] as Node;
  const optim = literalOptimizer(level, seed);
  const x = node.topLeft?.x ?? 0;
  const y = node.topLeft?.y ?? 0;
  const points: Point[] = [];
  for (let k = 0; k < 3 + random.intn(40); k++) {
    points.push({
      x: roundToNearestCellSize(x + (random.intn(30) - 15) * 10, 10),
      y: roundToNearestCellSize(y + (random.intn(30) - 15) * 10, 10),
    });
    if (random.intn(8) === 0 && node.topLeft !== undefined) points.push({ ...node.topLeft });
  }
  let limit = UNLIMITED;
  switch (random.intn(3)) {
    case 0:
      limit = random.intn(1500);
      break;
    case 1:
      limit = random.intn(30000);
      break;
  }
  return { optim, node, nodes: all, points, mustImprove: random.intn(2) === 0, limit };
}

const bitsView = new DataView(new ArrayBuffer(8));

function bits(value: number): string {
  bitsView.setFloat64(0, value);
  return bitsView.getBigUint64(0).toString(16);
}

/** Go's `allPositions`: every position as exact bits. */
function allPositions(nodes: readonly Node[]): string {
  return nodes
    .map((n) => (n.topLeft === undefined ? 'nil;' : `${bits(n.topLeft.x)},${bits(n.topLeft.y)};`))
    .join('');
}

function runCase(seed: number, stepped: boolean): { result: string; carrier: boolean } {
  const { optim, node, nodes, points, mustImprove, limit } = nilSearchMoveCase(seed);
  const carrier = nodeMayMoveDescendants(optim, node);
  try {
    rebuildSpatialIndex(
      optim,
      new OptimizationWorkGuard('LocalOptimize', MAX_OPTIMIZATION_WORK_UNITS)
    );
  } catch (error) {
    return { result: `index ${(error as Error).message}`, carrier };
  }
  const guard = new OptimizationWorkGuard('LocalOptimize', limit);
  let outcome: string;
  try {
    const moved = stepped
      ? moveNodeToBestStepped(optim, node, points, mustImprove, guard)
      : moveNodeToBestAfterSearch(optim, ctx, node, points, mustImprove, guard);
    outcome = `moved ${moved} err <nil> exact ${optim.moveExact}`;
  } catch (error) {
    if (error instanceof GoPanic || error instanceof TypeError) {
      return {
        result: `panic units ${guard.used} positions ${allPositions(nodes)}`,
        carrier,
      };
    }
    outcome = `moved false err ${(error as Error).message} exact ${optim.moveExact}`;
  }
  const result = `${outcome} units ${guard.used} positions ${allPositions(nodes)} recorded ${optim.current.level}`;
  return { result, carrier };
}

describe('moveNodeToBest without a search', () => {
  it('matches the stepped reference (TestMoveNodeToBestWithoutSearchMatchesStepped)', () => {
    const tally = { carriers: 0, moved: 0, failures: 0, panics: 0 };
    for (let trial = 0; trial < 600; trial++) {
      const seed = 15000 + trial;
      const got = runCase(seed, false);
      const want = runCase(seed, true);
      expect(got.result, `trial ${trial}`).toBe(want.result);
      if (got.carrier) tally.carriers++;
      if (got.result.startsWith('moved true err <nil>')) tally.moved++;
      else if (got.result.startsWith('panic')) tally.panics++;
      else if (!got.result.startsWith('moved false err <nil>')) tally.failures++;
    }
    // Go's run logs "418 nodes with descendants, 194 moved, 114 failures, 10 panics" over two
    // runs of each trial. Which nodes carry descendants does not depend on the run, so half of
    // them is exact; the other tallies are not split evenly between Go's two contexts.
    expect(tally.carriers).toBe(209);
    expect(tally.moved).toBeGreaterThan(0);
    expect(tally.failures).toBeGreaterThan(0);
    expect(tally.panics).toBeGreaterThan(0);
  }, 60_000);

  // Go's moveNodeToBestWith charges the mustImprove scoring before it reads the node's position
  // (optimizer_move.go, lines 77 to 119), so an unplaced node fails after that charge.
  it('charges the scoring of an unplaced node before failing (TestMoveNodeToBestWithoutSearchMatchesStepped, trials 207, 304, 355, 462)', () => {
    for (const trial of [207, 304, 355, 462]) {
      const seed = 15000 + trial;
      expect(runCase(seed, false).result, `trial ${trial}`).toBe(runCase(seed, true).result);
    }
  });
});
