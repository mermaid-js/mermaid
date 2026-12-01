// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/sized_optimizer.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/sized_optimizer.go (d2 411e9ce52): the
// sized optimizer (`sizedOptimizer`, `newSizedOptimizer`, `optimize`, `optimizeWithLimit`,
// `optimizeGuarded`, the hub re-search with `withHubSpokesSuppressed`, the score-memo bookkeeping
// of moves, swaps, transposes and external changes, and `medianPointGuarded`). The rest of the
// Go file is in `sized-optimizer-search.ts` (the closest-unoccupied search),
// `sized-optimizer-swap.ts` (the swap search, `scoreInPlace`, the herd fence sync) and
// `optimizer-placements.ts` (the candidate generation); the methods below of the same names call
// them.
//
// The methods of `sizedOptimizer` that Go writes in this file are methods of `SizedOptimizer`;
// those in the other optimizer files are functions there, with the optimizer first. The fields
// are public: those files read and write them, as Go's do.
// cspell:ignore optim Unocc unpositioned

import type { Box } from '../geo/box.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { round } from '../go-math/index.ts';
import type { GoRand } from '../go-rand/index.ts';
import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { containerFixedOrigin } from '../layoutgraph/graph-validation.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { adjacent } from '../layoutgraph/node-geometry.ts';
import { nodeDebugId } from '../layoutgraph/node-placement-access.ts';
import { owningContainer } from '../layoutgraph/node.ts';
import type { LongDistanceNeighborRequirements, Node } from '../layoutgraph/node.ts';
import { MAX_TOPOLOGY_REFERENCES } from '../layoutgraph/structure-limits.ts';
import { ensureTransactionWorkGuard } from '../layoutgraph/run-context.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import {
  MAX_OPTIMIZATION_WORK_UNITS,
  OptimizationWorkGuard,
  shuffle,
} from '../limits/optimization.ts';
import { MAX_ENGINE_EDGES, MAX_ENGINE_NODES } from '../limits/work.ts';
import type { WorkGuard } from '../limits/work.ts';
import {
  captureOptimizerMutationStateInto,
  optimizerFixedOrigin,
  optimizerIsDescendantOf,
  optimizerMedian,
  optimizerMedianToNeighborsInto,
  optimizerSwapPositions,
  OptimizerMutationSnapshot,
} from './optimization-guard.ts';
import { OptimizerCurrentScore, moveNodeToBestAfterSearch } from './optimizer-move.ts';
import { OptimizerMoveScratch } from './optimizer-move-scratch.ts';
import { fillPlacementPointsGuarded, PlacementPointsScratch } from './optimizer-placements.ts';
import type { PlacementRequest } from './optimizer-placements.ts';
import {
  quietState,
  releaseQuiet,
  swapCandidateUnlessQuiet,
  transposeUnlessQuiet,
} from './optimizer-quiet.ts';
import type { OptimizerQuietNode } from './optimizer-quiet.ts';
import { OptimizerScoreMemo } from './optimizer-score-memo.ts';
import { OptimizerSpatialIndex, rebuildSpatialIndex } from './optimizer-spatial-index.ts';
import {
  findClosestUnoccupiedDistanceCounted,
  OptimizerCheckedSet,
  OptimizerUnoccupiedSearch,
} from './optimizer-unoccupied.ts';
import {
  checkClosestUnoccupiedInputs,
  findClosestUnoccupiedDistanceStepped,
  isPointOccupiedGuarded,
} from './sized-optimizer-search.ts';
import { bestSwapCandidate, scoreInPlace, syncHerdFencesGuarded } from './sized-optimizer-swap.ts';
import type { InPlaceScores } from './sized-optimizer-swap.ts';
import { placementTranspose as transpose } from './transpose.ts';

/** What one node's search shares between its first placement and a hub re-search. */
export interface NodeSearch {
  node: Node;
  temp: number;
  protrudingChildren: Node[];
  minimizingSelf: boolean;
  checkedPositionsCache: OptimizerCheckedSet | undefined;
}

/**
 * Go's `withHubSpokesSuppressed`: runs `fn` with the hub's spoke edges taken out of its edge
 * list; the original list comes back however `fn` ends.
 */
