// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/alignment.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/alignment.go (d2 411e9ce52):
// `alignAxes`, `alignmentDeltas`, `tryMove` and `attemptShift` (#1472). `Align`, which runs
// `alignAxes` until nothing changes, is in stages.ts, where Go has it.

import { PRECISION, precisionCompare } from '../geo/precision.ts';
import { isHorizontal, isVertical } from '../geo/orientation-methods.ts';
import { round } from '../go-math/index.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import { hasTableColumn } from '../layoutgraph/edge-arrows.ts';
import { INVALID_CANDIDATE } from '../layoutgraph/errors.ts';
import { facingTablePorts } from '../layoutgraph/edge-table-ports.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { CONNECTED_NODE_GAP } from '../layoutgraph/geometry-policy.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { connectedNodeSet } from '../layoutgraph/connected-set.ts';
import { graphFixedNodes } from '../layoutgraph/node-fit-placement.ts';
import { orientation } from '../layoutgraph/node-geometry.ts';
import { translate } from '../layoutgraph/node-overlap.ts';
import type { Node } from '../layoutgraph/node.ts';
import {
  abductedNodeByEdge,
  isAxisAligned,
  orthogonalDistanceTo,
} from '../layoutgraph/refinement-access.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import {
  addOp,
  clearTransaction,
  commitTransaction,
  rollbackTransaction,
  updateTransactionState,
} from '../layoutgraph/transaction.ts';
import type { Transaction } from '../layoutgraph/transaction.ts';
import { addIsolatedTreeEdges, treeEdgeMap } from '../layoutgraph/tree-edges.ts';
import { containerAlignmentCost, edgeLength } from '../placementcost/index.ts';
import type { EdgeLengthOptions } from '../placementcost/index.ts';
import { requireTopLeft } from '../trees/types.ts';
import { intersectsOtherNode, withinMaxSize } from './metrics.ts';

/** The scoring options of every measure in alignment.go. */
function lengthOptions(edgeAbductions: EdgeAbduction[] | undefined): EdgeLengthOptions {
  return {
    edgeAbductions,
    includeNodeSizes: true,
    enforceMinimumGap: false,
    penalizeDirection: true,
  };
}

/** Edge length plus `ContainerAlignmentCost`, what alignment compares. */
function alignedLength(g: Graph, edgeAbductions: EdgeAbduction[] | undefined): number {
  return edgeLength(g, lengthOptions(edgeAbductions)) + containerAlignmentCost(g);
}

/** What one `alignAxes` pass shares between its edges. */
interface AlignRun {
  ctx: RunContext;
  g: Graph;
  txn: Transaction;
  isTreeEdge: Set<Edge>;
  /** The tree nodes and fixed nodes, which no move takes along. */
  excluded: Node[];
  /** The sequences' abductions; unset as Go's nil slice is when no sequence has any. */
  edgeAbductions: EdgeAbduction[] | undefined;
  changed: boolean;
}

function newAlignRun(ctx: RunContext, g: Graph, txn: Transaction): AlignRun {
  const fixedNodes = graphFixedNodes(g) ?? [];
  // The edge from a root sentinel to its tree's root is not excluded: moving the root moves
  // the whole tree with it.
  const isTreeEdge = treeEdgeMap(g);
  addIsolatedTreeEdges(g, isTreeEdge);
  // Tree nodes may be connected nodes when they are containers, so they are excluded.
  const excluded = g.nodes.filter((n) => g.nodeToTree.has(n));
  excluded.push(...fixedNodes);
  let edgeAbductions: EdgeAbduction[] | undefined;
  for (const seq of g.sequences.values()) {
    if (seq.edgeAbductions.length > 0) (edgeAbductions ??= []).push(...seq.edgeAbductions);
  }
  return { ctx, g, txn, isTreeEdge, excluded, edgeAbductions, changed: false };
}

/** The best move found for one edge: the nodes to move, and by how much. */
interface Candidate {
  length: number;
  dx: number;
  dy: number;
  nodes: Node[] | undefined;
}

