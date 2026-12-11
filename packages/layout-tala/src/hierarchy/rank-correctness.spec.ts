// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/rank_correctness_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/rank_correctness_test.go
// (d2 411e9ce52).

import { describe, expect, it } from 'vitest';
import { GoRand } from '../go-rand/index.ts';
import { InvariantError } from '../invariant/errors.ts';
import { TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import { setHierarchyRankWeight } from '../layoutgraph/hierarchy-access.ts';
import { entityId } from '../layoutgraph/id.ts';
import type { EntityId } from '../layoutgraph/id.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { MAX_OPTIMIZATION_WORK_UNITS, OptimizationWorkGuard } from '../limits/optimization.ts';
import { MAX_ENGINE_EDGES } from '../limits/work.ts';
import { makeSimpleDAG, mapDAGToGraphLevels } from './discovery-dag.ts';
import { rankDAG } from './rank.ts';
import { longestPathLevels, newRankProblem } from './rank-graph.ts';
import { rankSlack } from './rank-problem.ts';
import type { RankProblem } from './rank-problem.ts';
import { newRankSimplex, optimize } from './rank-simplex.ts';
import type { RankSimplex } from './rank-simplex.ts';
import {
  certify,
  computeCutValues,
  computeHeadComponent,
  feasibleTree,
} from './rank-simplex-tree.ts';
import {
  connectDirected,
  isConnectedForRanker,
  manyExchangeRankGraph,
  minimumRankCost,
  newDirectedGraph,
  rankCost,
} from './testing/rank-graphs.ts';

function levelsOf(levels: ReadonlyMap<Node, number>, nodes: readonly Node[]): number[] {
  return nodes.map((node) => levels.get(node) ?? 0);
}

function solverFor(g: Graph): {
  guard: OptimizationWorkGuard;
  problem: RankProblem;
  levels: number[];
  solver: RankSimplex;
  tree: boolean[];
} {
  const guard = new OptimizationWorkGuard('test', MAX_OPTIMIZATION_WORK_UNITS);
  const problem = newRankProblem(g, guard);
  const levels = longestPathLevels(problem, guard);
  const solver = newRankSimplex(problem, guard);
  const tree = feasibleTree(solver, levels, guard);
  return { guard, problem, levels, solver, tree };
}

function weighted(g: Graph, weights: readonly number[]): void {
  weights.forEach((weight, i) =>
    setHierarchyRankWeight(g.edges[i] as Graph['edges'][number], weight)
  );
}

const FLOW_GRAPH: [number, number][] = [
  [0, 1],
  [0, 2],
  [0, 3],
  [1, 3],
  [2, 3],
];

describe('rankDAG', () => {
  it('TestRankDAGFindsOptimalRanks', () => {
    const { g, nodes } = newDirectedGraph(5, [
      [0, 1],
      [0, 2],
      [0, 4],
      [1, 3],
      [2, 3],
      [2, 4],
    ]);
    expect(rankCost(g, nodes, rankDAG(g).nodeToLevel)).toBe(7);
  });

  it('TestRankDAGImprovesLongestPathThroughSimplexExchange', () => {
    const { g, nodes } = newDirectedGraph(4, [
      [0, 3],
      [1, 2],
      [2, 3],
    ]);
    const result = rankDAG(g);
    expect(rankCost(g, nodes, result.nodeToLevel)).toBe(3);
    expect(levelsOf(result.nodeToLevel, nodes)).toEqual([1, 0, 1, 2]);
  });

  it('TestRankDAGUsesDeterministicNormalizedOptimum', () => {
    // The spine fixes levels 0 to 3; node 4 can take level 1 or 2 at the same cost.
    const { g, nodes } = newDirectedGraph(5, [
      [0, 1],
      [1, 2],
      [2, 3],
      [0, 4],
      [4, 3],
    ]);
    const result = rankDAG(g);
    expect(levelsOf(result.nodeToLevel, nodes)).toEqual([0, 1, 2, 3, 1]);
    const alternate = new Map(nodes.map((node, i) => [node, [0, 1, 2, 3, 2][i] as number]));
    expect(rankCost(g, nodes, result.nodeToLevel)).toBe(rankCost(g, nodes, alternate));
  });

  it('TestRankDAGTieUsesSimplexBasisWithoutSecondaryPostpass', () => {
    // The feasible-tree construction picks another optimum than the componentwise earlier one.
    const { g, nodes } = newDirectedGraph(6, [
      [0, 1],
      [2, 3],
      [4, 0],
      [4, 3],
      [5, 1],
      [5, 2],
    ]);
    const result = rankDAG(g);
    expect(levelsOf(result.nodeToLevel, nodes)).toEqual([2, 3, 1, 2, 1, 0]);
    const earlier = new Map(nodes.map((node, i) => [node, [1, 2, 1, 2, 0, 0][i] as number]));
    expect(rankCost(g, nodes, result.nodeToLevel)).toBe(rankCost(g, nodes, earlier));
  });

  it('TestRankDAGPreservesParallelEdgeRankWeight', () => {
    // Ten X -> D edges outweigh the single A -> X: cost 15, not 24.
    const parallel: [number, number][] = Array.from({ length: 10 }, () => [4, 3]);
    const { g, nodes } = newDirectedGraph(5, [[0, 1], [1, 2], [2, 3], [0, 4], ...parallel]);
    const dag = makeSimpleDAG(g);
    const levels = mapDAGToGraphLevels(g, rankDAG(dag).nodeToLevel);
    expect(rankCost(g, nodes, levels)).toBe(15);
  });

  it('TestRankDAGRejectsInvalidExplicitRankWeight', () => {
    for (const weight of [-1, 0, MAX_ENGINE_EDGES + 1]) {
      const { g } = newDirectedGraph(2, [[0, 1]]);
      setHierarchyRankWeight(g.edges[0] as Graph['edges'][number], weight);
      expect(() => rankDAG(g), `rank weight ${weight}`).toThrow(/has invalid rank weight/);
    }
  });

  it('TestRankDAGIsIndependentOfInputSliceOrder', () => {
    const { g, nodes } = newDirectedGraph(6, [
      [0, 1],
      [0, 2],
      [0, 4],
      [1, 3],
      [2, 3],
      [2, 4],
      [3, 5],
      [4, 5],
    ]);
    g.edges.forEach((edge, i) => setHierarchyRankWeight(edge, (i % 4) + 1));
    const first = rankDAG(g);
    g.nodes.reverse();
    g.edges.reverse();
    for (const node of g.nodes) node.edges.reverse();
    const second = rankDAG(g);
    expect(levelsOf(second.nodeToLevel, nodes)).toEqual(levelsOf(first.nodeToLevel, nodes));
  });

  it('TestRankDAGRejectsCycles', () => {
    const { g } = newDirectedGraph(3, [
      [0, 1],
      [1, 2],
      [2, 0],
    ]);
    expect(() => rankDAG(g)).toThrow(/input graph contains a directed cycle/);
  });
});

describe('rank simplex', () => {
  it('TestRankSimplexTreeFlowCertificate', () => {
    const { g } = newDirectedGraph(4, FLOW_GRAPH);
    weighted(g, [2, 1, 1, 1, 3]);
    const { guard, problem, levels, solver, tree } = solverFor(g);
    optimize(solver, levels, tree, guard);
    computeCutValues(solver, tree, guard);
    const wantFlow = new Map([
      ['0,1', 4],
      ['1,3', 3],
      ['2,3', 2],
    ]);
    problem.edges.forEach((edge, edgeIndex) => {
      const got = tree[edgeIndex] === true ? solver.scratch.cutValue[edgeIndex] : 0;
      expect(got, `tree flow ${edge.from} -> ${edge.to}`).toBe(
        wantFlow.get(`${edge.from},${edge.to}`) ?? 0
      );
    });
    expect(certify(solver, levels, tree, guard)).toBe(9);
  });

  it('TestRankSimplexHandlesTreeEdgeOppositeRootOrder', () => {
    const { g, nodes } = newDirectedGraph(2, [[1, 0]]);
    setHierarchyRankWeight(g.edges[0] as Graph['edges'][number], 3);
    expect(levelsOf(rankDAG(g).nodeToLevel, nodes)).toEqual([1, 0]);
  });

  it('TestRankSimplexCertificateRejectsNonoptimalTree', () => {
    const { g } = newDirectedGraph(4, FLOW_GRAPH);
    weighted(g, [2, 1, 1, 1, 3]);
    const { guard, levels, solver, tree } = solverFor(g);
    expect(() => certify(solver, levels, tree, guard)).toThrow(InvariantError);
  });

  it('TestRankSimplexBlandOrderHandlesDegeneratePivot', () => {
    // Edge 2 has a negative cut; edges 5 and 6 are equally eligible: Bland's rule takes 5.
    const { g } = newDirectedGraph(5, [
      [0, 1],
      [0, 2],
      [1, 3],
      [1, 4],
      [2, 3],
      [2, 4],
    ]);
    weighted(g, [1, 1, 1, 1, 2, 2]);
    const { guard, problem, levels, solver, tree } = solverFor(g);
    const originalLevels = [...levels];
    computeCutValues(solver, tree, guard);
    const leaving = problem.pivotOrder.find(
      (edgeIndex) => tree[edgeIndex] === true && (solver.scratch.cutValue[edgeIndex] as number) < 0
    );
    expect(leaving).toBeDefined();
    expect(problem.edges[leaving as number]?.id).toBe(2);
    computeHeadComponent(solver, tree, leaving as number, guard);
    const head = solver.scratch.head;
    const eligible: EntityId[] = [];
    for (const edgeIndex of problem.pivotOrder) {
      const edge = problem.edges[edgeIndex] as RankProblem['edges'][number];
      if (tree[edgeIndex] === true || head[edge.from] !== true || head[edge.to] === true) continue;
      if (rankSlack(edge, levels) === 0) eligible.push(edge.id);
    }
    expect(eligible).toEqual([5, 6]);
    optimize(solver, levels, tree, guard);
    expect(levels).toEqual(originalLevels);
    problem.edges.forEach((edge, edgeIndex) => {
      if (edge.id === 5) expect(tree[edgeIndex], 'smallest-ID edge 5 entered').toBe(true);
      if (edge.id === 6) expect(tree[edgeIndex], 'tied edge 6 stayed out').toBe(false);
    });
    expect(() => certify(solver, levels, tree, guard)).not.toThrow();
  });

  it('TestRankSimplexCompletesManyExchanges', () => {
    // A long run of tree exchanges, bounded by the work budget, not by a pivot count.
    expect(() => rankDAG(manyExchangeRankGraph(25, 10, 1_000))).not.toThrow();
  });
});

function allPairs(nodeCount: number): [number, number][] {
  const pairs: [number, number][] = [];
  for (let from = 0; from < nodeCount; from++) {
    for (let to = from + 1; to < nodeCount; to++) pairs.push([from, to]);
  }
  return pairs;
}

function expectOptimal(g: Graph, nodes: readonly Node[], label: string): void {
  const want = minimumRankCost(g, nodes);
  expect(rankCost(g, nodes, rankDAG(g).nodeToLevel), label).toBe(want);
}

/** A graph from base-three digits: no edge, weight 1 or weight 3 for each pair. */
function encodedGraph(nodeCount: number, pairs: readonly [number, number][], encoded: number) {
  const g = newGraph();
  const nodes: Node[] = [];
  for (let index = 0; index < nodeCount; index++) {
    nodes.push(addNode(g, newNode(entityId(index + 1), 1, 1)));
  }
  let choices = encoded;
  for (const [from, to] of pairs) {
    const choice = choices % 3;
    choices = Math.trunc(choices / 3);
    if (choice === 0) continue;
    const edge = connect(g, nodes[from] as Node, nodes[to] as Node);
    edge.id = entityId(g.edges.length);
    edge.targetArrowhead = TRIANGLE_ARROWHEAD;
    if (choice === 2) setHierarchyRankWeight(edge, 3);
  }
  return { g, nodes };
}

describe('rankDAG against exhaustive search', () => {
  it('TestRankDAGFindsOptimalRanksForSmallDAGs', () => {
    for (let nodeCount = 2; nodeCount <= 5; nodeCount++) {
      const pairs = allPairs(nodeCount);
      for (let mask = 1; mask < 1 << pairs.length; mask++) {
        const edges = pairs.filter((_, index) => (mask & (1 << index)) !== 0);
        const { g, nodes } = newDirectedGraph(nodeCount, edges);
        if (!isConnectedForRanker(g, nodes)) continue;
        expectOptimal(g, nodes, `nodes=${nodeCount} mask=${mask.toString(2)}`);
      }
    }
  });

  it('TestRankDAGFindsOptimalRanksForWeightedSmallDAGs', () => {
    for (let nodeCount = 2; nodeCount <= 4; nodeCount++) {
      const pairs = allPairs(nodeCount);
      const caseCount = 3 ** pairs.length;
      for (let encoded = 1; encoded < caseCount; encoded++) {
        const { g, nodes } = encodedGraph(nodeCount, pairs, encoded);
        if (!isConnectedForRanker(g, nodes)) continue;
        expectOptimal(g, nodes, `nodes=${nodeCount} encoded=${encoded}`);
      }
    }
  });

  it('TestRankDAGFindsOptimalRanksForRandomWeightedDAGs', () => {
    const random = new GoRand(1);
    for (let testCase = 0; testCase < 200; testCase++) {
      const nodeCount = 5;
      const { g, nodes } = newDirectedGraph(nodeCount);
      const connected = new Set<string>();
      const link = (from: number, to: number): void => {
        connectDirected(g, nodes[from] as Node, nodes[to] as Node, 1 + random.intn(50));
        connected.add(`${from},${to}`);
      };
      // A random-parent tree, so the corpus has both tight certificates and exchanges.
      for (let to = 1; to < nodeCount; to++) link(random.intn(to), to);
      for (const [from, to] of allPairs(nodeCount)) {
        if (connected.has(`${from},${to}`) || random.intn(3) === 0) continue;
        link(from, to);
      }
      expectOptimal(g, nodes, `case ${testCase}`);
    }
  });
});