export function withHubSpokesSuppressed(
  node: Node | undefined,
  spokes: readonly (Node | undefined)[],
  guard: OptimizationWorkGuard,
  fn: () => void
): void {
  if (node === undefined) {
    throw new Error('TALA LocalOptimize cannot suppress spokes on a nil hub');
  }
  if (spokes.length > MAX_ENGINE_NODES || node.edges.length > MAX_ENGINE_EDGES) {
    throw new Error('TALA LocalOptimize hub suppression inputs exceed engine limits');
  }
  const originalEdges = node.edges;
  const removed = originalEdges.map(() => false);
  try {
    for (const spoke of spokes) {
      guard.step();
      if (spoke === undefined) throw new Error('TALA LocalOptimize found a nil hub spoke');
      markSpokeEdge(node, originalEdges, removed, spoke, guard);
    }
    const workingEdges: Edge[] = [];
    for (let i = 0; i < originalEdges.length; i++) {
      guard.step();
      if (removed[i] !== true) workingEdges.push(originalEdges[i] as Edge);
    }
    node.edges = workingEdges;
    fn();
  } finally {
    node.edges = originalEdges;
  }
}

/**
 * Part of Go's `withHubSpokesSuppressed`: marks the first unmarked edge of the hub that joins it
 * to `spoke`, one step per edge looked at.
 */
function markSpokeEdge(
  node: Node,
  originalEdges: readonly Edge[],
  removed: boolean[],
  spoke: Node,
  guard: OptimizationWorkGuard
): void {
  for (let i = 0; i < originalEdges.length; i++) {
    guard.step();
    if (removed[i] === true) continue;
    const edge = originalEdges[i] as Edge;
    if (edge.from !== node && edge.to !== node) {
      throw new Error('TALA LocalOptimize found a malformed hub edge');
    }
    if (adjacent(node, edge) === spoke) {
      removed[i] = true;
      return;
    }
  }
}

/** Go's `sizedOptimizer`. Make one with `newSizedOptimizer`. */
export class SizedOptimizer {
  readonly mutationScratch = new OptimizerMutationSnapshot();
  readonly g: Graph;
  readonly edgeAbductions: readonly EdgeAbduction[] | undefined;
  readonly randGenerator: GoRand;
  readonly fixedOrigin: Point | undefined;
  readonly symmetryCost: number;
  readonly cellSize: number;
  readonly obstacles: readonly Box[];
  readonly checkedPositions = new OptimizerCheckedSet();
  readonly placementScratch = new PlacementPointsScratch();
  readonly spatialIndex = new OptimizerSpatialIndex();
  readonly unoccupied = new OptimizerUnoccupiedSearch();
  current = new OptimizerCurrentScore();
  /** The shuffled node indices of one pass and of one swap search. */
  nodeOrder: number[] = [];
  swapOrder: number[] = [];
  neighbors: Node[] = [];
  /** Scores kept across passes (`OptimizerScoreMemo`). */
  readonly scores = new OptimizerScoreMemo();
  /** The last `moveNodeToBest` left every node it moved at its exact starting bits. */
  moveExact = false;
  /** The running optimize call's transaction guard. */
  txGuard: WorkGuard | undefined = undefined;
  herdValues: number[] = [];
  readonly moveScratch = new OptimizerMoveScratch();
  /** Per graph node, the states in which its swap search and transpose found nothing. */
  quiet: OptimizerQuietNode[] = [];

  constructor(
    g: Graph,
    root: Node | undefined,
    edgeAbductions: readonly EdgeAbduction[] | undefined,
    randGenerator: GoRand,
    obstacles: readonly Box[]
  ) {
    this.g = g;
    this.edgeAbductions = edgeAbductions;
    this.randGenerator = randGenerator;
    this.fixedOrigin = containerFixedOrigin(g, root);
    this.symmetryCost = g.cellSize;
    this.cellSize = g.cellSize;
    this.obstacles = obstacles;
  }

  /**
   * Go's `enableScoreMemo`: scores are reused across optimize calls. The caller then brackets
   * what it runs between optimize calls with `beginExternalChanges` and `endExternalChanges`.
   */
  enableScoreMemo(ctx: RunContext): void {
    this.scores.enable(ctx);
  }

