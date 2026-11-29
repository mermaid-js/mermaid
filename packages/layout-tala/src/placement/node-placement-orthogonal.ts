// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/node_placement.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/node_placement.go (d2 411e9ce52):
// `placeNodesOrthogonally`, the placement of one level (after Freivalds and Glagolevs, "Graph
// Compact Orthogonal Layout Algorithm"), with `validateGridAlignment` and `validateCellSize`.
// cspell:ignore Freivalds Glagolevs sizeless Sizeless

import type { Box } from '../geo/box.ts';
import { copyPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { mod, pow } from '../go-math/index.ts';
import type { GoRand } from '../go-rand/index.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { joinDistancedClusters } from '../grouping/join.ts';
import { InvariantError } from '../invariant/errors.ts';
import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import { graphTurnCost, halveTurnCost } from '../layoutgraph/graph-costs.ts';
import { syncNestedGeometry } from '../layoutgraph/graph-placement.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { graphFixedNodes } from '../layoutgraph/node-fit-placement.ts';
import { moveNodeAbsWithChildren, moveNodeWithChildren } from '../layoutgraph/node-overlap.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { syncHerdFences } from '../proximity/herding.ts';
import type { LayoutAxis } from './axis.ts';
import { axisOpposite, HORIZONTAL_AXIS, VERTICAL_AXIS } from './axis.ts';
import { CompactionSchedule } from './compaction-schedule.ts';
import { compaction } from './compaction.ts';
import { initializeNodes } from './initialize.ts';
import { newSizedOptimizer } from './sized-optimizer.ts';
import type { SizedOptimizer } from './sized-optimizer.ts';
import { newSizelessOptimizer } from './sizeless-optimizer.ts';
import { initializeByGraphDistance } from './stress-initialize.ts';
import {
  COMPACTION_FACTOR,
  MAX_QUIET_SIZED_PASSES,
  MAX_SIZED_PHASE_WORK,
  NODE_PLACEMENT_ITERATIONS,
} from './tuning.ts';
import { roundToPreviousCellSize } from './types.ts';

/** Compaction runs every `COMPACTION_ITERATION` passes, alternating the axis. */
const COMPACTION_ITERATION = 9;

/** Go's parameters of `placeNodesOrthogonally`. */
export interface OrthogonalPlacement {
  root: Node | undefined;
  subgraph: Graph;
  edgeAbductions: readonly EdgeAbduction[] | undefined;
  random: GoRand;
  obstacles: readonly Box[];
  /** Go's optional `seed ...int64`: an even seed starts from the graph-distance layout. */
  seed?: bigint | number;
}

/** The annealing state shared by the phases of one level. */
interface Anneal {
  ctx: RunContext;
  p: OrthogonalPlacement;
  compactions: CompactionSchedule;
  idle: boolean;
  numIterations: number;
  temp: number;
  coolingFactor: number;
  compactionAxis: LayoutAxis;
}

function isEven(seed: bigint | number): boolean {
  return typeof seed === 'bigint' ? seed % 2n === 0n : seed % 2 === 0;
}

function fixedTopLeftOf(node: Node): Point {
  const p = node.fixedTopLeft;
  if (p === undefined) throw new GoPanic(`TALA node ${String(node.id)} is not fixed`);
  return p;
}

/** Moves the level so the first fixed node is at its pin, then puts every fixed node at its pin. */
function shiftToFixed(subgraph: Graph, fixed: readonly Node[], exactCopy: boolean): void {
  const first = fixed[0];
  if (first === undefined) return;
  const topLeft = first.topLeft as Point;
  const dx = fixedTopLeftOf(first).x - topLeft.x;
  const dy = fixedTopLeftOf(first).y - topLeft.y;
  for (const n of subgraph.nodes) moveNodeWithChildren(n, dx, dy);
  // Exactly, ignoring the cell alignment.
  for (const n of fixed) {
    const pin = fixedTopLeftOf(n);
    if (exactCopy) n.topLeft = copyPoint(pin);
    else moveNodeAbsWithChildren(n, pin.x, pin.y);
  }
}

/** The sizeless phase: annealing on unit cells, compacting every few passes. */
function sizelessPhase(a: Anneal): void {
  const { ctx, p } = a;
  const sizeless = newSizelessOptimizer(ctx, p.subgraph, p.random);
  // In a level whose nodes the optimizers may not move, the passes change nothing: they only
  // charge budgets and draw numbers nothing after the level uses. The compactions still run.
  a.idle = sizeless.idle() && ctx.skipIdlePasses !== false;
  const passes = Math.trunc(a.numIterations / 2);
  for (let i = 0; i < passes; i++) {
    if (!a.idle) sizeless.optimize(ctx, a.temp);
    if (i % COMPACTION_ITERATION === 0) {
      a.compactions.run(ctx, p.subgraph, { axis: a.compactionAxis, factor: COMPACTION_FACTOR });
      a.compactionAxis = axisOpposite(a.compactionAxis);
      sizeless.resetOccupied();
    }
    a.temp = a.temp * a.coolingFactor;
  }
}

/** From unit cells to sizes: inflate both axes, pin, and align every free node to a cell. */
function transition(a: Anneal, fixed: readonly Node[]): void {
  const { ctx, p } = a;
  const subgraph = p.subgraph;
  for (const axis of [HORIZONTAL_AXIS, VERTICAL_AXIS]) {
    compaction(ctx, subgraph, {
      edgeAbductions: p.edgeAbductions,
      axis,
      includeSizes: true,
      factor: COMPACTION_FACTOR,
      transition: true,
    });
  }
  shiftToFixed(subgraph, fixed, false);
  validateCellSize(subgraph);
  for (const n of subgraph.nodes) {
    if (n.fixedTopLeft !== undefined) continue;
    const topLeft = n.topLeft as Point;
    let x = topLeft.x;
    let y = topLeft.y;
    if (mod(topLeft.x, subgraph.cellSize) !== 0)
      x = roundToPreviousCellSize(topLeft.x, subgraph.cellSize);
    if (mod(topLeft.y, subgraph.cellSize) !== 0)
      y = roundToPreviousCellSize(topLeft.y, subgraph.cellSize);
    if (x !== topLeft.x || y !== topLeft.y) moveNodeAbsWithChildren(n, x, y);
  }
  validateGridAlignment(subgraph);
  // The turn cost is cached for the edge-length estimates; with the high compaction factor
  // the overall length is about half of it.
  graphTurnCost(subgraph);
  halveTurnCost(subgraph);
}

/** Compacts, joins distant clusters and syncs the herd fences, keeping the optimizer's scores. */
function sizedCompaction(a: Anneal, sized: SizedOptimizer, factor: number): void {
  const { ctx, p } = a;
  // These stages only move nodes and set herd fences.
  sized.beginExternalChanges();
  a.compactions.run(ctx, p.subgraph, {
    edgeAbductions: p.edgeAbductions,
    axis: a.compactionAxis,
    includeSizes: true,
    factor,
  });
  a.compactionAxis = axisOpposite(a.compactionAxis);
  joinDistancedClusters(ctx, p.subgraph);
  syncHerdFences(p.subgraph);
  sized.endExternalChanges();
}

/**
 * The sized phase anneals from the sizeless phase's temperature down to 0.2. A level whose
 * phase would score more than `MAX_SIZED_PHASE_WORK` edge terms runs only as many passes as
 * fit, cooling to the same final temperature; each compaction among them takes the factor of
 * the matching point of the full schedule.
 */
function sizedPhase(a: Anneal, sized: SizedOptimizer): void {
  const { ctx, numIterations } = a;
  const firstSized = Math.trunc(numIterations / 2) + 1;
  let endSized = numIterations;
  const edges = a.p.subgraph.edges.length;
  if (edges > 0 && endSized - firstSized > Math.trunc(MAX_SIZED_PHASE_WORK / (2 * edges))) {
    const passes = Math.max(1, Math.trunc(MAX_SIZED_PHASE_WORK / (2 * edges)));
    endSized = firstSized + passes;
    a.coolingFactor = pow(0.2 / a.temp, 1.0 / passes);
  }
  let quietPasses = 0;
  for (let i = firstSized; i < endSized; i++) {
    if (a.idle) {
      if (i === firstSized) sized.optimize(ctx, a.temp);
    } else if (sized.optimize(ctx, a.temp)) {
      quietPasses = 0;
    } else if (++quietPasses >= MAX_QUIET_SIZED_PASSES) {
      // Settled: the rest of the phase and its compactions are skipped.
      break;
    }
    if (i % COMPACTION_ITERATION === 0) {
      let vi = i;
      if (endSized < numIterations) {
        vi =
          firstSized +
          Math.trunc(((i - firstSized) * (numIterations - firstSized)) / (endSized - firstSized));
      }
      const factor = Math.max(1.0, 1.0 + (2.0 * (numIterations - vi - 30)) / (0.5 * numIterations));
      sizedCompaction(a, sized, factor);
    }
    a.temp = a.temp * a.coolingFactor;
  }
}

/** The sized optimizer's phase, the last joins and the passes at temperature 0. */
function sizedPlacement(a: Anneal, fixed: readonly Node[]): void {
  const { ctx, p } = a;
  const sized = newSizedOptimizer(ctx, p.subgraph, p.root, p.edgeAbductions, p.random, p.obstacles);
  try {
    // Scores are kept across the optimize calls; the stages between them are bracketed.
    sized.enableScoreMemo(ctx);
    syncHerdFences(p.subgraph);
    sizedPhase(a, sized);
    sized.beginExternalChanges();
    joinDistancedClusters(ctx, p.subgraph);
    syncHerdFences(p.subgraph);
    sized.endExternalChanges();
    for (let i = 0; i < 10 && !a.idle; i++) if (!sized.optimize(ctx, 0.0)) break;
    shiftToFixed(p.subgraph, fixed, true);
  } finally {
    sized.release();
  }
}

/**
 * Go's `placeNodesOrthogonally`: initializes the level, anneals it on unit cells (the sizeless
 * phase), inflates it to the nodes' sizes, then anneals it with sizes. Go's package variable
 * `skipIdlePasses` is `ctx.skipIdlePasses` (unset: `true`).
 */
export function placeNodesOrthogonally(ctx: RunContext, p: OrthogonalPlacement): void {
  const subgraph = p.subgraph;
  const fixed = graphFixedNodes(subgraph) ?? [];
  let initialized = false;
  if (p.seed !== undefined && isEven(p.seed))
    initialized = initializeByGraphDistance(ctx, subgraph);
  if (!initialized) initializeNodes(ctx, subgraph);
  // The inner cluster nodes and container children move with this level.
  syncNestedGeometry(subgraph);
  const n = subgraph.nodes.length;
  const numIterations = Math.trunc(NODE_PLACEMENT_ITERATIONS * Math.sqrt(n));
  const temp = 2 * Math.sqrt(n);
  const a: Anneal = {
    ctx,
    p,
    compactions: new CompactionSchedule(ctx.scoreMemoStats),
    idle: false,
    numIterations,
    temp,
    coolingFactor: pow(0.2 / temp, 1.0 / numIterations),
    compactionAxis: HORIZONTAL_AXIS,
  };
  try {
    sizelessPhase(a);
    transition(a, fixed);
    sizedPlacement(a, fixed);
  } finally {
    a.compactions.release();
  }
}

/** Go's `validateGridAlignment`: every free node is placed on a cell. */
export function validateGridAlignment(g: Graph): void {
  validateCellSize(g);
  for (const node of g.nodes) {
    if (node.fixedTopLeft !== undefined) continue;
    const topLeft = node.topLeft;
    if (topLeft === undefined) throw new InvariantError(`node ${String(node.id)} has no position`);
    if (mod(topLeft.x, g.cellSize) !== 0 || mod(topLeft.y, g.cellSize) !== 0) {
      throw new InvariantError(
        `node ${String(node.id)} at (${topLeft.x}, ${topLeft.y}) is not aligned to cell size ${g.cellSize}`
      );
    }
  }
}

/** Go's `validateCellSize`: a whole number of at least 1. */
export function validateCellSize(g: Graph): void {
  if (g.cellSize < 1 || !Number.isFinite(g.cellSize) || Math.trunc(g.cellSize) !== g.cellSize) {
    throw new InvariantError(`invalid cell size ${g.cellSize}`);
  }
}
