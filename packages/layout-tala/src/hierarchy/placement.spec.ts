// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/placement_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/placement_test.go (d2 411e9ce52), the
// tests of placement and of the placement nodes. The tests of connection, grouping, sources,
// sinks, ranks and table columns are in placement-nodes.spec.ts.
import { describe, expect, it } from 'vitest';
import { GoRand } from '../go-rand/index.ts';
import { computeCellSize } from '../layoutgraph/graph-cell-size.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import { newHierarchy } from '../layoutgraph/hierarchy.ts';
import { entityId } from '../layoutgraph/id.ts';
import { labelledNodesBoundingBox } from '../layoutgraph/node-fit.ts';
import { center } from '../layoutgraph/node-geometry.ts';
import { hierarchyLevel } from '../layoutgraph/node-routing.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { initializeRanks } from './crossing.ts';
import { assign } from './discovery.ts';
import { candidates } from './eligibility.ts';
import {
  breakLongConnections,
  connectPlacementNodes,
  createPlacementNodes,
  groupPlacementNodesByLevel,
} from './placement-levels.ts';
import { PARENT_SPACING } from './placement-node.ts';
import { placeNodesInHierarchy } from './placement.ts';
import {
  addTable,
  declareRootContainment,
  fiveNodeGraph,
  groupNodesByLevel,
} from './testing/placement-graphs.ts';

function topLeftY(node: Node): number {
  return node.topLeft?.y ?? Number.NaN;
}