  /** Go's `release`: drops the memo's tables and the quiet entries. */
  release(): void {
    this.scores.release();
    releaseQuiet(this);
  }

  /**
   * Go's `beginExternalChanges`: records the graph's state before its owner runs stages between
   * optimize calls that may move or resize nodes, flip clusters, set herd fences or reset routing
   * costs, and change nothing else.
   */
  beginExternalChanges(): void {
    if (this.scores.enabled) {
      this.scores.image.captureGraph(this.g, this.scores.version, this.scores.clock);
    }
  }

  /** Go's `endExternalChanges`: keeps the scores if the state is bit-identical, else drops them. */
  endExternalChanges(): void {
    const memo = this.scores;
    if (!memo.enabled) return;
    if (
      memo.image.version !== memo.version ||
      memo.image.clock !== memo.clock ||
      !memo.image.unchanged(this.g)
    ) {
      memo.invalidate();
    }
  }

  /** Go's `optimize`: one pass at temperature `temp`; whether anything changed. */
  optimize(ctx: RunContext, temp: number): boolean {
    return this.optimizeWithLimit(ctx, temp, MAX_OPTIMIZATION_WORK_UNITS);
  }

  /** Go's `optimizeWithLimit`: a pass that rolls the graph back when it fails. */
  optimizeWithLimit(ctx: RunContext, temp: number, workLimit: number): boolean {
    const txGuard = ensureTransactionWorkGuard(ctx);
    const guard = new OptimizationWorkGuard(
      'LocalOptimize',
      workLimit,
      ctx.renderBudget ?? this.g.renderBudget
    );
    try {
      const snapshot = captureOptimizerMutationStateInto(this.g, guard, this.mutationScratch);
      let complete = false;
      this.txGuard = txGuard;
      try {
        const changed = this.optimizeGuarded(ctx, temp, guard);
        complete = true;
        return changed;
      } finally {
        this.txGuard = undefined;
        if (!complete) {
          snapshot.restore();
          this.scores.invalidate();
        }
      }
    } finally {
      this.mutationScratch.release();
    }
  }

  /** Go's `optimizeGuarded`: every node once, in a shuffled order. */
  optimizeGuarded(ctx: RunContext, temp: number, guard: OptimizationWorkGuard): boolean {
    let changed = false;
    const nodes = this.g.nodes;
    if (nodes.length > MAX_ENGINE_NODES) {
      throw new Error(`TALA LocalOptimize node count exceeds limit ${MAX_ENGINE_NODES}`);
    }
    const nodeIndices: number[] = [];
    for (let i = 0; i < nodes.length; i++) {
      guard.step();
      nodeIndices.push(i);
    }
    this.nodeOrder = nodeIndices;
    shuffle(nodeIndices, this.randGenerator, guard);

    for (const nodeIndex of nodeIndices) {
      guard.step();
      const node = nodes[nodeIndex];
      if (node?.topLeft === undefined) {
        throw new Error('TALA LocalOptimize found an unpositioned graph node');
      }
      if (!this.isPlaceable(node, guard)) continue;
      if (this.optimizeNode(ctx, { node, nodeIndex, temp, nodeCount: nodeIndices.length }, guard)) {
        changed = true;
      }
    }
    return changed;
  }

  /** The nodes `optimizeGuarded` leaves where they are: pinned, giant, isolated or in a tree. */
  private isPlaceable(node: Node, guard: OptimizationWorkGuard): boolean {
    if (node.fixedTopLeft !== undefined) return false;
    // A giant node stays: no unoccupied point within 100 cells would be found.
    if (node.width > 100 * this.cellSize || node.height > 100 * this.cellSize) return false;
    if (node.edges.length === 0) {
      let hasUsableNear = false;
      for (const near of node.nears) {
        guard.step();
        if (optimizerIsDescendantOf(near, node.container, guard)) {
          hasUsableNear = true;
          break;
        }
      }
      if (!hasUsableNear) return false;
    }
    return !this.g.nodeToTree.has(node);
  }

