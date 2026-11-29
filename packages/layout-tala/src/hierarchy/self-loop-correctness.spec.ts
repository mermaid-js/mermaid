// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/self_loop_correctness_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/self_loop_correctness_test.go
// (d2 411e9ce52).
import { describe, expect, it } from 'vitest';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { addNewNodeToContainer, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { countEdgeDirection } from './discovery-checks.ts';
import { assign } from './discovery.ts';
import { candidates, isEligibleContainer } from './eligibility.ts';
import { degree, newPlacementNode } from './placement-node.ts';
import { newHierarchyWithLevels } from './testing/discovery-graphs.ts';
import { connectForward } from './testing/placement-graphs.ts';

/** Go's `newAutomaticHierarchyGraph`: one source, three branches of two, one sink. */
function newAutomaticHierarchyGraph(): { g: Graph; nodes: Node[] } {
  const g = newGraph();
  const nodes: Node[] = [];
  for (let i = 0; i < 8; i++) {
    nodes.push(newNode(i + 1, 100, 100));
    addNewNodeToContainer(g, undefined, nodes[i]!);
  }
  for (const [from, to] of [
    [0, 1],
    [0, 2],
    [0, 3],
    [1, 4],
    [2, 5],
    [3, 6],
    [4, 7],
    [5, 7],
    [6, 7],
  ] as const) {
    connectForward(g, nodes[from]!, nodes[to]!);
  }
  return { g, nodes };
}

/** Go's `requireSharedHierarchy`. */
function requireSharedHierarchy(nodes: readonly Node[]): void {
  const hierarchy = nodes[0]!.hierarchy;
  expect(hierarchy).toBeDefined();
  for (const node of nodes) expect(node.hierarchy).toBe(hierarchy);
}

function assignAll(g: Graph): void {
  assign(newRunContext('test'), g, undefined, candidates(g));
}

describe('self_loop_correctness_test.go', () => {
  it('TestHierarchyEdgeDirectionIgnoresSelfLoops', () => {
    const g = newGraph();
    const a = addNode(g, newNode(1, 10, 10));
    const b = addNode(g, newNode(2, 10, 10));
    connectForward(g, a, b);
    connectForward(g, a, a);
    const hierarchy = newHierarchyWithLevels(
      new Map([
        [a, 0],
        [b, 1],
      ])
    );
    expect(countEdgeDirection(hierarchy, g)).toEqual({ forward: 1, backOrNeutral: 0 });
  });

  it('TestHierarchyPlacementDegreeIgnoresSelfLoops', () => {
    const g = newGraph();
    const a = addNode(g, newNode(1, 10, 10));
    const b = addNode(g, newNode(2, 10, 10));
    connectForward(g, a, b);
    connectForward(g, a, a);
    expect(degree(newPlacementNode(0, a))).toBe(1);
  });

  it('TestHierarchyClassificationIgnoresSourceSelfLoop', () => {
    const { g, nodes } = newAutomaticHierarchyGraph();
    connectForward(g, nodes[0]!, nodes[0]!);
    assignAll(g);
    requireSharedHierarchy(nodes);
  });

  describe('TestAutomaticHierarchyStatisticsIgnoreSelfLoops', () => {
    it('direction ratio', () => {
      const { g, nodes } = newAutomaticHierarchyGraph();
      for (const node of nodes) connectForward(g, node, node);
      assignAll(g);
      requireSharedHierarchy(nodes);
    });

    it('node degree', () => {
      const { g, nodes } = newAutomaticHierarchyGraph();
      for (let i = 0; i < 5; i++) connectForward(g, nodes[1]!, nodes[1]!);
      assignAll(g);
      requireSharedHierarchy(nodes);
    });
  });

  it('TestHierarchicalContainerIgnoresDescendantSelfLoop', () => {
    const { g, nodes } = newAutomaticHierarchyGraph();
    nodes[0]!.height = 40;
    const child = newNode(9, 20, 10);
    addNewNodeToContainer(g, nodes[0], child);
    connectForward(g, child, child);
    expect(isEligibleContainer(g, nodes[0]!)).toBe(true);
    assignAll(g);
    requireSharedHierarchy(nodes);
  });

  describe('TestOneManyOneClassificationIgnoresSelfLoopOrder', () => {
    for (const test of [
      { name: 'middle loop first', loopNode: 1, loopFirst: true },
      { name: 'middle loop last', loopNode: 1, loopFirst: false },
      { name: 'source loop', loopNode: 0, loopFirst: true },
    ]) {
      it(test.name, () => {
        const g = newGraph();
        const nodes: Node[] = [];
        for (let i = 0; i < 5; i++) {
          nodes.push(newNode(i + 1, 100, 100));
          addNewNodeToContainer(g, undefined, nodes[i]!);
        }
        const loop = nodes[test.loopNode]!;
        if (test.loopFirst) connectForward(g, loop, loop);
        for (let middle = 1; middle <= 3; middle++) {
          connectForward(g, nodes[0]!, nodes[middle]!);
          connectForward(g, nodes[middle]!, nodes[4]!);
        }
        if (!test.loopFirst) connectForward(g, loop, loop);
        assignAll(g);
        for (const node of nodes) expect(node.hierarchy).toBeUndefined();
      });
    }
  });
});
