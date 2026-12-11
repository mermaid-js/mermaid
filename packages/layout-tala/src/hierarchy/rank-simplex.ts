// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/rank_simplex.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/rank_simplex.go (d2 411e9ce52):
// `rankSimplex`, `solve`, `newRankSimplex` and `optimize`. The tree
// steps (`feasibleTree`, `computeCutValues`, `computeHeadComponent`, `certify`) are in
// rank-simplex-tree.ts.
//
// The graphical network simplex of Gansner, Koutsofios, North and Vo, "A Technique for Drawing
// Directed Graphs", IEEE TSE 19(3), 1993, section 2.3, with Bland's smallest-index rule for
// degenerate pivots. It draws nothing from a random stream.
// cspell:ignore Gansner Koutsofios

import { InvariantError } from '../invariant/errors.ts';
import type { OptimizationWorkGuard } from '../limits/optimization.ts';
import { checkedAdd, checkedSub, rankSlack } from './rank-problem.ts';
import type { RankEdge, RankProblem } from './rank-problem.ts';
import {
  certify,
  computeCutValues,
  computeHeadComponent,
  feasibleTree,
} from './rank-simplex-tree.ts';

/**
 * Go's `rankSimplexScratch`: storage reused across the tree exchanges of one solve. A solver
 * belongs to one solve, so nothing here outlives it.
 */
export interface RankSimplexScratch {
  parent: number[];
  parentEdge: number[];
  subtreeBalance: number[];
  cutValue: number[];
  head: boolean[];
  computedBalance: number[];
}

/** Go's `rankSimplex`: the problem, each node's incident edges in pivot order, the supplies. */
export interface RankSimplex {
  problem: RankProblem;
  incidentStart: number[];
  incidentEdges: number[];
  balance: number[];
  scratch: RankSimplexScratch;
}

/** Go's `(*rankProblem).solve`: optimal levels and the dual value that certifies them. */
export function solveRankProblem(
  problem: RankProblem,
  initialLevels: readonly number[],
  guard: OptimizationWorkGuard
): { levels: number[]; dualValue: number } {
  const solver = newRankSimplex(problem, guard);
  const levels = [...initialLevels];
  const tree = feasibleTree(solver, levels, guard);
  optimize(solver, levels, tree, guard);
  const dualValue = certify(solver, levels, tree, guard);
  return { levels, dualValue };
}

/** Go's `newRankSimplex`. */
export function newRankSimplex(problem: RankProblem, guard: OptimizationWorkGuard): RankSimplex {
  const nodeCount = problem.nodes.length;
  const degree = Array.from({ length: nodeCount }, () => 0);
  const balance = Array.from({ length: nodeCount }, () => 0);
  for (const edge of problem.edges) {
    guard.step();
    degree[edge.from] = (degree[edge.from] as number) + 1;
    degree[edge.to] = (degree[edge.to] as number) + 1;
    balance[edge.from] = checkedAdd(balance[edge.from] as number, edge.weight, 'supply');
    balance[edge.to] = checkedSub(balance[edge.to] as number, edge.weight, 'demand');
  }
  const incidentStart = Array.from({ length: nodeCount + 1 }, () => 0);
  degree.forEach((count, node) => {
    guard.step();
    incidentStart[node + 1] = (incidentStart[node] as number) + count;
  });
  const incidentEdges = Array.from({ length: problem.edges.length * 2 }, () => 0);
  const next = incidentStart.slice(0, nodeCount);
  for (const edgeIndex of problem.pivotOrder) {
    guard.step();
    const edge = problem.edges[edgeIndex] as RankEdge;
    incidentEdges[next[edge.from] as number] = edgeIndex;
    next[edge.from] = (next[edge.from] as number) + 1;
    incidentEdges[next[edge.to] as number] = edgeIndex;
    next[edge.to] = (next[edge.to] as number) + 1;
  }
  let total = 0;
  for (const amount of balance) {
    guard.step();
    total = checkedAdd(total, amount, 'balance');
  }
  if (total !== 0) throw new InvariantError(`unbalanced supplies: ${total}`);
  return {
    problem,
    incidentStart,
    incidentEdges,
    balance,
    scratch: {
      parent: Array.from({ length: nodeCount }, () => 0),
      parentEdge: Array.from({ length: nodeCount }, () => 0),
      subtreeBalance: Array.from({ length: nodeCount }, () => 0),
      cutValue: Array.from({ length: problem.edges.length }, () => 0),
      head: Array.from({ length: nodeCount }, () => false),
      computedBalance: Array.from({ length: nodeCount }, () => 0),
    },
  };
}

/** Bland's rule, first half: the first tree edge in pivot order with a negative cut value. */
function leavingEdge(solver: RankSimplex, tree: readonly boolean[], guard: OptimizationWorkGuard) {
  const cutValue = solver.scratch.cutValue;
  for (const edgeIndex of solver.problem.pivotOrder) {
    guard.step();
    if (tree[edgeIndex] === true && (cutValue[edgeIndex] as number) < 0) return edgeIndex;
  }
  return -1;
}

/** Bland's rule, second half: the first edge from the head component with the least slack. */
function enteringEdge(
  solver: RankSimplex,
  levels: readonly number[],
  tree: readonly boolean[],
  guard: OptimizationWorkGuard
): { entering: number; minimumSlack: number } {
  const head = solver.scratch.head;
  let entering = -1;
  let minimumSlack = Infinity;
  for (const edgeIndex of solver.problem.pivotOrder) {
    guard.step();
    const edge = solver.problem.edges[edgeIndex] as RankEdge;
    if (tree[edgeIndex] === true || head[edge.from] !== true || head[edge.to] === true) continue;
    const slack = rankSlack(edge, levels);
    if (slack < minimumSlack) {
      minimumSlack = slack;
      entering = edgeIndex;
    }
  }
  return { entering, minimumSlack };
}

/**
 * Go's `(*rankSimplex).optimize`: the tree exchanges of figure 2-1, with the finite
 * smallest-index rule of Bland (Mathematics of Operations Research 2(2), 1977) on the stable
 * pivot order.
 */
export function optimize(
  solver: RankSimplex,
  levels: number[],
  tree: boolean[],
  guard: OptimizationWorkGuard
): void {
  for (;;) {
    computeCutValues(solver, tree, guard);
    const leaving = leavingEdge(solver, tree, guard);
    if (leaving < 0) return;
    computeHeadComponent(solver, tree, leaving, guard);
    const { entering, minimumSlack } = enteringEdge(solver, levels, tree, guard);
    if (entering < 0) {
      const id = (solver.problem.edges[leaving] as RankEdge).id;
      throw new InvariantError(`negative cut on edge ${id} has no entering edge`);
    }
    solver.scratch.head.forEach((inHead, node) => {
      guard.step();
      if (inHead) levels[node] = checkedAdd(levels[node] as number, minimumSlack, 'simplex level');
    });
    const enteringEdgeRecord = solver.problem.edges[entering] as RankEdge;
    const slack = rankSlack(enteringEdgeRecord, levels);
    if (slack !== 0) {
      throw new InvariantError(
        `entering edge ${enteringEdgeRecord.id} has slack ${slack} after exchange`
      );
    }
    tree[leaving] = false;
    tree[entering] = true;
  }
}