  /** One node of `optimizeGuarded`: its search, its move, else a swap, a transpose or a hub. */
  private optimizeNode(
    ctx: RunContext,
    step: { node: Node; nodeIndex: number; temp: number; nodeCount: number },
    guard: OptimizationWorkGuard
  ): boolean {
    const { node, nodeIndex, temp } = step;
    const protrudingChildren = this.protrudingChildrenGuarded(node, guard);
    const minimizingSelf = protrudingChildren.length === 0;
    const medianPoint = this.medianPointGuarded(node, temp, protrudingChildren, guard);
    // Every candidate of this node sees the same boxes of every other node: one index serves
    // until the node's final position is committed.
    rebuildSpatialIndex(this, guard);
    let checkedPositionsCache: OptimizerCheckedSet | undefined;
    // A cache costs allocations: only worth it when the node searches through many siblings.
    if (step.nodeCount > 10) {
      this.checkedPositions.reset();
      checkedPositionsCache = this.checkedPositions;
    }
    const search: NodeSearch = {
      node,
      temp,
      protrudingChildren,
      minimizingSelf,
      checkedPositionsCache,
    };
    const moved = this.searchAndMove(ctx, search, medianPoint, guard);
    this.recordMove(node, moved);
    if (moved) {
      this.syncHerdFencesGuarded(guard);
      return true;
    }
    // The swap search and the transpose are skipped where the node's last ones found nothing in
    // this same state (optimizer-quiet.ts).
    const quiet = quietState(this, nodeIndex, node);
    const candidate = swapCandidateUnlessQuiet(this, ctx, node, quiet, guard);
    if (candidate !== undefined) {
      this.commitSwap(node, candidate, guard);
      return true;
    }
    if (transposeUnlessQuiet(this, ctx, node, quiet, guard)) return true;
    // The spokes need not move: they will in the next pass.
    const spokes = this.g.hubs.get(node);
    if (spokes !== undefined && temp !== 0) this.reSearchHub(ctx, search, spokes, guard);
    return false;
  }

  /**
   * The closest-unoccupied search around `medianPoint`, the candidates, their shuffle and the
   * move to the best. `mustImprove` holds in the passes at temperature 0.
   */
  private searchAndMove(
    ctx: RunContext,
    search: NodeSearch,
    medianPoint: Point,
    guard: OptimizationWorkGuard
  ): boolean {
    const { node, minimizingSelf } = search;
    const d = this.findClosestUnoccupiedDistanceGuarded(
      node,
      medianPoint,
      minimizingSelf,
      search.checkedPositionsCache,
      guard
    );
    const points = this.fillPlacementPointsGuarded(
      { node, median: medianPoint, minUnocc: d, minimizingSelf },
      guard
    );
    shuffle(points, this.randGenerator, guard);
    return moveNodeToBestAfterSearch(this, ctx, node, points, search.temp === 0, guard);
  }

  /**
   * Go's `reSearchHub`: places a hub again with its spokes' edges suppressed. It scores the hub
   * with other edges, so the score memo is not used during it; a move of the hub is recorded
   * after it, once the edges are back.
   */
  reSearchHub(
    ctx: RunContext,
    search: NodeSearch,
    spokes: readonly Node[],
    guard: OptimizationWorkGuard
  ): void {
    const { node } = search;
    this.scores.suspended = true;
    const hub = { moved: false };
    try {
      withHubSpokesSuppressed(node, spokes, guard, () => {
        const medianPoint = this.medianPointGuarded(
          node,
          search.temp,
          search.protrudingChildren,
          guard
        );
        const moved = this.searchAndMove(ctx, search, medianPoint, guard);
        hub.moved = moved || !this.moveExact;
      });
    } finally {
      this.scores.suspended = false;
    }
    if (hub.moved) this.scores.moved(node);
  }

  /**
   * Go's `recordMove`: what the `moveNodeToBest` of `node` that just returned did, for the memo:
   * moving node, or leaving it or a descendant on other bits, is a move of node.
   */
  recordMove(node: Node, moved: boolean): void {
    if (moved || !this.moveExact) this.scores.moved(node);
  }

  /** Go's `commitSwap`: swaps the two positions and syncs the fences; a new score epoch. */
  commitSwap(node: Node, candidate: Node, guard: OptimizationWorkGuard): void {
    this.scores.invalidate();
    optimizerSwapPositions(node, candidate, guard);
    this.syncHerdFencesGuarded(guard);
  }