describe('placement_test.go', () => {
  it('TestPlaceNodesInHierarchy', () => {
    const { g, nodes } = fiveNodeGraph(false);
    computeCellSize(g);
    const ctx = newRunContext('test');
    declareRootContainment(g);
    assign(ctx, g, undefined, candidates(g));
    expect(nodes.map(hierarchyLevel)).toEqual([0, 1, 2, 1, 2]);

    const nodesByLevel = groupNodesByLevel(g.nodes, g.nodes[0]!.hierarchy!);
    placeNodesInHierarchy(
      { random: new GoRand(0), compactSpacing: false, clearLoopRanks: false },
      ctx,
      g
    );
    for (let i = 0; i < nodesByLevel.size; i++) {
      const level = nodesByLevel.get(i)!;
      // ensures that all nodes are at the same Y center
      for (let j = 0; j < level.length - 1; j++) {
        expect(center(level[j]!).y).toBe(center(level[j + 1]!).y);
      }
      // check vertical distance
      if (i < nodesByLevel.size - 1) {
        const br = labelledNodesBoundingBox(level, true)!.br;
        for (const next of nodesByLevel.get(i + 1)!) {
          expect(PARENT_SPACING).toBeGreaterThanOrEqual(topLeftY(next) - br.y);
        }
      }
    }
    for (let i = 0; i < nodesByLevel.size - 1; i++) {
      // the next level is below
      expect(topLeftY(nodesByLevel.get(i + 1)![0]!)).toBeGreaterThan(
        topLeftY(nodesByLevel.get(i)![0]!)
      );
    }
  });

  it('TestCreatePlacementNodes', () => {
    const { g } = fiveNodeGraph(true);
    declareRootContainment(g);
    assign(newRunContext('test'), g, undefined, candidates(g));
    const placementNodes = createPlacementNodes(g, g.nodes, undefined);
    connectPlacementNodes(g, placementNodes);
    expect(placementNodes).toHaveLength(5);
    for (const pn of placementNodes) {
      if (pn.graphNode !== undefined) expect(pn.level).toBe(hierarchyLevel(pn.graphNode));
      expect(pn.level).toBeGreaterThanOrEqual(0);
      expect(pn.level).toBeLessThanOrEqual(2);
      expect(pn.optimizeChildrenCrossings).toBe(true);
      if (pn.level !== 0) {
        expect(pn.aboves.size).toBeGreaterThan(0);
        for (const above of pn.aboves) expect(pn.level).toBeGreaterThan(above.level);
      } else {
        expect(pn.aboves.size).toBe(0);
      }
      if (pn.level !== 2) {
        for (const below of pn.belows) expect(below.level).toBeGreaterThan(pn.level);
      } else {
        expect(pn.belows.size).toBe(0);
      }
    }
  });

  it('TestCreatePlacementNodesForTables', () => {
    const g = newGraph();
    const n1 = addTable(g, 1, 100, 3);
    const n2 = addTable(g, 2, 100, 2);
    const hierarchy = newHierarchy();
    hierarchy.levels.set(n1, 0);
    hierarchy.levels.set(n2, 1);
    n1.hierarchy = hierarchy;
    n2.hierarchy = hierarchy;
    const placementNodes = createPlacementNodes(g, g.nodes, undefined);
    expect(placementNodes).toHaveLength(2);
    for (const [index, count] of [
      [0, 3],
      [1, 2],
    ] as const) {
      const pn = placementNodes[index]!;
      expect(pn.children).toHaveLength(count);
      expect(pn.optimizeChildrenCrossings).toBe(false);
      expect(pn.isContainer).toBe(false);
      for (const child of pn.children) {
        expect(child.graphNode).toBeUndefined();
        expect(child.isChainningConnection).toBe(false);
        expect(child.isDummy).toBe(true);
      }
    }
  });

  it('TestCreatePlacementNodesContainers', () => {
    const g = newGraph();
    const [a, b, c] = [1, 2, 3].map((id) => addNode(g, newNode(id, 50, 50))) as [Node, Node, Node];
    g.containers = new Map<Node | undefined, Node[]>([
      [undefined, [a]],
      [a, [b]],
      [b, [c]],
    ]);
    const hierarchy = newHierarchy();
    for (const n of [a, b, c]) {
      hierarchy.levels.set(n, 0);
      n.hierarchy = hierarchy;
    }
    const pns = createPlacementNodes(g, g.containers.get(undefined)!, undefined);
    expect(pns).toHaveLength(1);
    const pnA = pns[0]!;
    const pnB = pnA.children[0]!;
    const pnC = pnB.children[0]!;
    expect(pnA.graphNode).toBe(a);
    expect(pnA.children).toHaveLength(1);
    expect(pnA.isContainer).toBe(true);
    expect(pnB.graphNode).toBe(b);
    expect(pnB.container).toBe(pnA);
    expect(pnB.children).toHaveLength(1);
    expect(pnB.isContainer).toBe(true);
    expect(pnC.graphNode).toBe(c);
    expect(pnC.container).toBe(pnB);
    expect(pnC.children).toHaveLength(0);
    expect(pnC.isContainer).toBe(false);
  });

  it('TestBreakLongConnections', () => {
    const g = newGraph();
    const a = addNode(g, newNode(1, 50, 50));
    const b = addNode(g, newNode(2, 50, 50));
    connect(g, b, a);
    const hierarchy = newHierarchy();
    hierarchy.levels.set(a, 0);
    hierarchy.levels.set(b, 3);
    a.hierarchy = hierarchy;
    b.hierarchy = hierarchy;
    const pns = createPlacementNodes(g, g.nodes, undefined);
    connectPlacementNodes(g, pns);
    const byLevel = groupPlacementNodesByLevel(pns);
    initializeRanks(byLevel);
    const dummies = breakLongConnections(pns, byLevel);
    expect(pns).toHaveLength(2);
    expect(dummies).toHaveLength(2);
    const [pna, pnb] = pns as [(typeof pns)[0], (typeof pns)[0]];
    const [dummy1, dummy2] = dummies as [(typeof pns)[0], (typeof pns)[0]];
    expect(pna.graphNode).toBe(a);
    expect(pna.isDummy).toBe(false);
    expect(pnb.graphNode).toBe(b);
    expect(pnb.isDummy).toBe(false);
    expect(dummy1.isDummy).toBe(true);
    expect(dummy2.isDummy).toBe(true);
    expect(dummy1.graphNode?.id).toBe(entityId(-1));
    expect(dummy2.graphNode?.id).toBe(entityId(-2));
    expect([pna.aboves.size, pna.belows.size]).toEqual([0, 1]);
    expect([dummy1.aboves.size, dummy1.belows.size]).toEqual([1, 1]);
    expect([dummy2.aboves.size, dummy2.belows.size]).toEqual([1, 1]);
    expect([pnb.aboves.size, pnb.belows.size]).toEqual([1, 0]);
    expect(pna.belows.has(dummy1)).toBe(true);
    expect(dummy1.aboves.has(pna)).toBe(true);
    expect(dummy1.belows.has(dummy2)).toBe(true);
    expect(dummy2.aboves.has(dummy1)).toBe(true);
    expect(dummy2.belows.has(pnb)).toBe(true);
    expect(pnb.aboves.has(dummy2)).toBe(true);
    expect(dummy1.isChainningConnection).toBe(true);
  });
});
