// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/optimizer_work_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/optimizer_work_test.go (d2 411e9ce52):
// TestFillPlacementPointsMatchesLegacy, TestOptimizerDoesOverlapMatchesStepped and
// TestOptimizerOccupancyTreatsSignedZeroAsEqual, and from optimizer_unoccupied_test.go
// TestFillPlacementPointsLargeNodesMatchesLegacy, which shares the legacy generator.
//
// Go compares its counted generator (`fillPlacementPointsGuarded`) with the legacy generator of
// the test file. The port's generator is the stepped one (optimizer-placements.ts), so it is the
// one compared with the legacy generator here. Go keeps a scratch per call site; the port keeps
// one per optimizer (`optim.placementScratch`), and each trial has its own optimizer, as in Go.
// Go logs its tallies; the spec asserts them, so each trial's graph is Go's.
// cspell:ignore optim Unocc unpositioned

import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { GoRand } from '../go-rand/index.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newHerdAssignment } from '../layoutgraph/herding.ts';
import type { LongDistanceNeighborRequirements, Node } from '../layoutgraph/node.ts';
import { OptimizationWorkGuard } from '../limits/optimization.ts';
import { optimizerDoesOverlap, optimizerDoesOverlapStepped } from './optimization-guard.ts';
import { fillPlacementPointsGuarded, iterPlacementsAroundPoint } from './optimizer-placements.ts';
import type { PlacementRequest } from './optimizer-placements.ts';
import { OptimizerSpatialIndex } from './optimizer-spatial-index.ts';
import { randomOptimizerGraph, randomSpacingGraph } from './optimizer-spec-helpers.ts';
import { SizedOptimizer } from './sized-optimizer.ts';
import { roundToNearestCellSize } from './types.ts';

const UNLIMITED = Number.MAX_SAFE_INTEGER;

/** Go's `legacyPlacementScratch`. */
interface LegacyScratch {
  seen: Set<string>;
  points: Point[];
}

const TWO_32 = 2 ** 32;

/** Go's `uint32(int64(v))`, exact for the safe integers the cells are. */
function u32(v: number): number {
  return ((Math.trunc(v) % TWO_32) + TWO_32) % TWO_32;
}

function legacyAdder(
  optim: SizedOptimizer,
  median: Point,
  scratch: LegacyScratch,
  guard: OptimizationWorkGuard
): (offX: number, offY: number) => boolean {
  return (offX, offY) => {
    guard.step();
    const pX = roundToNearestCellSize(median.x + offX, optim.cellSize);
    const pY = roundToNearestCellSize(median.y + offY, optim.cellSize);
    const fo = optim.fixedOrigin;
    if (fo !== undefined && (pX < fo.x || pY < fo.y)) return false;
    const key = `${u32(pX / optim.cellSize)},${u32(pY / optim.cellSize)}`;
    if (scratch.seen.has(key)) return false;
    scratch.seen.add(key);
    scratch.points.push({ x: pX, y: pY });
    return false;
  };
}

function legacyLongDistance(
  optim: SizedOptimizer,
  request: PlacementRequest,
  add: (offX: number, offY: number) => boolean,
  guard: OptimizationWorkGuard
): void {
  const { node, median } = request;
  const data = node.longDistanceNeighborRequirements;
  if (data === undefined) return;
  const cell = Math.trunc(optim.cellSize);
  const neighbors: Node[] = [];
  for (const adjacent of data.keys()) {
    guard.step();
    neighbors.push(adjacent);
  }
  guard.addSort(neighbors.length);
  neighbors.sort((a, b) => Number(a.id) - Number(b.id));
  for (const adj of neighbors) {
    guard.step();
    const requirements = data.get(adj) as LongDistanceNeighborRequirements;
    const topLeft = adj.topLeft;
    if (topLeft === undefined) {
      throw new Error(`TALA ${guard.location} found an unpositioned long-distance neighbor`);
    }
    const ax = topLeft.x - median.x;
    const ay = topLeft.y - median.y;
    if (requirements.maxWidth > cell) {
      add(Math.floor((ax - node.width - requirements.maxWidth) / cell) * cell, ay);
      add(Math.ceil((ax + adj.width + requirements.maxWidth) / cell) * cell, ay);
    }
    if (requirements.maxHeight > cell) {
      add(ax, Math.floor((ay - node.height - requirements.maxHeight) / cell) * cell);
      add(ax, Math.ceil((ay + adj.height + requirements.maxHeight) / cell) * cell);
    }
  }
}