  /**
   * Go's `transposeTracked`: `transpose` for the node, keeping the memo's epoch current. A
   * successful transpose moved nodes; a failed one that opened a transaction (it charged the
   * transaction guard) rolled back, which is confirmed against an image of the state before it.
   */
  transposeTracked(ctx: RunContext, node: Node): boolean {
    const memo = this.scores;
    const txGuard = this.txGuard;
    const tracked =
      memo.enabled && txGuard !== undefined && this.mutationScratch.costSnapshot !== undefined;
    let before = 0;
    if (tracked) {
      if (memo.image.version !== memo.version || memo.image.clock !== memo.clock) {
        memo.image.capture(this.g, this.mutationScratch, memo.version, memo.clock);
      }
      before = txGuard.used;
    }
    let ok: boolean;
    try {
      ok = transpose(ctx, this.g, node, this.edgeAbductions);
    } catch (error) {
      memo.invalidate();
      throw error;
    }
    if (ok || !tracked) {
      memo.invalidate();
    } else if (txGuard.used !== before && !memo.image.matches(this.g, this.mutationScratch)) {
      memo.invalidate();
    }
    return ok;
  }

  /** Go's `medianPointGuarded`: where the node would like to be, jittered by `temp`. */
  medianPointGuarded(
    node: Node,
    temp: number,
    protrudingChildren: readonly Node[],
    guard: OptimizationWorkGuard
  ): Point {
    const cellSize = this.cellSize;
    const width = node.width / cellSize;
    const height = node.height / cellSize;
    const median = optimizerMedianToNeighborsInto(
      node,
      true,
      this.edgeAbductions,
      guard,
      this.neighbors
    );
    let medianX = median.x;
    let medianY = median.y;
    const fixedOrigin = optimizerFixedOrigin(this.g, owningContainer(node), guard);
    if (fixedOrigin !== undefined) {
      // No position may be past the fixed origin: a floor.
      if (medianX < fixedOrigin.x / cellSize) {
        medianX = fixedOrigin.x / cellSize;
        // The random move is in [-temp*width, temp*width]; left of the origin is invalid, so
        // make it [0, 2*temp*width].
        medianX += temp * width;
      }
      if (medianY < fixedOrigin.y / cellSize) {
        medianY = fixedOrigin.y / cellSize;
        medianY += temp * height;
      }
    }
    medianX += -1.0 * temp * width + this.randGenerator.float64() * (2.0 * temp * width);
    medianY += -1.0 * temp * height + this.randGenerator.float64() * (2.0 * temp * height);

    if (protrudingChildren.length > 0) {
      const children = optimizerMedian(protrudingChildren, true, guard);
      const topLeft = node.topLeft as Point;
      medianX -= children.x - topLeft.x / cellSize;
      medianY -= children.y - topLeft.y / cellSize;
    }
    if (fixedOrigin !== undefined) {
      medianX = Math.max(medianX, fixedOrigin.x / cellSize);
      medianY = Math.max(medianY, fixedOrigin.y / cellSize);
    }
    return newPoint(round(medianX * cellSize), round(medianY * cellSize));
  }

  /**
   * Go's `protrudingChildrenGuarded`: the members whose edges a container node carries, so that
   * the container is placed with their median, not its own, at the neighbours' median.
   */
  protrudingChildrenGuarded(node: Node, guard: OptimizationWorkGuard): Node[] {
    const protrudingChildren: Node[] = [];
    for (const ea of this.edgeAbductions ?? []) {
      guard.step();
      if (ea.currentFrom === node && ea.originallyFrom !== undefined) {
        protrudingChildren.push(ea.originallyFrom);
      }
      if (ea.currentTo === node && ea.originallyTo !== undefined) {
        protrudingChildren.push(ea.originallyTo);
      }
    }
    return protrudingChildren;
  }

  /** Go's `findClosestUnoccupiedDistanceGuarded`. */
  findClosestUnoccupiedDistanceGuarded(
    node: Node,
    p: Point,
    minimizingSelf: boolean,
    checked: OptimizerCheckedSet | undefined,
    guard: OptimizationWorkGuard
  ): number {
    checkClosestUnoccupiedInputs(this, node, p, checked, guard);
    return findClosestUnoccupiedDistanceCounted(this, node, p, minimizingSelf, checked, guard);
  }

