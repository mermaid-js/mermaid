// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/dejitter.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/dejitter.go (d2 411e9ce52):
// `Dejitter` (#1472). Go's one function is split here: finding a jitter, planning the moved
// end segments, checking them, the trial move, and the commit of the new routes.
// cspell:ignore dejittered

import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { euclideanDistance } from '../geo/route.ts';
import { round } from '../go-math/index.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import type { CandidateRejection } from '../layoutgraph/errors.ts';
import { INVALID_CANDIDATE, NON_IMPROVING_CANDIDATE } from '../layoutgraph/errors.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { adjacent, isDescendantOf, passesThrough } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import { numSegments, spillsOutOf } from '../layoutgraph/refinement-access.ts';
import { ensureTransactionWorkGuard } from '../layoutgraph/run-context.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import {
  addOp,
  clearTransaction,
  commitTransaction,
  newRequestTransaction,
  restoreGraphState,
  updateTransactionState,
} from '../layoutgraph/transaction.ts';
import type { Transaction } from '../layoutgraph/transaction.ts';
import { newGraphStateSnapshot, updateGraphState } from '../layoutgraph/transaction-state.ts';
import type { GraphState } from '../layoutgraph/transaction-state.ts';
import type { WorkGuard } from '../limits/work.ts';
import { nodeSymmetry } from '../placementcost/index.ts';
import { JITTER_THRESHOLD, SIGN_FLIP_PADDING } from './tuning.ts';

/** The axis a dejitter moves along: x for a vertical line, y for a horizontal one. */
type Axis = 'x' | 'y';

/** What one `Dejitter` run shares between its nodes and edges. */
interface DejitterRun {
  g: Graph;
  txn: Transaction;
  guard: WorkGuard;
  /** The graph before the first accepted move, with the routes; a failure restores it. */
  rollback: GraphState | undefined;
}

/** A jitter found at a node's end of an edge, and the move that straightens it. */
interface Jitter {
  /** The jittering end is vertical, so the node moves along x. */
  isVerticalLine: boolean;
  axis: Axis;
  delta: number;
  /** `delta` lengthened by `SIGN_FLIP_PADDING`, to count a near miss of a bend as a pass. */
  signFlipDelta: number;
}

function pointAt(points: readonly Point[], index: number): Point {
  const point = points[index];
  if (point === undefined) throw new GoPanic(`TALA route has no point ${index}`);
  return point;
}

/** The indexes of a route's first three points from the node's end. */
function endIndexes(edge: Edge, node: Node): [number, number, number, number] {
  const n = edge.points.length;
  return edge.from === node ? [0, 1, 2, 3] : [n - 1, n - 2, n - 3, n - 4];
}

/** The route's last segment at the node is vertical. */
function endIsVertical(edge: Edge, node: Node): boolean {
  const [first, second] = endIndexes(edge, node);
  return pointAt(edge.points, first).x === pointAt(edge.points, second).x;
}

/** A two-point route that is neither vertical nor horizontal. */
function isDiagonal(edge: Edge): boolean {
  if (edge.points.length !== 2) return false;
  const [a, b] = edge.points as [Point, Point];
  return a.x !== b.x && a.y !== b.y;
}

/** Whether the route turns back on itself at the bends: a U-turn, left as it is. */
function isUTurn(bends: [Point, Point], before: Point, onNode: Point, vertical: boolean): boolean {
  const axis: Axis = vertical ? 'y' : 'x';
  const at = bends[0][axis];
  return (before[axis] > at && onNode[axis] > at) || (before[axis] < at && onNode[axis] < at);
}

/** Another edge of the node leaves it in a straight line along the jitter's direction. */
function hasStraightTangent(node: Node, edge: Edge, vertical: boolean): boolean {
  for (const other of node.edges) {
    if (other === edge || numSegments(other) > 1) continue;
    const [first, second] = endIndexes(other, node);
    const a = pointAt(other.points, first);
    const b = pointAt(other.points, second);
    if (vertical ? a.x === b.x : a.y === b.y) return true;
  }
  return false;
}

/**
 * The jitter at `node`'s end of `edge`, if there is one: the last two bends are within
 * `JITTER_THRESHOLD`, they are not a U-turn, and no other edge leaves the node straight in that
 * direction (moving the node would bend it).
 */
