// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/container_orientation.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/container_orientation.go (d2
// 411e9ce52): turning a small source container's interior to its surrounding flow:
// `orientationContext`, `orientSourceInterior`, `interiorFlow` and `orientationFootprintSize`.
// Go's `WithOrientationTrial` is the `RunContext.orientationTrial` field, and Go's
// `OrientationTrial` is in layoutgraph/run-context.ts.

import type { Box } from '../geo/box.ts';
import { isHorizontal, isVertical } from '../geo/orientation-methods.ts';
import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { round } from '../go-math/index.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { paddingBetween } from '../grouping/clusters.ts';
import { boundingBox } from '../layoutgraph/bounds.ts';
import { resizeCluster, UNMETERED_GROUP_GEOMETRY } from '../layoutgraph/cluster-geometry.ts';
import { directedEndpoints } from '../layoutgraph/edge-arrows.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import { INVALID_CANDIDATE, NON_IMPROVING_CANDIDATE } from '../layoutgraph/errors.ts';
import type { CandidateRejection } from '../layoutgraph/errors.ts';
import { isSequenceVessel } from '../layoutgraph/graph-costs.ts';
import { isTreeSentinel, syncNestedGeometry } from '../layoutgraph/graph-placement.ts';
import { direction as graphDirection } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { containerPadding } from '../layoutgraph/node-fit.ts';
import { NodePairs } from '../layoutgraph/node-pairs.ts';
import { fitToGraph } from '../layoutgraph/node-fit-placement.ts';
import { center } from '../layoutgraph/node-geometry.ts';
import { flipClusterArrangement } from '../layoutgraph/node-placement-access.ts';
import { owningContainer } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { addOp, commitTransaction, newRequestTransaction } from '../layoutgraph/transaction.ts';
import { MAX_ENGINE_WORK_UNITS, MAX_GRAPH_SIZE, WorkGuard } from '../limits/work.ts';
import { HORIZONTAL_AXIS, VERTICAL_AXIS } from './axis.ts';
import { compaction } from './compaction.ts';

/**
 * Go's `orientationContext`: until later operations validate self-loop envelopes, a graph with
 * a self-loop keeps its placement path; the context then disables container orientation. One
 * scan per attempt.
 */
export function orientationContext(ctx: RunContext, graph: Graph): RunContext {
  const guard = new WorkGuard(
    'ContainerOrientationPreflight',
    MAX_ENGINE_WORK_UNITS,
    ctx.renderBudget ?? graph.renderBudget
  );
  for (const e of graph.edges) {
    guard.step();
    if (isLoop(e)) return { ...ctx, containerOrientationDisabled: true };
  }
  return ctx;
}

/** Go's `containerFlow`: each distinct directed adjacency's vote, by its Manhattan length. */
interface ContainerFlow {
  x: number;
  y: number;
  across: number;
  along: number;
}

/** Go's `interiorFlow`. */
function interiorFlow(
  graph: Graph,
  local: ReadonlyMap<Node, boolean>,
  guard: WorkGuard
): ContainerFlow {
  const flow: ContainerFlow = { x: 0, y: 0, across: 0, along: 0 };
  const seen = new NodePairs();
  for (const e of graph.edges) {
    guard.step();
    const ends = directedEndpoints(e);
    if (ends === undefined) continue;
    const { from, to } = ends;
    if (from === to || local.get(from) !== true || local.get(to) !== true) continue;
    if (!seen.add(from, to)) continue;
    const a = center(from);
    const b = center(to);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.abs(dx) + Math.abs(dy);
    if (length === 0) continue;
    flow.x += dx / length;
    flow.across += Math.abs(dx) / length;
    flow.y += dy / length;
    flow.along += Math.abs(dy) / length;
  }
  return flow;
}

/**
 * Go's `orientationFootprintSize`: the root's size fitted around `graph`, through the real fit
 * (label room, shape, authored minimums). The root's size is put back.
 */
function orientationFootprintSize(graph: Graph, root: Node): { width: number; height: number } {
  const oldWidth = root.width;
  const oldHeight = root.height;
  try {
    fitToGraph(root, graph, containerPadding(graph, root, false));
    return { width: root.width, height: root.height };
  } finally {
    root.width = oldWidth;
    root.height = oldHeight;
  }
}