  /** Go's `findClosestUnoccupiedDistanceStepped`, the reference search. */
  findClosestUnoccupiedDistanceStepped(
    node: Node,
    p: Point,
    minimizingSelf: boolean,
    checked: OptimizerCheckedSet | undefined,
    guard: OptimizationWorkGuard
  ): number {
    return findClosestUnoccupiedDistanceStepped(this, { node, p, minimizingSelf, checked }, guard);
  }

  /** Go's `isPointOccupiedGuarded`. */
  isPointOccupiedGuarded(
    offset: { x: number; y: number },
    p: Point,
    node: Node,
    guard: OptimizationWorkGuard
  ): boolean {
    return isPointOccupiedGuarded(this, offset, p, node, guard);
  }

  /** Go's `fillPlacementPointsGuarded`, with the optimizer's scratch. */
  fillPlacementPointsGuarded(request: PlacementRequest, guard: OptimizationWorkGuard): Point[] {
    return fillPlacementPointsGuarded(this, request, guard);
  }

  /** Go's `bestSwapCandidateAfterMove`: node's own scores from its `moveNodeToBest`, if kept. */
  bestSwapCandidateAfterMove(
    ctx: RunContext,
    node: Node,
    guard: OptimizationWorkGuard
  ): Node | undefined {
    const current = this.current;
    this.current = new OptimizerCurrentScore();
    if (!current.matches(node)) return bestSwapCandidate(this, ctx, node, undefined, guard);
    return bestSwapCandidate(this, ctx, node, current, guard);
  }

  /** Go's `bestSwapCandidate`. */
  bestSwapCandidate(
    ctx: RunContext,
    node: Node,
    current: OptimizerCurrentScore | undefined,
    guard: OptimizationWorkGuard
  ): Node | undefined {
    return bestSwapCandidate(this, ctx, node, current, guard);
  }

  /** Go's `scoreInPlace`. */
  scoreInPlace(ctx: RunContext, node: Node): InPlaceScores {
    return scoreInPlace(this, ctx, node);
  }

  /** Go's `syncHerdFencesGuarded`. */
  syncHerdFencesGuarded(guard: OptimizationWorkGuard): void {
    syncHerdFencesGuarded(this, guard);
  }
}

/** The incident-edge requirements of each neighbour of `n`, with abducted ends replaced. */
function longDistanceRequirements(
  optim: SizedOptimizer,
  n: Node,
  guard: OptimizationWorkGuard
): Map<Node, LongDistanceNeighborRequirements> {
  const abductedEdges = abductedEdgesOf(optim, n, guard);
  const spaceReqs = new Map<Node, LongDistanceNeighborRequirements>();
  for (const edge of n.edges) {
    guard.step();
    if (edge.from !== n && edge.to !== n) {
      throw new Error(`TALA LocalOptimize found a malformed incident edge on ${nodeDebugId(n)}`);
    }
    if (abductedEdges.has(edge)) continue;
    addEdgeRequirement(spaceReqs, adjacent(n, edge), edge);
  }
  return spaceReqs;
}

/**
 * Part of `longDistanceRequirements`: the edges of the abductions that affect `n` and have an
 * original end. Go also keeps a map of adjacent replacements, filled only for an abduction with
 * an original end, which it has skipped by then: it stays empty, so it is left out.
 */
function abductedEdgesOf(optim: SizedOptimizer, n: Node, guard: OptimizationWorkGuard): Set<Edge> {
  const abductedEdges = new Set<Edge>();
  for (const ea of optim.edgeAbductions ?? []) {
    guard.step();
    if (ea.currentFrom !== n && ea.currentTo !== n) continue;
    if (ea.originallyFrom !== undefined || ea.originallyTo !== undefined)
      abductedEdges.add(ea.edge);
  }
  return abductedEdges;
}

/** Part of `longDistanceRequirements`: counts `edge` towards `adj` and widens its maxima. */
function addEdgeRequirement(
  spaceReqs: Map<Node, LongDistanceNeighborRequirements>,
  adj: Node,
  edge: Edge
): void {
  const requirements = spaceReqs.get(adj) ?? { edgeCount: 0, maxWidth: 0, maxHeight: 0 };
  requirements.edgeCount++;
  if (edge.minWidth > requirements.maxWidth) requirements.maxWidth = edge.minWidth;
  if (edge.minHeight > requirements.maxHeight) requirements.maxHeight = edge.minHeight;
  spaceReqs.set(adj, requirements);
}

