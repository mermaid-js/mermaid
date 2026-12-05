// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/rank_simplex.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/rank_simplex.go (d2 411e9ce52): the
// spanning-tree steps of the network simplex, `feasibleTree`, `computeCutValues`,
// `computeHeadComponent` and `certify`. `feasibleTree` is split into its tight-tree growth and
// its boundary shift.
// cspell:ignore Gansner

import { InvariantError } from '../invariant/errors.ts';
import { nodeDebugId } from '../layoutgraph/node-placement-access.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { OptimizationWorkGuard } from '../limits/optimization.ts';
import {
  checkedAdd,
  checkedMul,
  checkedSub,
  RANK_MIN_SPAN,
  rankSlack,
  rankSpan,
} from './rank-problem.ts';
import type { RankEdge } from './rank-problem.ts';
import type { RankSimplex } from './rank-simplex.ts';

/** The tree that `feasibleTree` grows: its edges, its nodes and the queue of nodes to expand. */
interface GrowingTree {
  tree: boolean[];
  inTree: boolean[];
  count: number;
  queue: number[];
}

function otherEnd(edge: RankEdge, node: number): number {
  return edge.from === node ? edge.to : edge.from;
}

/** Calls `visit` with each edge index incident to `node`, in pivot order, a guard step each. */
function forEachIncident(
  solver: RankSimplex,
  node: number,
  guard: OptimizationWorkGuard,
  visit: (edgeIndex: number) => void
): void {
  const end = solver.incidentStart[node + 1] as number;
  for (let i = solver.incidentStart[node] as number; i < end; i++) {
    guard.step();
    visit(solver.incidentEdges[i] as number);
  }
}

/** Go's `growTight` closure: adds every tight edge reachable from the queued nodes. */
function growTight(
  solver: RankSimplex,
  levels: readonly number[],
  grow: GrowingTree,
  guard: OptimizationWorkGuard
): void {
  for (const node of grow.queue) {
    guard.step();
    forEachIncident(solver, node, guard, (edgeIndex) => {
      const edge = solver.problem.edges[edgeIndex] as RankEdge;
      const other = otherEnd(edge, node);
      if (grow.inTree[other] === true || rankSlack(edge, levels) !== 0) return;
      grow.tree[edgeIndex] = true;
      grow.inTree[other] = true;
      grow.count++;
      grow.queue.push(other);
    });
  }
  grow.queue.length = 0;
}

/** The boundary edges of least slack, in pivot order, and that slack. */
function minimumBoundary(
  solver: RankSimplex,
  levels: readonly number[],
  grow: GrowingTree,
  guard: OptimizationWorkGuard
): { boundary: number[]; bestSlack: number } {
  let bestSlack = Infinity;
  let boundary: number[] = [];
  for (const edgeIndex of solver.problem.pivotOrder) {
    guard.step();
    const edge = solver.problem.edges[edgeIndex] as RankEdge;
    if (grow.inTree[edge.from] === grow.inTree[edge.to]) continue;
    const slack = rankSlack(edge, levels);
    if (slack < bestSlack) {
      bestSlack = slack;
      boundary = [edgeIndex];
    } else if (slack === bestSlack) {
      boundary.push(edgeIndex);
    }
  }
  if (boundary.length === 0) {
    throw new InvariantError('could not construct a spanning feasible tree');
  }
  return { boundary, bestSlack };
}

/**
 * One shift of figure 2-2: moves the tree by the least boundary slack so that the boundary
 * edges of that slack become tight, and adds them in pivot order.
 */