/** Go's `legacyFillPlacementPoints`: the generator before unit counting and the window bitset. */
function legacyFillPlacementPoints(
  optim: SizedOptimizer,
  request: PlacementRequest,
  scratch: LegacyScratch,
  guard: OptimizationWorkGuard
): Point[] {
  const { node, minimizingSelf } = request;
  const seen = [...scratch.seen];
  for (const key of seen) {
    guard.step();
    scratch.seen.delete(key);
  }
  scratch.points = [];
  const dist = request.minUnocc + 1;
  const add = legacyAdder(optim, request.median, scratch, guard);
  for (let x = dist; x >= -dist; x--) {
    guard.step();
    const maxY = dist - Math.abs(x);
    for (let y = 0.0; y <= maxY; y++) {
      guard.step();
      if (y !== 0) iterPlacementsAroundPoint(node, { x, y: -y }, minimizingSelf, add);
      iterPlacementsAroundPoint(node, { x, y }, minimizingSelf, add);
    }
  }
  legacyLongDistance(optim, request, add, guard);
  if (node.herdAssignment !== undefined) scratch.points.push({ ...(node.topLeft as Point) });
  guard.add(scratch.points.length);
  return scratch.points;
}

/** A sized optimizer with Go's test literal `&sizedOptimizer{g: g, cellSize: g.CellSize}`. */
function literalOptimizer(g: Graph, fixedOrigin: Point | undefined): SizedOptimizer {
  const optim = new SizedOptimizer(g, undefined, undefined, new GoRand(0), []);
  (optim as { fixedOrigin: Point | undefined }).fixedOrigin = fixedOrigin;
  return optim;
}

function attempt(run: () => Point[]): { points: string; error: string } {
  try {
    return {
      points: run()
        .map((p) => `${p.x},${p.y}`)
        .join(' '),
      error: '',
    };
  } catch (error) {
    return { points: '', error: (error as Error).message };
  }
}

interface FillCall {
  optim: SizedOptimizer;
  legacy: LegacyScratch;
  request: PlacementRequest;
  guard: OptimizationWorkGuard;
  legacyGuard: OptimizationWorkGuard;
  label: string;
}

/** One call of both generators; whether it succeeded. */
function compareFill(call: FillCall): boolean {
  const { optim, request } = call;
  const got = attempt(() => fillPlacementPointsGuarded(optim, request, call.guard));
  const want = attempt(() =>
    legacyFillPlacementPoints(optim, request, call.legacy, call.legacyGuard)
  );
  expect(got.error, call.label).toBe(want.error);
  expect(call.guard.used, call.label).toBe(call.legacyGuard.used);
  if (got.error !== '') return false;
  expect(got.points, call.label).toBe(want.points);
  expect(optim.placementScratch.seenCount, call.label).toBe(call.legacy.seen.size);
  return true;
}

function longDistanceRequirements(
  random: GoRand,
  node: Node,
  nodes: readonly Node[]
): Map<Node, LongDistanceNeighborRequirements> {
  const requirements = new Map<Node, LongDistanceNeighborRequirements>();
  for (const other of nodes) {
    if (other !== node && random.intn(2) === 0) {
      requirements.set(other, {
        edgeCount: 3,
        maxWidth: random.intn(200),
        maxHeight: random.intn(200),
      });
    }
  }
  return requirements;
}

function fillTrial(
  random: GoRand,
  trial: number,
  tally: { failures: number; successes: number }
): void {
  const { g, nodes } = randomOptimizerGraph(random, 2 + random.intn(8));
  let fixedOrigin: Point | undefined;
  if (random.intn(3) === 0) {
    fixedOrigin = newPoint(random.intn(20) * 10 - 100, random.intn(20) * 10 - 100);
  }
  const optim = literalOptimizer(g, fixedOrigin);
  const node = nodes[random.intn(nodes.length)] as Node;
  if (random.intn(3) === 0) {
    node.longDistanceNeighborRequirements = longDistanceRequirements(random, node, nodes);
  }
  if (random.intn(4) === 0) node.herdAssignment = newHerdAssignment();
  const limit = random.intn(2) === 0 ? random.intn(4000) : UNLIMITED;
  const guard = new OptimizationWorkGuard('LocalOptimize', limit);
  const legacyGuard = new OptimizationWorkGuard('LocalOptimize', limit);
  const legacy: LegacyScratch = { seen: new Set(), points: [] };
  // Several calls share scratch: retained keys are charged on the next call.
  for (let call = 0; call < 4; call++) {
    const median = newPoint(random.intn(60) * 5 - 150, random.intn(60) * 5 - 150);
    const minUnocc = random.intn(4);
    const minimizingSelf = random.intn(4) !== 0;
    const request = { node, median, minUnocc, minimizingSelf };
    const label = `trial ${trial} call ${call}`;
    if (!compareFill({ optim, legacy, request, guard, legacyGuard, label })) {
      tally.failures++;
      break;
    }
    tally.successes++;
  }
}

