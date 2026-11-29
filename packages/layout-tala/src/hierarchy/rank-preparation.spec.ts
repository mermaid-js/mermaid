// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/rank_preparation_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/rank_preparation_test.go
// (d2 411e9ce52).

import { describe, expect, it } from 'vitest';
import { NO_ARROWHEAD, TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import { findCycleEdges } from './discovery-cycles.ts';
import { makeSimpleDAG, mapDAGToGraphLevels } from './discovery-dag.ts';
import { rankDAG } from './rank.ts';
import { newDirectedGraph } from './testing/rank-graphs.ts';

/** Go's `preparedRankLevels`: each node's level after the simple DAG is ranked. */
function preparedRankLevels(g: Graph, nodes: readonly Node[]): number[] {
  const dag = makeSimpleDAG(g);
  const levels = mapDAGToGraphLevels(g, rankDAG(dag).nodeToLevel);
  return nodes.map((n) => levels.get(n) ?? 0);
}

describe('rank preparation', () => {
  it('TestCycleBreakingPreservesBridgeBetweenCycles', () => {
    // Two cycles joined only by a -> c; three copies of c -> d must not reverse the bridge.
    const { g, nodes } = newDirectedGraph(4, [
      [0, 1],
      [1, 0],
      [2, 3],
      [3, 2],
      [2, 3],
      [2, 3],
      [0, 2],
    ]);
    const feedback = findCycleEdges(g);
    expect(feedback.size).toBe(2);
    expect(feedback.has(g.edges[6] as Edge)).toBe(false);
    const levels = preparedRankLevels(g, nodes);
    expect(levels[0] as number).toBeLessThan(levels[2] as number);
  });

  it('TestNeutralEdgesPreserveDirectedPrecedence', () => {
    for (const arrows of [NO_ARROWHEAD, TRIANGLE_ARROWHEAD]) {
      // d -> a -> {b, c} holds however the neutral links b--c and b--d are declared.
      const { g, nodes } = newDirectedGraph(4, [
        [0, 1],
        [0, 2],
        [3, 0],
        [1, 2],
        [1, 3],
      ]);
      for (const edge of g.edges.slice(3)) {
        edge.sourceArrowhead = arrows;
        edge.targetArrowhead = arrows;
      }
      const first = preparedRankLevels(g, nodes);
      const [a, b, c, d] = first as [number, number, number, number];
      expect(d < a && a < b && a < c, `arrowheads ${arrows}: levels ${first.join(',')}`).toBe(true);
      for (const edge of g.edges.slice(3)) [edge.from, edge.to] = [edge.to, edge.from];
      g.edges.reverse();
      expect(preparedRankLevels(g, nodes)).toEqual(first);
    }
  });

  it('TestPreparedRanksIndependentOfEdgeOrder', () => {
    // Equal-cost assignments on four and five levels; identities stay when slices reorder.
    const { g, nodes } = newDirectedGraph(7, [
      [0, 1],
      [0, 4],
      [0, 5],
      [0, 6],
      [1, 5],
      [2, 3],
      [2, 5],
      [3, 4],
      [5, 6],
    ]);
    const first = preparedRankLevels(g, nodes);
    const original = [...g.edges];
    [4, 2, 7, 6, 1, 3, 0, 5, 8].forEach((source, i) => {
      g.edges[i] = original[source] as Edge;
    });
    g.nodes.reverse();
    for (const n of g.nodes) n.edges.reverse();
    expect(preparedRankLevels(g, nodes)).toEqual(first);
  });
});
