// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/optimizer_unoccupied_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/optimizer_unoccupied_test.go (d2
// 411e9ce52): TestOptimizerCheckedSetMatchesMap, TestFindClosestUnoccupiedMatchesLegacy and
// TestScorerMatchesNodeEdgeLength.
//
// TestFindClosestUnoccupiedMatchesLegacy compares Go's counted search with the legacy search of
// the test file. The port has only the stepped search (optimizer-unoccupied.ts), so it is the
// stepped search that is compared with the legacy one; Go's count of trials the counted search
// answered (`countedUnoccupiedUsable`) has no counterpart. Go compares the two checked sets' sorted
// keys; `OptimizerCheckedSet` keeps its keys private, so the spec compares the sizes and looks
// every legacy key up. Go logs its tallies; the spec asserts them, so each trial's graph is Go's.
// The stepped search is far slower here than Go's (about 16 s for both searches), hence the
// longer timeout.
//
// Not ported: TestScanTableMatchesOverlapScan and TestMoveNodeToBestMatchesStepped test the
// counted search's scan table and the counted `moveNodeToBest`, which the port does not have
// (D776). TestSwapSearchAfterMoveMatchesFresh, TestFillPlacementPointsLargeNodesMatchesLegacy,
// TestOptimizerMedianMatchesLegacy and TestSizelessOccupiedLogMatchesSnapshot are in
// optimizer-move-stepped.spec.ts, optimizer-work.spec.ts, optimization-guard-median.spec.ts and
// sizeless-optimizer.spec.ts.
// cspell:ignore optim