function largeFillTrial(
  random: GoRand,
  trial: number,
  tally: { failures: number; successes: number }
): void {
  const cellSize = [3, 5, 10, 20][random.intn(4)] as number;
  const { g, nodes } = randomSpacingGraph(random, 2 + random.intn(6), cellSize);
  const node = nodes[random.intn(nodes.length)] as Node;
  node.topLeft ??= newPoint(0, 0);
  let fixedOrigin: Point | undefined;
  if (random.intn(3) === 0) {
    fixedOrigin = newPoint(random.intn(20) * 10 - 100, random.intn(20) * 10 - 100);
  }
  const optim = literalOptimizer(g, fixedOrigin);
  if (random.intn(4) === 0) node.herdAssignment = newHerdAssignment();
  const limit = random.intn(2) === 0 ? random.intn(30000) : UNLIMITED;
  const guard = new OptimizationWorkGuard('LocalOptimize', limit);
  const legacyGuard = new OptimizationWorkGuard('LocalOptimize', limit);
  const legacy: LegacyScratch = { seen: new Set(), points: [] };
  for (let call = 0; call < 3; call++) {
    const median = newPoint(
      random.intn(60) * 5 - 150 + random.intn(4) / 4,
      random.intn(60) * 5 - 150
    );
    const minUnocc = random.intn(6);
    const minimizingSelf = random.intn(4) !== 0;
    const request = { node, median, minUnocc, minimizingSelf };
    const label = `trial ${trial} call ${call}`;
    if (!compareFill({ optim, legacy, request, guard, legacyGuard, label })) {
      tally.failures++;
      break;
    }
    tally.successes++;
  }
}

describe('fillPlacementPointsGuarded', () => {
  it('matches the legacy generator (TestFillPlacementPointsMatchesLegacy)', () => {
    const random = new GoRand(7);
    const tally = { failures: 0, successes: 0 };
    for (let trial = 0; trial < 300; trial++) fillTrial(random, trial, tally);
    expect(tally.failures).toBeGreaterThan(0);
    expect(tally.successes).toBeGreaterThan(0);
  });

  it('matches the legacy generator for large nodes (TestFillPlacementPointsLargeNodesMatchesLegacy)', () => {
    const random = new GoRand(41);
    const tally = { failures: 0, successes: 0 };
    for (let trial = 0; trial < 300; trial++) largeFillTrial(random, trial, tally);
    // Go's run logs "61 budget failures, 755 successes".
    expect(tally).toEqual({ failures: 61, successes: 755 });
  }, 30_000);
});

function overlapOutcome(run: () => boolean): string {
  try {
    return String(run());
  } catch (error) {
    return `error ${(error as Error).message}`;
  }
}

describe('optimizerDoesOverlap', () => {
  it('matches the stepped scan (TestOptimizerDoesOverlapMatchesStepped)', () => {
    const random = new GoRand(11);
    const tally = { failures: 0, overlaps: 0, clear: 0 };
    for (let trial = 0; trial < 500; trial++) {
      const { nodes } = randomOptimizerGraph(random, 2 + random.intn(12));
      const node = nodes[random.intn(nodes.length)] as Node;
      const point = newPoint(random.intn(60) * 10 - 200, random.intn(60) * 10 - 200);
      const exceptions = nodes.filter(() => random.intn(5) === 0);
      const limit = random.intn(2) === 0 ? random.intn(60) : UNLIMITED;
      const fastGuard = new OptimizationWorkGuard('LocalOptimize', limit);
      const steppedGuard = new OptimizationWorkGuard('LocalOptimize', limit);
      const fast = overlapOutcome(() => optimizerDoesOverlap(node, point, exceptions, fastGuard));
      const stepped = overlapOutcome(() =>
        optimizerDoesOverlapStepped(node, point, exceptions, steppedGuard)
      );
      expect(fast, `trial ${trial}`).toBe(stepped);
      expect(fastGuard.used, `trial ${trial}`).toBe(steppedGuard.used);
      if (fast.startsWith('error')) tally.failures++;
      else if (fast === 'true') tally.overlaps++;
      else tally.clear++;
    }
    expect(tally.failures).toBeGreaterThan(0);
    expect(tally.overlaps).toBeGreaterThan(0);
    expect(tally.clear).toBeGreaterThan(0);
  });
});

describe('OptimizerSpatialIndex', () => {
  it('takes -0 and +0 for one point (TestOptimizerOccupancyTreatsSignedZeroAsEqual)', () => {
    const index = new OptimizerSpatialIndex();
    index.occupancyInsert(0, 30, 4);
    index.occupancyInsert(-0, 30, 9);
    expect(index.occupancyLookup(-0, 30)).toEqual([4, true]);
    expect(index.occupancyLookup(10, 30)[1]).toBe(false);
  });
});