/** Whether the root may turn at all (Go's first test). */
function rootMayTurn(
  ctx: RunContext,
  graph: Graph,
  root: Node | undefined,
  obstacles: readonly Box[]
): root is Node {
  return !(
    ctx.containerOrientationDisabled === true ||
    root === undefined ||
    graph.nodes.length < 3 ||
    graph.nodes.length > 16 ||
    obstacles.length !== 0 ||
    root.fixedTopLeft !== undefined ||
    root.cluster !== undefined ||
    root.sequence !== undefined ||
    root.forceHierarchy ||
    graphDirection(root.graph as Graph, root) !== Orientation.NONE
  );
}

/** At least two destinations, every edge leaving the root to another node. */
function rootIsSource(root: Node, guard: WorkGuard): boolean {
  const destinations = new Set<Node>();
  for (const e of root.edges) {
    guard.step();
    const ends = directedEndpoints(e);
    if (ends === undefined || ends.from !== root || ends.to === root) return false;
    destinations.add(ends.to);
  }
  return destinations.size >= 2;
}

/** Part of Go's `orientSourceInterior`: whether `n` may turn with the interior. */
function nodeMayTurn(graph: Graph, n: Node): boolean {
  if (
    n.isContainer ||
    n.hierarchy !== undefined ||
    n.fixedTopLeft !== undefined ||
    n.sequence !== undefined ||
    isTreeSentinel(graph, n) ||
    isSequenceVessel(graph, n) ||
    n.herdAssignment !== undefined
  ) {
    return false;
  }
  // Self-loop envelopes do not turn with the boxes.
  for (const offset of n.loopOffsets?.values() ?? []) if (offset > 0) return false;
  return true;
}

/** Part of Go's `orientSourceInterior`: every near of a node is local. */
function nearsAreLocal(graph: Graph, local: ReadonlyMap<Node, boolean>): boolean {
  for (const n of graph.nodes)
    for (const near of n.nears) if (local.get(near) !== true) return false;
  return true;
}

/** The nodes of `graph` as a local set, or `undefined` when one may not turn. */
function localNodes(graph: Graph): Map<Node, boolean> | undefined {
  const local = new Map<Node, boolean>();
  for (const n of graph.nodes) {
    if (!nodeMayTurn(graph, n)) return undefined;
    local.set(n, true);
  }
  return nearsAreLocal(graph, local) ? local : undefined;
}

/** What the turn's operation reads. */
interface Turn {
  ctx: RunContext;
  graph: Graph;
  root: Node;
  local: Map<Node, boolean>;
  guard: WorkGuard;
  turn: number;
  horizontal: boolean;
  negative: boolean;
  forward: number;
  before: { width: number; height: number };
}

/** Turns every node a quarter around the origin, flipping clusters. */
function quarterTurn(t: Turn): void {
  const { graph } = t;
  const centers = new Map<Node, Point>();
  for (const n of graph.nodes) centers.set(n, center(n));
  for (const n of graph.nodes) {
    t.guard.step();
    const c = graph.clusters.get(n);
    if (c !== undefined) {
      c.arrangement = flipClusterArrangement(c.arrangement);
      c.desiredArrangement = c.arrangement;
      // Keep the members' order, with the spacing of the new axis.
      c.padding = paddingBetween(c, true);
      resizeCluster(c, n, UNMETERED_GROUP_GEOMETRY);
    }
    const p = centers.get(n) as Point;
    n.topLeft = newPoint(round(-t.turn * p.y - n.width / 2), round(t.turn * p.x - n.height / 2));
  }
}

/** Go's transaction operation of `orientSourceInterior`. */
function turnOperation(t: Turn): CandidateRejection | undefined {
  const { ctx, graph, root } = t;
  quarterTurn(t);
  syncNestedGeometry(graph);
  const oldCell = graph.cellSize;
  graph.cellSize = 1;
  try {
    for (const axis of [HORIZONTAL_AXIS, VERTICAL_AXIS]) {
      compaction(ctx, graph, { axis, includeSizes: true, factor: 1, transition: true });
    }
    syncNestedGeometry(graph);
    const box = boundingBox(graph);
    if (box === undefined) throw new GoPanic('TALA ContainerOrientation found an unplaced node');
    const { width, height } = orientationFootprintSize(graph, root);
    if (
      box.br.x - box.tl.x > MAX_GRAPH_SIZE ||
      box.br.y - box.tl.y > MAX_GRAPH_SIZE ||
      !(width >= 0 && height >= 0 && width <= MAX_GRAPH_SIZE && height <= MAX_GRAPH_SIZE)
    ) {
      return INVALID_CANDIDATE;
    }
    // At most one more original footprint, shape, label room and minimums included.
    if (width * height > 2 * t.before.width * t.before.height) return NON_IMPROVING_CANDIDATE;
    const after = interiorFlow(graph, t.local, t.guard);
    const sign = t.negative ? -1 : 1.0;
    const afterForward = t.horizontal ? after.x : after.y;
    if (sign * afterForward <= sign * t.forward + 1e-9) return NON_IMPROVING_CANDIDATE;
    return undefined;
  } finally {
    graph.cellSize = oldCell;
  }
}