/** `newSizedOptimizer`'s input checks, before any work. */
function checkOptimizerInputs(
  g: Graph,
  edgeAbductions: readonly EdgeAbduction[] | undefined,
  obstacles: readonly Box[]
): void {
  if (g.nodes.length > MAX_ENGINE_NODES) {
    throw new Error(`TALA LocalOptimize node count exceeds limit ${MAX_ENGINE_NODES}`);
  }
  if (g.edges.length > MAX_ENGINE_EDGES) {
    throw new Error(`TALA LocalOptimize edge count exceeds limit ${MAX_ENGINE_EDGES}`);
  }
  if ((edgeAbductions?.length ?? 0) > MAX_ENGINE_EDGES) {
    throw new Error(`TALA LocalOptimize edge abduction count exceeds limit ${MAX_ENGINE_EDGES}`);
  }
  if (obstacles.length > MAX_TOPOLOGY_REFERENCES) {
    throw new Error(`TALA LocalOptimize obstacle count exceeds limit ${MAX_TOPOLOGY_REFERENCES}`);
  }
  const cellSize = g.cellSize;
  if (cellSize < 1 || !Number.isFinite(cellSize) || Math.trunc(cellSize) !== cellSize) {
    throw new Error('TALA LocalOptimize requires a finite positive integer cell size');
  }
}

/**
 * Go's `newSizedOptimizer`: the optimizer of `g`'s nodes inside `root`. It also records, on each
 * node with a neighbour that three or more wide or tall edges join it to, the long-distance
 * neighbour requirements its candidate generation reads.
 */
export function newSizedOptimizer(
  ctx: RunContext,
  g: Graph,
  root: Node | undefined,
  edgeAbductions: readonly EdgeAbduction[] | undefined,
  randGenerator: GoRand,
  obstacles: readonly Box[]
): SizedOptimizer {
  checkOptimizerInputs(g, edgeAbductions, obstacles);
  const guard = new OptimizationWorkGuard(
    'LocalOptimizeSetup',
    MAX_OPTIMIZATION_WORK_UNITS,
    ctx.renderBudget ?? g.renderBudget
  );
  for (const node of g.nodes) {
    guard.step();
    checkOptimizerNode(g, node);
  }
  const optim = new SizedOptimizer(g, root, edgeAbductions, randGenerator, obstacles);
  const cellSizeInt = Math.trunc(optim.cellSize);
  for (const n of g.nodes) {
    guard.step();
    const spaceReqs = longDistanceRequirements(optim, n, guard);
    if (needsLongDistance(spaceReqs, cellSizeInt, guard)) {
      n.longDistanceNeighborRequirements = spaceReqs;
    }
  }
  return optim;
}

/** Part of Go's `newSizedOptimizer`: one node's checks. */
function checkOptimizerNode(g: Graph, node: Node): void {
  if (node.graph === undefined) {
    throw new Error('TALA LocalOptimize found a node without a graph');
  }
  if (node.edges.length > MAX_ENGINE_EDGES || node.nears.size > MAX_ENGINE_NODES) {
    throw new Error(
      `TALA LocalOptimize node ${nodeDebugId(node)} adjacency references exceed engine limits`
    );
  }
  if (node.graph.cellSize !== g.cellSize) {
    throw new Error(`cell size mismatch for node ${nodeDebugId(node)}`);
  }
}

/**
 * Part of Go's `newSizedOptimizer`: whether a neighbour is joined by three or more edges wider or
 * taller than a cell, one step per neighbour looked at.
 */
function needsLongDistance(
  spaceReqs: Map<Node, LongDistanceNeighborRequirements>,
  cellSizeInt: number,
  guard: OptimizationWorkGuard
): boolean {
  for (const requirements of spaceReqs.values()) {
    guard.step();
    if (requirements.edgeCount < 3) continue;
    if (requirements.maxWidth <= cellSizeInt && requirements.maxHeight <= cellSizeInt) continue;
    return true;
  }
  return false;
}
