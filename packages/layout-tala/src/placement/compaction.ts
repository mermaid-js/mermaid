// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/compaction.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/compaction.go (d2 411e9ce52): the
// compaction stage of node placement: `compaction`, `shiftSubgraphs`,
// `snapshotCoversSubgraphMoves` and `snapshotHolds`. The per-axis steps (ordering, inflating,
// compacting, visibility edges, candidate moves) are in compaction-axis.ts.
// cspell:ignore sizeless

import { copyPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import { restoreRoutingCosts, routingCosts } from '../layoutgraph/graph-costs.ts';
import { isPointPastFixedOrigin } from '../layoutgraph/graph-validation.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { moveNodeWithChildren } from '../layoutgraph/node-overlap.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { allDescendantNodes } from '../layoutgraph/graph-placement.ts';
import { graphFixedNodes, numAdjacent } from '../layoutgraph/node-fit-placement.ts';
import { doesOverlapAt } from '../layoutgraph/node-placement-access.ts';
import { MAX_OPTIMIZATION_WORK_UNITS, OptimizationWorkGuard } from '../limits/optimization.ts';
import { nodesEdgeLength, nodesSymmetry } from '../placementcost/index.ts';
import type { LayoutAxis } from './axis.ts';
import { axisIsHorizontal, axisValid } from './axis.ts';
import {
  alongAxisLess,
  candidateMoves,
  compactAlongAxis,
  globallyFurthestBehind,
  inflateAlongAxis,
  nearestFrom,
  orderedAlongAxis,
  visibilityEdges,
} from './compaction-axis.ts';
import type { ShiftPass } from './compaction-axis.ts';
import {
  placementNonNilEquals,
  placementSortSliceExact,
  restoreNodePositions,
  SMALL_NODE_SET_SCAN,
  snapshotNodePositionsContext,
} from './types.ts';
import type { NodePositionSnapshot } from './types.ts';
import { validate } from '../layoutgraph/topology-preflight.ts';

/**
 * Go's `compactionOptions`. Compaction inflates nodes to make room for better placements and
 * closes gaps between nodes too far apart; `transition` (sizeless to sized) only inflates.
 */
export interface CompactionOptions {
  edgeAbductions?: readonly EdgeAbduction[] | undefined;
  axis: LayoutAxis;
  includeSizes?: boolean;
  factor: number;
  transition?: boolean;
  /** 0 or unset: `MAX_OPTIMIZATION_WORK_UNITS`. */
  moveWorkLimit?: number;
}

/** Part of Go's `compaction`: the axis and the factor must be valid. */
function assertCompactionOptions(options: CompactionOptions): void {
  if (!axisValid(options.axis)) throw new Error('TALA Compaction requires an axis');
  if (options.factor <= 0 || !Number.isFinite(options.factor)) {
    throw new Error('TALA Compaction requires a finite positive factor');
  }
}

/** Part of Go's `compaction`: up to 20 rounds of `shiftSubgraphs`, then of `compactAlongAxis`. */
function shiftAndCompact(pass: ShiftPass, limit = 0): void {
  for (let i = 0; i < 20; i++) if (!shiftSubgraphs(pass)) break;
  let moveWorkLimit = limit;
  if (moveWorkLimit === 0 || moveWorkLimit > MAX_OPTIMIZATION_WORK_UNITS) {
    moveWorkLimit = MAX_OPTIMIZATION_WORK_UNITS;
  }
  const movesGuard = new OptimizationWorkGuard(
    'CompactionMoves',
    moveWorkLimit,
    pass.graph.renderBudget
  );
  for (let i = 0; i < 20; i++) if (!compactAlongAxis(pass, movesGuard)) break;
}

/**
 * Go's `compaction`: inflates along the axis, then (unless transitioning) shifts subgraphs and
 * compacts single nodes, up to 20 rounds each. Puts the positions and routing costs back if it
 * throws.
 */
export function compaction(ctx: RunContext, graph: Graph, options: CompactionOptions): void {
  assertCompactionOptions(options);
  const edgeAbductions = options.edgeAbductions;
  const isHorizontal = axisIsHorizontal(options.axis);
  const includeSizes = options.includeSizes === true;
  const factor = options.factor;
  const transition = options.transition === true;
  validate('Compaction', graph);
  const originalCosts = routingCosts(graph);
  const originalPositions = snapshotNodePositionsContext('Compaction', graph.nodes);
  let complete = false;
  try {
    const vEdges = visibilityEdges(graph, isHorizontal, includeSizes);
    inflateAlongAxis({ graph, isHorizontal, includeSizes, factor, vEdges, transition });
    // A transition only inflates: the steps below assume no overlap, and a transition can
    // leave temporary overlaps along a dimension.
    if (!transition) {
      const pass: ShiftPass = { graph, isHorizontal, includeSizes, factor, edgeAbductions, vEdges };
      shiftAndCompact(pass, options.moveWorkLimit);
    }
    complete = true;
  } finally {
    if (!complete) {
      restoreNodePositions(originalPositions);
      restoreRoutingCosts(graph, originalCosts);
    }
  }
}

function along(point: Point, isHorizontal: boolean): number {
  return isHorizontal ? point.x : point.y;
}

/** Each visibility-graph root with the nodes whose nearest node behind is in its chain. */
function visibilitySubgraphs(pass: ShiftPass): { sets: Map<Node, Node[]>; roots: Node[] } {
  const sets = new Map<Node, Node[]>();
  let roots: Node[] = [];
  for (const node of orderedAlongAxis(pass.graph, pass.isHorizontal)) {
    const from = nearestFrom(pass.vEdges, node, pass.isHorizontal, pass.includeSizes);
    if (from === undefined) {
      sets.set(node, [node]);
      roots.push(node);
    } else {
      const set = sets.get(from);
      if (set === undefined) sets.set(from, [node]);
      else set.push(node);
    }
  }
  const filtered: Node[] = [];
  for (const root of roots) {
    const hasFixed = (sets.get(root) ?? []).some((n) => n.fixedTopLeft !== undefined);
    if (hasFixed) sets.delete(root);
    else filtered.push(root);
  }
  roots = filtered;
  return { sets, roots };
}

/** The scoring of one subgraph's candidate shifts. */
interface SubgraphShift {
  pass: ShiftPass;
  subgraph: Node[];
  fixed: Node[];
  nonSubgraphNodes: Node[];
  symmetryCost: number;
}

function edgeLengthOf(shift: SubgraphShift): number {
  return nodesEdgeLength(shift.subgraph, {
    edgeAbductions: shift.pass.edgeAbductions,
    includeNodeSizes: shift.pass.includeSizes,
    enforceMinimumGap: false,
    penalizeDirection: true,
  });
}

/** Whether shifting the subgraph back by `delta` makes a node overlap one outside it. */
function shiftOverlaps(shift: SubgraphShift, delta: number): boolean {
  const { isHorizontal, includeSizes } = shift.pass;
  for (const n of shift.subgraph) {
    const p = copyPoint(n.topLeft as Point);
    if (isHorizontal) p.x -= delta;
    else p.y -= delta;
    if (shift.fixed.length > 0 && isPointPastFixedOrigin(n, p.x, p.y, includeSizes)) return true;
    for (const other of shift.nonSubgraphNodes) {
      if (includeSizes ? doesOverlapAt(n, other, p) : placementNonNilEquals(other.topLeft, p)) {
        return true;
      }
    }
  }
  return false;
}

function moveSubgraph(subgraph: readonly Node[], isHorizontal: boolean, delta: number): void {
  for (const node of subgraph) {
    if (isHorizontal) moveNodeWithChildren(node, -delta, 0);
    else moveNodeWithChildren(node, 0, -delta);
  }
}

/** The score of the subgraph shifted back by `delta`; the positions are put back after. */
function scoreShift(
  shift: SubgraphShift,
  delta: number,
  originalPositions: readonly NodePositionSnapshot[],
  base: { distance: number; zeroDeltaIsBase: boolean }
): number {
  moveSubgraph(shift.subgraph, shift.pass.isHorizontal, delta);
  let edgeDistanceAfter: number;
  try {
    edgeDistanceAfter = delta === 0 && base.zeroDeltaIsBase ? base.distance : edgeLengthOf(shift);
    if (shift.pass.includeSizes) {
      const symmetry = nodesSymmetry(shift.subgraph, shift.pass.edgeAbductions);
      edgeDistanceAfter -= symmetry * shift.symmetryCost;
    }
  } catch (error) {
    restoreNodePositions(originalPositions);
    throw error;
  }
  restoreNodePositions(originalPositions);
  return edgeDistanceAfter;
}

/** The best shift of one subgraph among its candidate moves (0 when none improves). */
function bestShiftDelta(
  shift: SubgraphShift,
  furthestBehind: Node,
  possibleMoves: Point[]
): number {
  const isHorizontal = shift.pass.isHorizontal;
  let bestEdgeDistance = edgeLengthOf(shift);
  const base = { distance: bestEdgeDistance, zeroDeltaIsBase: false };
  let bestDelta = 0;
  const originalPositions = snapshotNodePositionsContext('Compaction', shift.subgraph);
  // A zero-delta move scores the geometry the base distance was computed for when the snapshot
  // undoes every earlier move exactly.
  base.zeroDeltaIsBase = snapshotCoversSubgraphMoves(originalPositions, shift.subgraph);
  // Two consecutive zero-delta evaluations see the same state; the second reuses the first's.
  let previousZero = false;
  let previousZeroDistance = 0;
  for (const move of possibleMoves) {
    const delta = along(furthestBehind.topLeft as Point, isHorizontal) - along(move, isHorizontal);
    if (delta === 0 && previousZero) {
      if (previousZeroDistance < bestEdgeDistance) {
        bestEdgeDistance = previousZeroDistance;
        bestDelta = delta;
      }
      continue;
    }
    previousZero = false;
    if (shiftOverlaps(shift, delta)) continue;
    const edgeDistanceAfter = scoreShift(shift, delta, originalPositions, base);
    if (delta === 0) {
      previousZero = true;
      previousZeroDistance = edgeDistanceAfter;
    }
    if (edgeDistanceAfter < bestEdgeDistance) {
      bestEdgeDistance = edgeDistanceAfter;
      bestDelta = delta;
    }
  }
  return bestDelta;
}

/**
 * Go's `shiftSubgraphs`: tries to move whole subgraphs of the visibility graph back along the
 * axis, to escape local optima no single node move gets out of. Reports whether one moved.
 */
export function shiftSubgraphs(pass: ShiftPass): boolean {
  const { graph, isHorizontal, includeSizes, factor, vEdges } = pass;
  let changed = false;
  const { sets, roots } = visibilitySubgraphs(pass);
  const fixed = graphFixedNodes(graph) ?? [];
  placementSortSliceExact(roots, (a, b) => alongAxisLess(a, b, isHorizontal));
  const furthest = globallyFurthestBehind(graph, isHorizontal);
  for (const furthestBehind of roots) {
    const subgraph = sets.get(furthestBehind) ?? [];
    const atStart =
      along(furthestBehind.topLeft as Point, isHorizontal) ===
      along(furthest.topLeft as Point, isHorizontal);
    const options = { graph, node: furthestBehind, factor, isHorizontal, includeSizes };
    const possibleMoves = candidateMoves({ ...options, floorDecrease: atStart ? 2 : 0, vEdges });
    possibleMoves.push(copyPoint(furthestBehind.topLeft as Point));
    // Shifting keeps the subgraph's own nodes apart; check the nodes outside it.
    const nonSubgraphNodes = [...fixed];
    for (const other of graph.nodes) if (!subgraph.includes(other)) nonSubgraphNodes.push(other);
    const symmetryCost = (includeSizes ? graph.cellSize : 1.0) * numAdjacent(subgraph);
    const shift: SubgraphShift = { pass, subgraph, fixed, nonSubgraphNodes, symmetryCost };
    const bestDelta = bestShiftDelta(shift, furthestBehind, possibleMoves);
    if (bestDelta !== 0) {
      changed = true;
      moveSubgraph(subgraph, isHorizontal, bestDelta);
    }
  }
  return changed;
}

/**
 * Go's `snapshotCoversSubgraphMoves`: the snapshots hold every node `moveNodeWithChildren`
 * moves for a node of `subgraph` (the node and its graph's descendants, cluster members too).
 */
export function snapshotCoversSubgraphMoves(
  snapshots: readonly NodePositionSnapshot[],
  subgraph: readonly Node[]
): boolean {
  const holds = snapshotHolds(snapshots);
  for (const node of subgraph) {
    if (!holds(node) || node.graph === undefined) return false;
    for (const descendant of allDescendantNodes(node.graph, node, true)) {
      if (!holds(descendant)) return false;
    }
  }
  return true;
}

/** Go's `snapshotHolds`: membership in the snapshotted nodes (Go scans short lists). */
export function snapshotHolds(snapshots: readonly NodePositionSnapshot[]): (node: Node) => boolean {
  if (snapshots.length <= SMALL_NODE_SET_SCAN) {
    return (node) => snapshots.some((snapshot) => snapshot.node === node);
  }
  const held = new Set(snapshots.map((snapshot) => snapshot.node));
  return (node) => held.has(node);
}