/** The preflight of `orientSourceInterior`: the turn to try, or `undefined`. */
function planTurn(
  graph: Graph,
  root: Node,
  guard: WorkGuard
): { local: Map<Node, boolean>; flow: ContainerFlow } | undefined {
  if (!rootIsSource(root, guard)) return undefined;
  const local = localNodes(graph);
  if (local === undefined) return undefined;
  return { local, flow: interiorFlow(graph, local, guard) };
}

/**
 * Part of Go's `orientSourceInterior`: the flow's transverse and forward parts, or `undefined`
 * when the transverse flow is not clear enough for a quarter-turn to improve.
 */
function clearTransverseFlow(
  flow: ContainerFlow,
  horizontal: boolean
): { transverse: number; forward: number } | undefined {
  const across = horizontal ? flow.along : flow.across;
  const alongFlow = horizontal ? flow.across : flow.along;
  const transverse = horizontal ? flow.y : flow.x;
  const forward = horizontal ? flow.x : flow.y;
  if (across <= alongFlow + 1e-9 || Math.abs(transverse) <= 1e-9) return undefined;
  return { transverse, forward };
}

/** Part of Go's `orientSourceInterior`: the direction of the quarter-turn, 1 or -1. */
function turnSign(transverse: number, negative: boolean, horizontal: boolean): number {
  let turn = 1.0;
  if (transverse < 0 !== negative) turn = -1;
  if (horizontal) turn = -turn;
  return turn;
}

/** Part of Go's `orientSourceInterior`: runs the turn in a transaction; true when it commits. */
function commitTurn(t: Turn): boolean {
  const txn = newRequestTransaction(t.graph, t.ctx, { ignoreContainerEscape: true });
  addOp(txn, () => turnOperation(t));
  return commitTransaction(txn) === undefined;
}

/**
 * Go's `orientSourceInterior`: aligns the internal flow of a small source container with its
 * surrounding flow, before the parent is fitted around it. Vertical turns are local; a
 * horizontal turn is only proposed to the selected-seed trial.
 */
export function orientSourceInterior(
  ctx: RunContext,
  graph: Graph,
  root: Node | undefined,
  obstacles: readonly Box[]
): void {
  if (!rootMayTurn(ctx, graph, root, obstacles)) return;
  const dir = graphDirection(graph, owningContainer(root));
  const horizontal = isHorizontal(dir);
  const trial = horizontal ? ctx.orientationTrial : undefined;
  if ((!isVertical(dir) && trial === undefined) || root.edges.length < 3) return;
  const guard = new WorkGuard(
    'ContainerOrientation',
    MAX_ENGINE_WORK_UNITS,
    ctx.renderBudget ?? graph.renderBudget
  );
  const plan = planTurn(graph, root, guard);
  if (plan === undefined) return;
  // A quarter-turn needs a clear transverse flow to improve.
  const axes = clearTransverseFlow(plan.flow, horizontal);
  if (axes === undefined) return;
  if (horizontal && trial !== undefined && !trial.turnSources) {
    trial.sourceEligible = true;
    return;
  }
  const negative = dir === Orientation.Top || dir === Orientation.Left;
  const t: Turn = {
    ctx,
    graph,
    root,
    local: plan.local,
    guard,
    turn: turnSign(axes.transverse, negative, horizontal),
    horizontal,
    negative,
    forward: axes.forward,
    before: orientationFootprintSize(graph, root),
  };
  // Commit checks the clearances and restores positions, sizes and clusters on a rejection.
  if (!commitTurn(t)) return;
  if (horizontal && trial !== undefined) trial.sourceEligible = true;
}