function findJitter(node: Node, edge: Edge): Jitter | undefined {
  // No jitter is possible with fewer than three segments.
  if (numSegments(edge) < 3) return undefined;
  if (adjacent(node, edge).cluster !== undefined) return undefined;
  if (edge.from !== node && edge.to !== node) throw new GoPanic('TALA edge is not the node’s');
  // The first point is the port.
  const [onNodeAt, firstAt, secondAt, beforeAt] = endIndexes(edge, node);
  const bends: [Point, Point] = [pointAt(edge.points, firstAt), pointAt(edge.points, secondAt)];
  const before = pointAt(edge.points, beforeAt);
  const onNode = pointAt(edge.points, onNodeAt);
  if (euclideanDistance(bends[0].x, bends[0].y, bends[1].x, bends[1].y) > JITTER_THRESHOLD) {
    return undefined;
  }
  // A vertical line moves along x to the second bend's x to straighten it.
  const isVerticalLine = bends[0].y === bends[1].y;
  if (isUTurn(bends, before, onNode, isVerticalLine)) return undefined;
  const axis: Axis = isVerticalLine ? 'x' : 'y';
  if (bends[1][axis] === bends[0][axis]) return undefined;
  if (hasStraightTangent(node, edge, isVerticalLine)) return undefined;
  const delta = round(bends[1][axis] - bends[0][axis]);
  const signFlipDelta = delta < 0 ? delta - SIGN_FLIP_PADDING : delta + SIGN_FLIP_PADDING;
  return { isVerticalLine, axis, delta, signFlipDelta };
}

/** `p` moved by `delta` along `axis`, as a new point. */
function shifted(p: Point, axis: Axis, delta: number): Point {
  return axis === 'x' ? newPoint(p.x + delta, p.y) : newPoint(p.x, p.y + delta);
}

/** Moving `from` by the sign-flip delta takes it past `to`, from the side it is on. */
function flips(from: number, to: number, signFlipDelta: number): boolean {
  return (from + signFlipDelta < to && from > to) || (from + signFlipDelta > to && from < to);
}

/**
 * The end segment of each of the node's routes after the move, or `undefined` when a move
 * takes a route past a bend (a sign flip). An end along the move's direction moves whole; an
 * end across it moves only its port. A diagonal route is free to move and is not planned.
 */
function plannedSegments(node: Node, edge: Edge, jitter: Jitter): Map<Edge, Point[]> | undefined {
  const { axis, delta, signFlipDelta } = jitter;
  const segments = new Map<Edge, Point[]>();
  for (const other of node.edges) {
    const otherVertical = endIsVertical(other, node);
    // So short that no new intersection or sign flip can come of it.
    if (isDiagonal(other)) continue;
    const [first, second, third] = endIndexes(other, node);
    const a = pointAt(other.points, first);
    const b = pointAt(other.points, second);
    if (jitter.isVerticalLine === otherVertical) {
      // Along the move: both points move. The jittering edge itself cannot flip here.
      segments.set(other, [shifted(a, axis, delta), shifted(b, axis, delta)]);
      if (other !== edge && flips(b[axis], pointAt(other.points, third)[axis], signFlipDelta)) {
        return undefined;
      }
    } else {
      // Across the move: only the port moves, so the nearest bend must not be passed.
      segments.set(other, [shifted(a, axis, delta), b]);
      if (flips(a[axis], b[axis], signFlipDelta)) return undefined;
    }
  }
  return segments;
}

/** Whether `segment` of `segmentEdge` would cross `otherNode`, one it may not cross. */
function crosses(otherNode: Node, segmentEdge: Edge, segment: Point[]): boolean {
  // A segment may cross a container one of its ends is in.
  if (isDescendantOf(segmentEdge.from, otherNode)) return false;
  if (isDescendantOf(segmentEdge.to, otherNode)) return false;
  // It may touch the nodes it connects.
  if (otherNode === segmentEdge.to || otherNode === segmentEdge.from) return false;
  return passesThrough(otherNode, segment[0], segment[1]);
}

/** A planned segment would pass through a node it may not cross. */
function intersectsANode(g: Graph, node: Node, segments: Map<Edge, Point[]>): boolean {
  for (const [segmentEdge, segment] of segments) {
    for (const otherNode of g.nodes) {
      if (otherNode !== node && crosses(otherNode, segmentEdge, segment)) return true;
    }
  }
  return false;
}

/** How many segments of other nodes' routes pass through `node`. */
function edgesPassedThrough(g: Graph, node: Node): number {
  let count = 0;
  for (const other of g.edges) {
    if (other.from === node || other.to === node) continue;
    for (let i = 0; i < other.points.length - 1; i++) {
      if (passesThrough(node, other.points[i], other.points[i + 1])) count++;
    }
  }
  return count;
}