function shiftTree(
  solver: RankSimplex,
  levels: number[],
  grow: GrowingTree,
  guard: OptimizationWorkGuard
): void {
  const { boundary, bestSlack } = minimumBoundary(solver, levels, grow, guard);
  const selected = solver.problem.edges[boundary[0] as number] as RankEdge;
  const selectedTailInTree = grow.inTree[selected.from] === true;
  const delta = selectedTailInTree ? bestSlack : checkedSub(0, bestSlack, 'feasible-tree shift');
  grow.inTree.forEach((present, node) => {
    guard.step();
    if (present) levels[node] = checkedAdd(levels[node] as number, delta, 'feasible-tree level');
  });
  for (const edgeIndex of boundary) {
    guard.step();
    const edge = solver.problem.edges[edgeIndex] as RankEdge;
    if (grow.inTree[edge.from] === grow.inTree[edge.to]) continue;
    const tailInTree = grow.inTree[edge.from] === true;
    if (bestSlack !== 0 && tailInTree !== selectedTailInTree) continue;
    if (rankSlack(edge, levels) !== 0) continue;
    const outside = tailInTree ? edge.to : edge.from;
    grow.tree[edgeIndex] = true;
    grow.inTree[outside] = true;
    grow.count++;
    grow.queue.push(outside);
  }
  if (grow.queue.length === 0) throw new InvariantError('feasible-tree shift did not add a node');
}

/**
 * Go's `(*rankSimplex).feasibleTree`, figure 2-2 of Gansner et al.: from the longest-path
 * ranking, a maximal tree of tight edges, shifted until it spans. `levels` stays feasible.
 */
export function feasibleTree(
  solver: RankSimplex,
  levels: number[],
  guard: OptimizationWorkGuard
): boolean[] {
  const nodeCount = solver.problem.nodes.length;
  const grow: GrowingTree = {
    tree: new Array<boolean>(solver.problem.edges.length).fill(false),
    inTree: new Array<boolean>(nodeCount).fill(false),
    count: 1,
    queue: [0],
  };
  grow.inTree[0] = true;
  growTight(solver, levels, grow, guard);
  while (grow.count < nodeCount) {
    shiftTree(solver, levels, grow, guard);
    growTight(solver, levels, grow, guard);
  }
  return grow.tree;
}

const UNVISITED = -2;

/** The tree rooted at node 0, in depth-first order; `parent` and `parentEdge` are filled in. */
function rootTree(solver: RankSimplex, tree: readonly boolean[], guard: OptimizationWorkGuard) {
  const { parent, parentEdge } = solver.scratch;
  for (let node = 0; node < parent.length; node++) {
    guard.step();
    parent[node] = UNVISITED;
    parentEdge[node] = -1;
  }
  parent[0] = -1;
  const order: number[] = [];
  const stack = [0];
  while (stack.length > 0) {
    guard.step();
    const node = stack.pop() as number;
    order.push(node);
    forEachIncident(solver, node, guard, (edgeIndex) => {
      if (tree[edgeIndex] !== true || edgeIndex === parentEdge[node]) return;
      const edge = solver.problem.edges[edgeIndex] as RankEdge;
      const other = otherEnd(edge, node);
      if (parent[other] !== UNVISITED) {
        throw new InvariantError(`basis contains a cycle through edge ${edge.id}`);
      }
      parent[other] = node;
      parentEdge[other] = edgeIndex;
      stack.push(other);
    });
  }
  if (order.length !== solver.problem.nodes.length)
    throw new InvariantError('basis is disconnected');
  return order;
}

/**
 * Go's `(*rankSimplex).computeCutValues`: roots the tree at node 0 and sums the supplies from
 * the leaves in, which gives every tree edge's cut value in `solver.scratch.cutValue`.
 */
