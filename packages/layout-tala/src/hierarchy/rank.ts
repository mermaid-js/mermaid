// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/rank.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/rank.go (d2 411e9ce52): `rankResult`,
// `rankDAG`, `rankDAGWithLimit` and `makeResult`. The problem's records and the checked
// arithmetic are in rank-problem.ts; the problem is built in rank-graph.ts and solved in
// rank-simplex.ts.
// cspell:ignore Gansner

import { InvariantError } from '../invariant/errors.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { MAX_OPTIMIZATION_WORK_UNITS, OptimizationWorkGuard } from '../limits/optimization.ts';
import { WorkLimitError } from '../limits/work.ts';
import { longestPathLevels, newRankProblem } from './rank-graph.ts';
import { checkedAdd, checkedMul, checkedSub, RANK_MIN_SPAN } from './rank-problem.ts';
import type { RankProblem } from './rank-problem.ts';
import { solveRankProblem } from './rank-simplex.ts';

/** Go's `rankResult`: zero-based levels; `levelCount` is 0 only for an empty graph. */
export interface RankResult {
  nodeToLevel: Map<Node, number>;
  levelCount: number;
}

/**
 * Go's `rankDAG`: levels that minimize the weighted sum of edge spans with every edge spanning
 * at least one level, by network simplex (Gansner et al. 1993). The input must be a connected
 * simple DAG. A work limit or a broken invariant keeps its type; any other error is wrapped as
 * Go wraps it.
 */
export function rankDAG(g: Graph): RankResult {
  try {
    return rankDAGWithLimit(g, MAX_OPTIMIZATION_WORK_UNITS);
  } catch (error) {
    if (error instanceof WorkLimitError || error instanceof InvariantError) throw error;
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`TALA RankDAG failed: ${message}`, { cause: error });
  }
}

/** Go's `rankDAGWithLimit`. */
export function rankDAGWithLimit(g: Graph, workLimit: number): RankResult {
  const guard = new OptimizationWorkGuard('RankDAG', workLimit, g.renderBudget);
  const problem = newRankProblem(g, guard);
  if (problem.nodes.length === 0) return { nodeToLevel: new Map(), levelCount: 0 };
  const initialLevels = longestPathLevels(problem, guard);
  if (problem.edges.length === 0) {
    return { nodeToLevel: new Map([[problem.nodes[0] as Node, 0]]), levelCount: 1 };
  }
  const { levels, dualValue } = solveRankProblem(problem, initialLevels, guard);
  const { result, primalValue } = makeResult(problem, levels, guard);
  if (primalValue !== dualValue) {
    throw new InvariantError(
      `optimality certificate failed: primal cost ${primalValue}, dual value ${dualValue}`
    );
  }
  return result;
}

/** Go's `(*rankProblem).makeResult`: the levels normalized to start at 0, and the primal cost. */
export function makeResult(
  problem: RankProblem,
  levels: readonly number[],
  guard: OptimizationWorkGuard
): { result: RankResult; primalValue: number } {
  let minLevel = Infinity;
  let maxLevel = -Infinity;
  for (const level of levels) {
    guard.step();
    minLevel = Math.min(minLevel, level);
    maxLevel = Math.max(maxLevel, level);
  }
  let primalValue = 0;
  for (const edge of problem.edges) {
    guard.step();
    const span = checkedSub(levels[edge.to] as number, levels[edge.from] as number, 'edge span');
    if (span < RANK_MIN_SPAN) throw new InvariantError(`infeasible span ${span}`);
    primalValue = checkedAdd(primalValue, checkedMul(edge.weight, span, 'objective'), 'objective');
  }
  const levelRange = checkedSub(maxLevel, minLevel, 'level count');
  const result: RankResult = { nodeToLevel: new Map(), levelCount: levelRange + 1 };
  levels.forEach((level, node) => {
    guard.step();
    result.nodeToLevel.set(
      problem.nodes[node] as Node,
      checkedSub(level, minLevel, 'normalized level')
    );
  });
  return { result, primalValue };
}