/** Tries moving `end`'s connected set by the deltas; keeps it in `best` if it is better. */
function tryEnd(
  run: AlignRun,
  e: Edge,
  ends: { end: Node; other: Node },
  diff: { x: number; y: number },
  best: Candidate,
  keepLength: boolean
): void {
  // Go's last excluded slot holds the other end.
  const connectedNodes = connectedNodeSet(ends.end, [...run.excluded, ends.other], run.g);
  const moved = tryMove(run, e, connectedNodes, diff.x, diff.y);
  const order = precisionCompare(moved.length, best.length, PRECISION);
  // Aligning table ports is a micro-movement that may leave the length equal at this
  // precision; the aligned ports still look better.
  if (order < 0 || (hasTableColumn(e) && order === 0)) {
    if (keepLength) best.length = moved.length;
    best.dx = moved.dx;
    best.dy = moved.dy;
    best.nodes = connectedNodes;
  }
}

/** One edge of Go's `alignAxes` loop. */
function alignEdge(run: AlignRun, e: Edge): void {
  const { txn } = run;
  clearTransaction(txn);
  updateTransactionState(txn);
  const diff = alignmentDeltas(e, run.g);
  const best: Candidate = {
    length: alignedLength(run.g, run.edgeAbductions),
    dx: 0,
    dy: 0,
    nodes: undefined,
  };
  tryEnd(run, e, { end: e.from, other: e.to }, diff, best, true);
  // Go does not keep the length of the second attempt.
  tryEnd(run, e, { end: e.to, other: e.from }, { x: -diff.x, y: -diff.y }, best, false);
  const bestNodes = best.nodes;
  if (bestNodes === undefined || bestNodes.length === 0) return;
  addOp(txn, () => {
    run.changed = true;
    for (const n of bestNodes) translate(n, best.dx, best.dy);
  });
  const rejection = commitTransaction(txn);
  if (rejection !== undefined) throw new Error(rejection);
}

function tableColumnEdges(g: Graph): { has: boolean; aligned: number } {
  let has = false;
  let aligned = 0;
  for (const e of g.edges) {
    if (!hasTableColumn(e)) continue;
    has = true;
    if (isAxisAligned(e)) aligned++;
  }
  return { has, aligned };
}

/**
 * Go's `alignAxes`: tries to line up the ends of each edge that differs on both axes, moving
 * one end with what is connected to it. Reports whether anything moved.
 */
export function placementAlignAxes(ctx: RunContext, g: Graph, txn: Transaction): boolean {
  const run = newAlignRun(ctx, g, txn);
  // Measured first: aligning one edge may align others.
  const initialLength = edgeLength(g, lengthOptions(run.edgeAbductions));
  const initial = tableColumnEdges(g);
  for (const e of g.edges) {
    if (run.isTreeEdge.has(e)) continue;
    if (isAxisAligned(e)) continue;
    if (e.from.hierarchy !== undefined || e.to.hierarchy !== undefined) continue;
    alignEdge(run, e);
  }
  if (!initial.has || !run.changed) return run.changed;
  // Aligning columns can change the length so little that it compares equal, so the aligned
  // columns are counted too. Without more of them only a strict improvement counts.
  if (tableColumnEdges(g).aligned <= initial.aligned) {
    const length = alignedLength(g, run.edgeAbductions);
    return precisionCompare(length, initialLength, PRECISION) === -1;
  }
  return run.changed;
}

/** `alignmentDeltas` for an edge with a table column: align the columns, or the left sides. */
function tableAlignmentDeltas(e: Edge): { x: number; y: number } {
  const ports = facingTablePorts(e, undefined, undefined);
  const from = requireTopLeft(e.from);
  const to = requireTopLeft(e.to);
  if (ports.hasFrom && ports.hasTo && ports.from !== undefined && ports.to !== undefined) {
    return { x: 0, y: ports.to.y - ports.from.y };
  }
  if (ports.hasFrom && ports.from !== undefined) {
    return { x: 0, y: to.y + e.to.height / 2 - ports.from.y };
  }
  if (ports.hasTo && ports.to !== undefined) {
    return { x: 0, y: ports.to.y - (from.y + e.from.height / 2) };
  }
  // Tables are aligned on their left sides: centring them can cross their column edges.
  return { x: to.x - from.x, y: 0 };
}

