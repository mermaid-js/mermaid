// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/optimizer_search3_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/optimizer_search3_test.go (d2
// 411e9ce52): `TestScoreMemoOptimizeCallsMatchWithout`, with its graphs `rowSpacingGraph` and
// `crossingRowGraph`. The memo never answers a score in the port: its `usable()` always says no,
// as Go's does without a cancellable context (see optimizer-score-memo.ts). So this spec can see
// no memo hit, and Go's demand for memo hits and lower-bound hits is left out. What it checks is
// the memo's epoch and clock bookkeeping, which the quiet skips of the swap search and the
// transpose read (optimizer-quiet.ts), in verify mode; the memo's lookup, store and growth are
// checked by optimizer-score-memo.spec.ts alone.
//
// Not ported from the same file, Go-only paths the port does not have:
// `TestCountedMoveAndSwapMatchSteppedWithDone`, `TestCountedMoveWithDescendantsMatchesStepped`
// (the counted closest-unoccupied search and canMove checks), `TestCountedMoveRecordsFullScores`
// (only the counted path records the node's scores), `TestScoreMemoPlacementMatchesWithout` and
// `TestScoreMemoBookkeepingRandomOperations` (they demand memo hits, which need a cancellable
// context; the bookkeeping test's operations never reach a quiet check, so without hits it
// checks nothing).
// cspell:ignore Intn
import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import { copyPoint, newPoint } from '../geo/point.ts';
import { GoRand } from '../go-rand/index.ts';
import { NODE_GAP } from '../layoutgraph/geometry-gaps.ts';
import { graphTurnCost } from '../layoutgraph/graph-costs.ts';
import { addNodeUnchecked, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newHerdAssignment } from '../layoutgraph/herding.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import type { RunContext, ScoreMemoStats } from '../layoutgraph/run-context.ts';
import { MAX_OPTIMIZATION_WORK_UNITS } from '../limits/optimization.ts';
import { placeUnplaced, randomSpacingGraph } from './optimizer-spec-helpers.ts';
import type { RandomGraph } from './optimizer-spec-helpers.ts';
import { newSizedOptimizer } from './sized-optimizer.ts';
import type { SizedOptimizer } from './sized-optimizer.ts';

/**
 * Go's `rowSpacingGraph`: equal-height nodes in a row, gaps of exactly `NodeGap`, joined only
 * where they are not row neighbours, so neighbours can often trade places.
 */