import { describe, expect, it } from 'vitest';
import { copyPoint, newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { GoRand } from '../go-rand/index.ts';
import { nodeDebugId } from '../layoutgraph/node-placement-access.ts';
import type { Node } from '../layoutgraph/node.ts';
import {
  MAX_OPTIMIZATION_WORK_UNITS,
  OptimizationResourceLimitError,
  OptimizationWorkGuard,
} from '../limits/optimization.ts';
import { newNodeEdgeLengthScorer, nodeEdgeLength } from '../placementcost/index.ts';
import type { EdgeLengthOptions } from '../placementcost/index.ts';
import { rebuildSpatialIndex } from './optimizer-spatial-index.ts';
import { placeUnplaced, randomSpacingGraph } from './optimizer-spec-helpers.ts';
import { OptimizerCheckedSet } from './optimizer-unoccupied.ts';
import {
  findClosestUnoccupiedDistanceStepped,
  isPointOccupiedGuarded,
} from './sized-optimizer-search.ts';
import { SizedOptimizer } from './sized-optimizer.ts';
import { roundToNearestCellSize } from './types.ts';

const UNLIMITED = Number.MAX_SAFE_INTEGER;
const MAX_CANDIDATES = 1_000_000;

/** Go's `map[geo.Point]struct{}`: `==` keys (-0 is +0), a NaN key never found, each one counted. */
class PointMap {
  private readonly keys = new Set<string>();
  size = 0;

  has(x: number, y: number): boolean {
    return !Number.isNaN(x) && !Number.isNaN(y) && this.keys.has(`${x},${y}`);
  }

  add(x: number, y: number): void {
    this.size++;
    if (!Number.isNaN(x) && !Number.isNaN(y)) this.keys.add(`${x},${y}`);
  }

  entries(): string[] {
    return [...this.keys];
  }
}

interface LegacySearch {
  optim: SizedOptimizer;
  node: Node;
  p: Point;
  minimizingSelf: boolean;
  checked: PointMap | undefined;
}

function checkedLimit(guard: OptimizationWorkGuard): Error {
  return new Error(
    `TALA ${guard.location} checked placement count exceeds limit ${MAX_CANDIDATES}`
  );
}

/** Records the offset; false when it was there already. */
function legacyMark(
  search: LegacySearch,
  x: number,
  y: number,
  guard: OptimizationWorkGuard
): boolean {
  const { checked } = search;
  if (checked === undefined) return true;
  if (checked.has(x, y)) return false;
  if (checked.size >= MAX_CANDIDATES) throw checkedLimit(guard);
  checked.add(x, y);
  return true;
}

function legacyOccupied(
  search: LegacySearch,
  x: number,
  y: number,
  guard: OptimizationWorkGuard
): boolean {
  return isPointOccupiedGuarded(search.optim, { x, y }, search.p, search.node, guard);
}

/** Go's `legacyFindUnoccupied`. */
function legacyFindUnoccupied(
  search: LegacySearch,
  x: number,
  y: number,
  guard: OptimizationWorkGuard
): boolean {
  guard.step();
  if (legacyMark(search, x, y, guard) && !legacyOccupied(search, x, y, guard)) return true;
  if (!search.minimizingSelf) return false;
  const { node, optim } = search;
  for (let i = x - node.width; i <= x; i += optim.cellSize) {
    for (let j = y - node.height; j <= y; j += optim.cellSize) {
      guard.step();
      if (i === x && j === y) continue;
      if (!legacyMark(search, i, j, guard)) continue;
      if (!legacyOccupied(search, i, j, guard)) return true;
    }
  }
  return false;
}

function legacyCandidate(search: LegacySearch, x: number, y: number): boolean {
  const { optim, p } = search;
  const cx = roundToNearestCellSize(p.x + x, optim.cellSize);
  const cy = roundToNearestCellSize(p.y + y, optim.cellSize);
  const fo = optim.fixedOrigin;
  return fo === undefined || (cx >= fo.x && cy >= fo.y);
}

/** Go's `legacyFindClosestUnoccupiedDistance`: the search before the counted walk. */
function legacyFindClosestUnoccupiedDistance(
  search: LegacySearch,
  guard: OptimizationWorkGuard
): number {
  const { optim, p, node } = search;
  if (search.checked !== undefined && search.checked.size > MAX_CANDIDATES) {
    throw checkedLimit(guard);
  }
  const cellSize = optim.cellSize;
  for (let curr = 0.0; curr <= 100.0; curr++) {
    guard.step();
    const currCell = curr * cellSize;
    let x = currCell;
    let y = 0.0;
    while (x >= -currCell) {
      guard.step();
      if (y !== 0 && legacyCandidate(search, x, -y) && legacyFindUnoccupied(search, x, -y, guard)) {
        return curr;
      }
      if (legacyCandidate(search, x, y) && legacyFindUnoccupied(search, x, y, guard)) return curr;
      y += x > 0 ? cellSize : -cellSize;
      x -= cellSize;
    }
  }
  throw new Error(
    `could not find closest unoccupied distance for p=(${p.x}, ${p.y}), node=${nodeDebugId(node)}`
  );
}

/** The result or the error of `run`, as one string. */
function outcome(run: () => number): { text: string; error: unknown } {
  try {
    return { text: `ok ${run()}`, error: undefined };
  } catch (error) {
    return { text: `error ${(error as Error).message}`, error };
  }
}

/** A sized optimizer of `g` with Go's test literal `&sizedOptimizer{g: g, cellSize: g.CellSize}`. */
function literalOptimizer(g: SizedOptimizer['g'], fixedOrigin: Point | undefined): SizedOptimizer {
  const optim = new SizedOptimizer(g, undefined, undefined, new GoRand(0), []);
  (optim as { fixedOrigin: Point | undefined }).fixedOrigin = fixedOrigin;
  return optim;
}

function expectSameChecked(set: OptimizerCheckedSet, legacy: PointMap, label: string): void {
  expect(set.len(), label).toBe(legacy.size);
  const missing = legacy.entries().filter((key) => {
    const [x, y] = key.split(',').map(Number) as [number, number];
    return !set.has(x, y);
  });
  expect(missing, label).toEqual([]);
}

describe('OptimizerCheckedSet', () => {
  it('behaves as a Go map of points (TestOptimizerCheckedSetMatchesMap)', () => {
    const random = new GoRand(3);
    const set = new OptimizerCheckedSet();
    // The keys in insertion order, which `truncate` rolls back to.
    let reference: Point[] = [];
    let lookup = new PointMap();
    const values = [0, -0, 1, -1, 2.5, NaN, 1e9, -7];
    for (let i = 0; i < 20000; i++) {
      const x = (values[random.intn(values.length)] as number) + random.intn(40);
      const y = (values[random.intn(values.length)] as number) - random.intn(40);
      const want = lookup.has(x, y);
      expect(set.has(x, y), `has(${x}, ${y})`).toBe(want);
      if (!want) {
        reference.push({ x, y });
        lookup.add(x, y);
        set.add(x, y);
      }
      expect(set.len()).toBe(lookup.size);
      if (random.intn(500) === 0) {
        // Roll back to a random mark; the reference is rebuilt from the surviving keys.
        const n = random.intn(set.len() + 1);
        set.truncate(n);
        reference = reference.slice(0, n);
        lookup = new PointMap();
        for (const key of reference) lookup.add(key.x, key.y);
        expect(set.len()).toBe(lookup.size);
      }
    }
  });
});

interface Tally {
  failures: number;
  successes: number;
  other: number;
}

function closestTrial(random: GoRand, trial: number, tally: Tally): void {
  const cellSize = [5, 10, 20, 30, 7][random.intn(5)] as number;
  const { g, nodes } = randomSpacingGraph(random, 2 + random.intn(18), cellSize);
  const node = nodes[random.intn(nodes.length)] as Node;
  node.topLeft ??= newPoint(0, 0);
  let fixedOrigin: Point | undefined;
  if (random.intn(4) === 0) {
    fixedOrigin = newPoint(random.intn(30) * 10 - 200, random.intn(30) * 10 - 200);
  }
  const optim = literalOptimizer(g, fixedOrigin);
  rebuildSpatialIndex(
    optim,
    new OptimizationWorkGuard('LocalOptimize', MAX_OPTIMIZATION_WORK_UNITS)
  );
  let limit = UNLIMITED;
  switch (random.intn(3)) {
    case 0:
      limit = random.intn(3000);
      break;
    case 1:
      limit = random.intn(60000);
      break;
  }
  const guard = new OptimizationWorkGuard('LocalOptimize', limit);
  const legacyGuard = new OptimizationWorkGuard('LocalOptimize', limit);
  let set: OptimizerCheckedSet | undefined;
  let legacySet: PointMap | undefined;
  if (random.intn(2) === 0) {
    set = new OptimizerCheckedSet();
    legacySet = new PointMap();
  }
  // Two searches share the checked set, like the hub re-search.
  for (let call = 0; call < 2; call++) {
    let p = newPoint(random.intn(80) * 5 - 200, random.intn(80) * 5 - 200);
    if (random.intn(3) === 0) p = copyPoint(node.topLeft);
    const minimizingSelf = random.intn(5) !== 0;
    if (call === 1 && node.edges.length > 0 && random.intn(2) === 0) {
      // The hub re-search runs with fewer edges.
      node.edges = node.edges.slice(0, -1);
    }
    const label = `trial ${trial} call ${call}`;
    const got = outcome(() =>
      findClosestUnoccupiedDistanceStepped(optim, { node, p, minimizingSelf, checked: set }, guard)
    );
    const want = outcome(() =>
      legacyFindClosestUnoccupiedDistance(
        { optim, node, p, minimizingSelf, checked: legacySet },
        legacyGuard
      )
    );
    expect(got.text, label).toBe(want.text);
    expect(guard.used, label).toBe(legacyGuard.used);
    if (set !== undefined) expectSameChecked(set, legacySet as PointMap, label);
    if (got.error !== undefined) {
      if (got.error instanceof OptimizationResourceLimitError) tally.failures++;
      else tally.other++;
      break;
    }
    tally.successes++;
  }
}

describe('findClosestUnoccupiedDistanceStepped', () => {
  it('matches the legacy search (TestFindClosestUnoccupiedMatchesLegacy)', () => {
    const random = new GoRand(23);
    const tally: Tally = { failures: 0, successes: 0, other: 0 };
    for (let trial = 0; trial < 1500; trial++) closestTrial(random, trial, tally);
    // Go's run logs "414 budget failures, 2290 successes (2290 counted), 2 other errors".
    expect(tally).toEqual({ failures: 414, successes: 2290, other: 2 });
  }, 60_000);
});

describe('NodeEdgeLengthScorer', () => {
  it('scores as nodeEdgeLength does (TestScorerMatchesNodeEdgeLength)', () => {
    const random = new GoRand(17);
    const options: EdgeLengthOptions = { includeNodeSizes: true, penalizeDirection: true };
    for (let trial = 0; trial < 300; trial++) {
      const { nodes } = randomSpacingGraph(random, 2 + random.intn(10), 10);
      placeUnplaced(random, nodes);
      const node = nodes[random.intn(nodes.length)] as Node;
      const scorer = newNodeEdgeLengthScorer(node, options);
      for (let k = 0; k < 4; k++) {
        node.topLeft = newPoint(random.intn(50) * 10 - 150, random.intn(50) * 10 - 150);
        expect(scorer.score(), `trial ${trial}`).toBe(nodeEdgeLength(node, options));
      }
      scorer.close();
    }
  });
});
