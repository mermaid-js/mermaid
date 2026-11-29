// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/sifting_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/sifting_test.go (d2 411e9ce52).
import { describe, expect, it } from 'vitest';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import { newHierarchy } from '../layoutgraph/hierarchy.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import {
  addLengths,
  countCrossings,
  crossLevelSegments,
  initializeRanks,
  levelNodes,
  minimizeHierarchyCrossings,
  newCrossingScratch,
} from './crossing.ts';
import type { ByLevel } from './crossing.ts';
import {
  connectPlacementNodes,
  createPlacementNodes,
  groupPlacementNodesByLevel,
} from './placement-levels.ts';
import {
  buildNodeToSiblings,
  globalSifting,
  nodesInDescendingDegreeOrder,
  sifting,
} from './sifting.ts';
import { flowRuleGraph, newHierarchyWithLevels } from './testing/discovery-graphs.ts';

/** Go's `crossingComparisonPrecision`. */
const CROSSING_COMPARISON_PRECISION = 0.0001;

/** Go's `newSiftingTestGraph`: a→f, b→e, c→d, three crossings. */
function newSiftingTestGraph(): ByLevel {
  const g = newGraph();
  const nodes = [1, 2, 3, 4, 5, 6].map((id) => addNode(g, newNode(id, 10, 10)));
  const [a, b, c, d, e, f] = nodes as [Node, Node, Node, Node, Node, Node];
  connect(g, a, f);
  connect(g, b, e);
  connect(g, c, d);
  const hierarchy = newHierarchyWithLevels(
    new Map([
      [a, 0],
      [b, 0],
      [c, 0],
      [d, 1],
      [e, 1],
      [f, 1],
    ])
  );
  for (const node of hierarchy.levels.keys()) node.hierarchy = hierarchy;
  const pns = createPlacementNodes(g, g.nodes, undefined);
  connectPlacementNodes(g, pns);
  const byLevel = groupPlacementNodesByLevel(pns);
  initializeRanks(byLevel);
  return byLevel;
}

describe('sifting_test.go', () => {
  it('TestSiftingDoesNotIncreaseCrossings', () => {
    for (const improveIfEqual of [false, true]) {
      const byLevel = newSiftingTestGraph();
      const queue = nodesInDescendingDegreeOrder(byLevel);
      const nodeToSiblings = buildNodeToSiblings(queue, byLevel);
      let sawCrossing = false;
      const scratch = newCrossingScratch();
      for (const node of queue) {
        const siblings = nodeToSiblings.get(node)!;
        const before = countCrossings(scratch, crossLevelSegments(siblings, true, true));
        sawCrossing = sawCrossing || before > 0;
        sifting(node, siblings, byLevel, improveIfEqual, scratch);
        const after = countCrossings(scratch, crossLevelSegments(siblings, true, true));
        expect(after).toBeLessThanOrEqual(before);
      }
      expect(sawCrossing).toBe(true);
    }
  });

  it('TestSiftingRetainsShorterOrderAtEqualCrossings', () => {
    const graph = flowRuleGraph(7, [
      [0, 2],
      [0, 3],
      [0, 4],
      [1, 2],
      [1, 4],
      [2, 6],
      [3, 5],
      [3, 6],
      [4, 5],
    ]);
    const levels = [0, 0, 1, 1, 1, 2, 2];
    const h = newHierarchy();
    graph.nodes.forEach((node, i) => {
      node.hierarchy = h;
      h.levels.set(node, levels[i]!);
    });
    const pns = createPlacementNodes(graph, graph.nodes, undefined);
    connectPlacementNodes(graph, pns);
    const rows = groupPlacementNodesByLevel(pns);
    initializeRanks(rows);
    minimizeHierarchyCrossings(rows);
    const scratch = newCrossingScratch();
    const score = (): { crossings: number; length: number } => {
      let crossings = 0;
      let length = 0;
      for (let level = 0; level < rows.size - 1; level++) {
        const segments = crossLevelSegments(levelNodes(rows, level), false, true);
        crossings += countCrossings(scratch, segments);
        length += addLengths(segments);
      }
      return { crossings, length };
    };
    const before = score();
    globalSifting(rows);
    const after = score();
    expect(before.crossings).toBe(2);
    expect(after.crossings).toBe(before.crossings);
    expect(after.length).toBeLessThanOrEqual(before.length + CROSSING_COMPARISON_PRECISION);
  });
});