export function computeCutValues(
  solver: RankSimplex,
  tree: readonly boolean[],
  guard: OptimizationWorkGuard
): void {
  const nodeCount = solver.problem.nodes.length;
  let treeEdgeCount = 0;
  for (const present of tree) {
    guard.step();
    if (present) treeEdgeCount++;
  }
  if (treeEdgeCount !== nodeCount - 1) {
    throw new InvariantError(`basis has ${treeEdgeCount} tree edges, want ${nodeCount - 1}`);
  }
  const order = rootTree(solver, tree, guard);
  const { parent, parentEdge, subtreeBalance, cutValue } = solver.scratch;
  solver.balance.forEach((amount, node) => {
    guard.step();
    subtreeBalance[node] = amount;
  });
  cutValue.fill(0);
  for (let i = order.length - 1; i > 0; i--) {
    guard.step();
    const node = order[i] as number;
    const edgeIndex = parentEdge[node] as number;
    const edge = solver.problem.edges[edgeIndex] as RankEdge;
    const amount = subtreeBalance[node] as number;
    if (edge.from === node) cutValue[edgeIndex] = amount;
    else if (edge.to === node) cutValue[edgeIndex] = checkedSub(0, amount, 'cut-value');
    else throw new InvariantError(`malformed tree edge ${edge.id}`);
    const up = parent[node] as number;
    subtreeBalance[up] = checkedAdd(subtreeBalance[up] as number, amount, 'subtree-balance');
  }
  if (subtreeBalance[0] !== 0) {
    throw new InvariantError(`tree balance is ${subtreeBalance[0]}, want zero`);
  }
}

/**
 * Go's `(*rankSimplex).computeHeadComponent`: the nodes on the head side of `leaving`, in
 * `solver.scratch.head`.
 */
export function computeHeadComponent(
  solver: RankSimplex,
  tree: readonly boolean[],
  leaving: number,
  guard: OptimizationWorkGuard
): void {
  const head = solver.scratch.head;
  head.fill(false);
  const start = (solver.problem.edges[leaving] as RankEdge).to;
  head[start] = true;
  const queue = [start];
  for (const node of queue) {
    guard.step();
    forEachIncident(solver, node, guard, (edgeIndex) => {
      if (edgeIndex === leaving || tree[edgeIndex] !== true) return;
      const other = otherEnd(solver.problem.edges[edgeIndex] as RankEdge, node);
      if (!head[other]) {
        head[other] = true;
        queue.push(other);
      }
    });
  }
  if (queue.length === solver.problem.nodes.length) {
    const id = (solver.problem.edges[leaving] as RankEdge).id;
    throw new InvariantError(`leaving edge ${id} does not cut the tree`);
  }
}

/**
 * Go's `(*rankSimplex).certify`: the dual flow of the final tree. Non-negative cut values make
 * it dual feasible; its value, equal to the primal cost, certifies the optimum.
 */
export function certify(
  solver: RankSimplex,
  levels: readonly number[],
  tree: readonly boolean[],
  guard: OptimizationWorkGuard
): number {
  computeCutValues(solver, tree, guard);
  const { cutValue, computedBalance } = solver.scratch;
  computedBalance.fill(0);
  let dualValue = 0;
  solver.problem.edges.forEach((edge, edgeIndex) => {
    guard.step();
    let flow = 0;
    if (tree[edgeIndex] === true) {
      flow = cutValue[edgeIndex] as number;
      if (flow < 0) {
        throw new InvariantError(`final tree edge ${edge.id} has negative cut value ${flow}`);
      }
      if (rankSpan(edge, levels) !== RANK_MIN_SPAN) {
        throw new InvariantError(`final tree edge ${edge.id} is not tight`);
      }
    }
    const what = 'certificate balance';
    computedBalance[edge.from] = checkedAdd(computedBalance[edge.from] as number, flow, what);
    computedBalance[edge.to] = checkedSub(computedBalance[edge.to] as number, flow, what);
    dualValue = checkedAdd(dualValue, checkedMul(flow, RANK_MIN_SPAN, 'dual value'), 'dual value');
  });
  solver.balance.forEach((want, node) => {
    guard.step();
    if (computedBalance[node] !== want) {
      const name = nodeDebugId(solver.problem.nodes[node] as Node);
      throw new InvariantError(
        `certificate balance mismatch on node ${name}: got ${computedBalance[node]}, want ${want}`
      );
    }
  });
  return dualValue;
}