function rowSpacingGraph(random: GoRand, count: number): RandomGraph {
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

/**
 * Go's `crossingRowGraph`: a row of equal nodes and fixed anchors far below, each row node
 * joined to the anchor under another row position.
 */
function crossingRowGraph(random: GoRand, count: number): RandomGraph {
  const g = newGraph();
  const row: Node[] = [];
  for (let i = 0; i < count; i++) {
    const node = newNode(i + 1, 40, 40);
    node.topLeft = newPoint(i * (40 + NODE_GAP), 0);
    addNodeUnchecked(g, node);
    row.push(node);
  }
  for (const [i, j] of random.perm(count).entries()) {
    const anchor = newNode(count + i + 1, 40, 40);
    anchor.topLeft = newPoint(j * (40 + NODE_GAP), 400);
    anchor.fixedTopLeft = copyPoint(anchor.topLeft);
    addNodeUnchecked(g, anchor);
    connect(g, row[i] as Node, anchor);
  }
  g.cellSize = NODE_GAP;
  return { g, nodes: row };
}

function newStats(fields: Partial<ScoreMemoStats>): ScoreMemoStats {
  return {
    off: false,
    verify: false,
    lookups: 0,
    hits: 0,
    lowerBounded: 0,
    quietSwaps: 0,
    quietTransposes: 0,
    compactionSkips: 0,
    mismatches: 0,
    firstMismatch: '',
    ...fields,
  };
}

function bits(v: number): string {
  return Object.is(v, -0) ? '-0' : String(v);
}

/** Go's `positionsBits`. */
function positionsBits(g: Graph): string {
  return g.nodes.map((n) => `${bits(n.topLeft?.x ?? NaN)},${bits(n.topLeft?.y ?? NaN)}`).join(';');
}

const HERD_ORIENTATIONS = [
  Orientation.Top,
  Orientation.Bottom,
  Orientation.Left,
  Orientation.Right,
];

/** The trial's graph, as Go draws it. */
function trialGraph(random: GoRand): RandomGraph {
  let graph: RandomGraph;
  switch (random.intn(3)) {
    case 0:
      graph = rowSpacingGraph(random, 3 + random.intn(8));
      break;
    case 1:
      graph = crossingRowGraph(random, 3 + random.intn(6));
      break;
    default:
      graph = randomSpacingGraph(
        random,
        3 + random.intn(12),
        [5, 10, 20][random.intn(3)] as number
      );
  }
  for (const n of graph.nodes) {
    placeUnplaced(random, [n]);
    if (random.intn(4) === 0) {
      n.herdAssignment = newHerdAssignment();
      n.herdAssignment.orientation = HERD_ORIENTATIONS[random.intn(4)] as Orientation;
    }
  }
  return graph;
}

/** One optimize call at `temp`, under a limit Go draws, as one log line. */
function optimizeCall(
  ctx: RunContext,
  optim: SizedOptimizer,
  random: GoRand,
  call: { index: number; temp: number }
): string {
  let limit = MAX_OPTIMIZATION_WORK_UNITS;
  switch (random.intn(6)) {
    case 0:
      limit = random.intn(20000);
      break;
    case 1:
      limit = random.intn(400000);
      break;
  }
  let outcome: string;
  try {
    outcome = `${String(optim.optimizeWithLimit(ctx, call.temp, limit))} <nil>`;
  } catch (error) {
    outcome = `false ${(error as Error).message}`;
  }
  return `call ${call.index}: ${outcome} ${positionsBits(optim.g)} next ${String(optim.randGenerator.int63())}`;
}

/** What the optimizer's owner may do between calls: move a node, with or without telling it. */
function betweenCalls(optim: SizedOptimizer, random: GoRand, nodes: readonly Node[]): void {
  const g = optim.g;
  switch (random.intn(6)) {
    case 0: {
      const moved = nodes[random.intn(nodes.length)] as Node;
      const at = moved.topLeft as { x: number; y: number };
      moved.topLeft = newPoint(at.x + g.cellSize, at.y);
      optim.scores.invalidate();
      break;
    }
    case 1:
    case 2:
      // A stage that moves a node (or none) between calls.
      optim.beginExternalChanges();
      if (random.intn(2) === 0) {
        const moved = nodes[random.intn(nodes.length)] as Node;
        const at = moved.topLeft as { x: number; y: number };
        moved.topLeft = newPoint(at.x, at.y - g.cellSize);
      }
      optim.endExternalChanges();
      break;
  }
}

/** One trial's log of calls, with the memo configured by `stats`. */
function runTrial(seed: number, stats: ScoreMemoStats): string[] {
  const random = new GoRand(seed);
  const { g, nodes } = trialGraph(random);
  graphTurnCost(g);
  const ctx = newRunContext('test');
  let optim: SizedOptimizer;
  try {
    optim = newSizedOptimizer(ctx, g, undefined, undefined, new GoRand(seed), []);
  } catch (error) {
    return [(error as Error).message];
  }
  optim.enableScoreMemo({ ...ctx, scoreMemoStats: stats });
  const log: string[] = [];
  for (const [index, temp] of [2, 1.5, 1, 0.5, 0.2, 0, 0, 0, 0].entries()) {
    log.push(optimizeCall(ctx, optim, random, { index, temp }));
    betweenCalls(optim, random, nodes);
  }
  return log;
}

/**
 * Go's trials whose runs take over a second each in the port (about 95 s of the trials' 98 s
 * with the memo off): the port's closest-unoccupied search and canMove checks are the stepped
 * ones (optimizer-unoccupied.ts), which Go answers from a table, and its scoring has one plain path (D776). They are left out of the unit suite.
 */
const SLOW_TRIALS = new Set([0, 5, 8, 10, 18, 31, 35, 40, 55, 56, 72, 75]);

describe('sized optimizer score memo', () => {
  it(
    'keeps the memo bookkeeping that the quiet skips read, as without the memo (TestScoreMemoOptimizeCallsMatchWithout)',
    { timeout: 60_000 },
    () => {
      const on = newStats({ verify: true });
      let failures = 0;
      for (let trial = 0; trial < 80; trial++) {
        if (SLOW_TRIALS.has(trial)) continue;
        const seed = 600 + trial;
        const got = runTrial(seed, on);
        const want = runTrial(seed, newStats({ off: true }));
        expect(got, `trial ${trial}`).toEqual(want);
        failures += got.filter((line) => line.includes('exceeds') || line.includes('limit')).length;
      }
      expect(on.mismatches, on.firstMismatch).toBe(0);
      expect(failures).toBeGreaterThan(0);
    }
  );
});