/**
 * Moves the node by the jitter's delta, as a transaction operation: rejected when more routes
 * pass through it, when it spills out of its container or when it is less symmetrical.
 */
function trialMove(
  g: Graph,
  node: Node,
  jitter: Jitter,
  passedBefore: number,
  prevSymmetry: number
): CandidateRejection | undefined {
  const topLeft = node.topLeft;
  if (topLeft === undefined) throw new GoPanic(`TALA node ${String(node.id)} has no position`);
  topLeft[jitter.axis] += jitter.delta;
  const passedAfter = edgesPassedThrough(g, node);
  const currSymmetry = nodeSymmetry(node, undefined);
  if (passedAfter > passedBefore) return NON_IMPROVING_CANDIDATE;
  if (node.container !== undefined && spillsOutOf(node, node.container)) return INVALID_CANDIDATE;
  if (currSymmetry < prevSymmetry) return NON_IMPROVING_CANDIDATE;
  return undefined;
}

/** Moves the node's route ends with it: whole along the move, only the port across it. */
function moveRouteEnds(node: Node, jitter: Jitter): void {
  const { axis, delta } = jitter;
  for (const other of node.edges) {
    // Both read before the port moves, as Go reads them: the move can make a diagonal straight.
    const otherVertical = endIsVertical(other, node);
    const diagonal = isDiagonal(other);
    const [first, second] = endIndexes(other, node);
    pointAt(other.points, first)[axis] += delta;
    if (!diagonal && jitter.isVerticalLine === otherVertical) {
      pointAt(other.points, second)[axis] += delta;
    }
  }
}

/** Takes out the two bends the move made redundant, in place, as Go's `append` does. */
function removeBends(node: Node, edge: Edge): void {
  if (edge.from === node) edge.points.splice(1, 2);
  else edge.points.splice(-3, 2);
}

/** One edge of Go's loop: straightens the jitter at `node`'s end of `edge` if it is safe. */
function dejitterEdge(run: DejitterRun, node: Node, edge: Edge, prevSymmetry: number): boolean {
  const { g, txn } = run;
  const jitter = findJitter(node, edge);
  if (jitter === undefined) return false;
  const segments = plannedSegments(node, edge, jitter);
  if (segments === undefined || intersectsANode(g, node, segments)) return false;
  // No node is crossed by the moved ends, so the node may move.
  const passedBefore = edgesPassedThrough(g, node);
  if (run.rollback === undefined) {
    const state = newGraphStateSnapshot({ captureEdgeRoutes: true });
    updateGraphState(state, g, run.guard);
    run.rollback = state;
  }
  addOp(txn, () => trialMove(g, node, jitter, passedBefore, prevSymmetry));
  const rejection = commitTransaction(txn);
  if (rejection !== undefined) {
    clearTransaction(txn);
    return false;
  }
  updateTransactionState(txn);
  clearTransaction(txn);
  // The move adds no route crossing, so the routes follow it.
  moveRouteEnds(node, jitter);
  removeBends(node, edge);
  return true;
}

/** The nodes Go's `Dejitter` leaves alone. */
function skipsNode(g: Graph, node: Node): boolean {
  return (
    node.cluster !== undefined ||
    // Moving all the children too is too much trouble.
    node.isContainer ||
    g.nodeToTree.has(node) ||
    node.sequence !== undefined ||
    node.fixedTopLeft !== undefined
  );
}

/**
 * Go's `Dejitter`: small moves of nodes that straighten routes with a short jog near the
 * node, such as `+--->` one step above `+----+`. Reports whether a route changed, which makes
 * the next `EdgeRouting` route again. A failure puts the graph and routes back.
 */
export function placementDejitter(ctx: RunContext, g: Graph): boolean {
  const guard = ensureTransactionWorkGuard(ctx);
  const txn = newRequestTransaction(g, ctx, { affectContainers: true });
  if (g.nodes.length === 0) return false;
  const run: DejitterRun = { g, txn, guard, rollback: undefined };
  let dejittered = false;
  let complete = false;
  try {
    for (const node of g.nodes) {
      if (skipsNode(g, node)) continue;
      const prevSymmetry = nodeSymmetry(node, undefined);
      for (const edge of node.edges) {
        if (dejitterEdge(run, node, edge, prevSymmetry)) dejittered = true;
      }
    }
    complete = true;
    return dejittered;
  } finally {
    if (!complete && run.rollback !== undefined) restoreGraphState(g, run.rollback);
  }
}