/**
 * Go's `alignmentDeltas`: the x and y deltas that centre-align the edge's ends; for table
 * columns, the deltas that align the columns; for a sequence, the step's.
 */
export function alignmentDeltas(e: Edge, g: Graph): { x: number; y: number } {
  if (hasTableColumn(e)) return tableAlignmentDeltas(e);
  const fromSequence = g.sequences.get(e.from);
  const toSequence = g.sequences.get(e.to);
  const from = fromSequence === undefined ? e.from : abductedNodeByEdge(fromSequence, e);
  const to = toSequence === undefined ? e.to : abductedNodeByEdge(toSequence, e);
  if (from === undefined || to === undefined) {
    throw new GoPanic('TALA sequence edge has no abducted step');
  }
  const fromTopLeft = requireTopLeft(from);
  const toTopLeft = requireTopLeft(to);
  let y = round(toTopLeft.y + to.height / 2 - (fromTopLeft.y + from.height / 2));
  let x = round(toTopLeft.x + to.width / 2 - (fromTopLeft.x + from.width / 2));
  const facing = orientation(e.from, e.to);
  if (isHorizontal(facing)) {
    x = 0;
  } else if (isVertical(facing)) {
    y = 0;
  } else {
    const distance = orthogonalDistanceTo(e.from, e.to);
    if (distance.x < CONNECTED_NODE_GAP) y = 0;
    if (distance.y < CONNECTED_NODE_GAP) x = 0;
  }
  return { x, y };
}

/**
 * Go's `tryMove`: commits each slide of `connectedNodes` (along y, then along x), scores it
 * and rolls it back. Returns the best length (infinite when no slide was valid) and its slide.
 */
function tryMove(
  run: AlignRun,
  e: Edge,
  connectedNodes: Node[],
  xDiff: number,
  yDiff: number
): { length: number; dx: number; dy: number } {
  const { txn, g } = run;
  let bestEdgeLength = Infinity;
  let bestAttempt = { x: 0, y: 0 };
  const attempts: { x: number; y: number }[] = [];
  // The end slides up or down to the other end, then left or right.
  if (precisionCompare(yDiff, 0.0, PRECISION) !== 0) attempts.push({ x: 0, y: yDiff });
  if (precisionCompare(xDiff, 0.0, PRECISION) !== 0) attempts.push({ x: xDiff, y: 0 });
  for (const attempt of attempts) {
    addOp(txn, () => {
      if (!attemptShift(g, e, connectedNodes, attempt.x, attempt.y)) return INVALID_CANDIDATE;
      return undefined;
    });
    const rejection = commitTransaction(txn);
    if (rejection === undefined) {
      let length: number;
      try {
        length = alignedLength(g, run.edgeAbductions);
      } catch (error) {
        rollbackTransaction(txn);
        clearTransaction(txn);
        throw error;
      }
      if (precisionCompare(length, bestEdgeLength, PRECISION) < 1) {
        bestEdgeLength = length;
        bestAttempt = attempt;
      }
    }
    clearTransaction(txn);
    rollbackTransaction(txn);
  }
  return { length: bestEdgeLength, dx: bestAttempt.x, dy: bestAttempt.y };
}

/**
 * Go's `attemptShift`: moves `nodes` and reports whether nothing is obviously wrong: the graph
 * still fits, and no other node lies between the edge's ends. A shift is only good when it
 * gives a direct line.
 */
function attemptShift(
  g: Graph,
  aligningEdge: Edge,
  nodes: readonly Node[],
  x: number,
  y: number
): boolean {
  for (const n of nodes) translate(n, x, y);
  if (!withinMaxSize(g)) return false;
  return !intersectsOtherNode(g, aligningEdge.from, aligningEdge.to);
}
