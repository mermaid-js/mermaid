// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/crossing_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/crossing_test.go (d2 411e9ce52).
import { describe, expect, it } from 'vitest';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newHierarchy } from '../layoutgraph/hierarchy.ts';
import { countSegmentCrossings } from '../layoutgraph/segment-crossing.ts';
import { newNode } from '../layoutgraph/node.ts';
import {
  addLengths,
  allDescendants,
  bestIndexBySwappingNeighbors,
  countCrossings,
  crossLevelSegments,
  initializeRanks,
  levelNodes,
  minimizeHierarchyCrossings,
  newCrossingScratch,
  sortLevelNodesByAdacencyPosition,
} from './crossing.ts';
import type { ByLevel } from './crossing.ts';
import { connectPlacementNode, newPlacementNode } from './placement-node.ts';
import type { PlacementNode } from './placement-node.ts';
import {
  connectPlacementNodes,
  createPlacementNodes,
  groupPlacementNodesByLevel,
} from './placement-levels.ts';

/**
 * Go's fixture of TestBestSwap and TestMinimizeCrossings:
 * a, b, c on level 0; d, e, f on level 1; a→d, a→e, a→f, b→d, c→d.
 */
function swapFixture(): { g: Graph; byLevel: ByLevel } {
  const g = newGraph();
  const [a, b, c, d, e, f] = [1, 2, 3, 4, 5, 6].map((id) => addNode(g, newNode(id, 100, 100)));
  connect(g, a!, d!);
  connect(g, a!, e!);
  connect(g, a!, f!);
  connect(g, b!, d!);
  connect(g, c!, d!);
  const hierarchy = newHierarchy();
  for (const [node, level] of [a, b, c, d, e, f].entries()) {
    hierarchy.levels.set(level!, node < 3 ? 0 : 1);
  }
  for (const n of g.nodes) n.hierarchy = hierarchy;
  const pns = createPlacementNodes(g, g.nodes, undefined);
  connectPlacementNodes(g, pns);
  const byLevel = groupPlacementNodesByLevel(pns);
  initializeRanks(byLevel);
  return { g, byLevel };
}

describe('crossing_test.go', () => {
  it('TestCountLevelCrossings', () => {
    const scratch = newCrossingScratch();
    const byLevel: ByLevel = new Map([
      [
        0,
        [
          newPlacementNode(0, undefined),
          newPlacementNode(0, undefined),
          newPlacementNode(0, undefined),
        ],
      ],
      [1, [newPlacementNode(1, undefined), newPlacementNode(1, undefined)]],
    ]);
    for (let level = 0; level < byLevel.size; level++) {
      levelNodes(byLevel, level).forEach((pn, i) => {
        pn.rank = i;
      });
    }
    const l0 = levelNodes(byLevel, 0);
    const l1 = levelNodes(byLevel, 1);
    connectPlacementNode(l1[0]!, l0[0]!);
    connectPlacementNode(l1[0]!, l0[2]!);
    connectPlacementNode(l1[1]!, l0[0]!);
    connectPlacementNode(l1[1]!, l0[1]!);

    // crossings between level 0-1 from top-down
    expect(countCrossings(scratch, crossLevelSegments(l1, true, false))).toBe(2);
    // crossings between level 1-0 from bottom-up
    expect(countCrossings(scratch, crossLevelSegments(l0, false, true))).toBe(2);
  });

  it('TestCountRankCrossingsMatchesGeometry', () => {
    const levels: PlacementNode[][] = [[], [], []];
    for (const [level, list] of levels.entries()) {
      for (let rank = 0; rank < 24; rank++) {
        const node = newPlacementNode(level, undefined);
        node.rank = rank;
        list.push(node);
      }
    }
    levels[1]!.forEach((node, rank) => {
      for (let offset = 0; offset < 5; offset++) {
        connectPlacementNode(node, levels[0]![(rank * 7 + offset) % 24]!);
        connectPlacementNode(levels[2]![(rank * 11 + offset) % 24]!, node);
      }
    });
    const scratch = newCrossingScratch();
    for (const [aboves, belows] of [
      [true, true],
      [false, true],
      [true, false],
    ] as const) {
      const segments = crossLevelSegments(levels[1]!, aboves, belows);
      expect(countCrossings(scratch, segments)).toBe(countSegmentCrossings(segments));
    }
  });

  it('TestBestSwap', () => {
    const scratch = newCrossingScratch();
    const { byLevel } = swapFixture();
    const l0 = levelNodes(byLevel, 0);
    const segments = crossLevelSegments(l0, true, true);
    const crossings = countCrossings(scratch, segments);
    const length = addLengths(segments);
    const best = bestIndexBySwappingNeighbors(l0, 0, byLevel, scratch);
    expect(best.crossings).toBeLessThan(crossings);
    expect(best.length).toBeLessThan(length);
    expect(best.index).toBe(2);
  });

  it('TestMinimizeCrossings', () => {
    const scratch = newCrossingScratch();
    const { byLevel } = swapFixture();
    minimizeHierarchyCrossings(byLevel);
    expect(countCrossings(scratch, crossLevelSegments(levelNodes(byLevel, 0), true, true))).toBe(0);
    expect(countCrossings(scratch, crossLevelSegments(levelNodes(byLevel, 1), true, true))).toBe(0);
  });

  it('TestAllDescendants', () => {
    const pn1 = newPlacementNode(0, newNode(1, 100, 100));
    const pn1C = newPlacementNode(0, newNode(2, 100, 100));
    pn1.children.push(pn1C);
    pn1.optimizeChildrenCrossings = true;
    const pn2 = newPlacementNode(0, newNode(2, 100, 100));
    const pn2C = newPlacementNode(0, newNode(2, 100, 100));
    pn2.children.push(pn2C);
    pn2.optimizeChildrenCrossings = false;
    const nodes = [pn1, pn2];
    let all = allDescendants(nodes, false);
    expect(all).toHaveLength(4);
    expect(all).toEqual([pn1, pn2, pn1C, pn2C]);
    expect(all[2]).toBe(pn1C);
    // for optimization, exclude children that shouldn't be optimized
    all = allDescendants(nodes, true);
    expect(all).toHaveLength(3);
    expect(all[0]).toBe(pn1);
    expect(all[1]).toBe(pn2);
    expect(all[2]).toBe(pn1C);
  });

  it('TestSortLevelNodesByAdjacencyPositionPreservesTies', () => {
    const left = newPlacementNode(0, undefined);
    left.rank = 0;
    const middle = newPlacementNode(0, undefined);
    middle.rank = 1;
    const right = newPlacementNode(0, undefined);
    right.rank = 2;
    const firstEqual = newPlacementNode(1, undefined);
    connectPlacementNode(firstEqual, left);
    connectPlacementNode(firstEqual, right);
    const secondEqual = newPlacementNode(1, undefined);
    connectPlacementNode(secondEqual, middle);
    const noConnections = newPlacementNode(1, undefined);
    const nodes = [firstEqual, noConnections, secondEqual];
    sortLevelNodesByAdacencyPosition(nodes, true);
    expect(nodes[0]).toBe(noConnections);
    expect(nodes[1]).toBe(firstEqual);
    expect(nodes[2]).toBe(secondEqual);
  });
});
