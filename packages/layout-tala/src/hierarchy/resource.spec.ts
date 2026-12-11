// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/resource_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/resource_test.go (d2 411e9ce52).
// Not ported, as the port has no context: TestRankDAGCanceledBeforeValidation,
// TestRankDAGCanceledDuringValidation and TestDAGPreparationAndBrandesKopfMidLoopCancellation.

import { describe, expect, it } from 'vitest';
import { TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { addNodeUnchecked, connect, newGraph } from '../layoutgraph/graph.ts';
import { setHierarchyRankWeight } from '../layoutgraph/hierarchy-access.ts';
import { entityId } from '../layoutgraph/id.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { OptimizationResourceLimitError } from '../limits/optimization.ts';
import { MAX_ENGINE_NODES } from '../limits/work.ts';
import { rankDAG, rankDAGWithLimit } from './rank.ts';

function nodesOf(count: number): { g: ReturnType<typeof newGraph>; nodes: Node[] } {
  const g = newGraph();
  const nodes: Node[] = [];
  for (let i = 0; i < count; i++) {
    const node = newNode(entityId(i + 1), 10, 10);
    nodes.push(node);
    addNodeUnchecked(g, node);
  }
  return { g, nodes };
}

describe('ranking resources', () => {
  it('TestRankDAGLowLimitIsNonVacuous', () => {
    const { g, nodes } = nodesOf(2);
    connect(g, nodes[0] as Node, nodes[1] as Node).targetArrowhead = TRIANGLE_ARROWHEAD;
    expect(() => rankDAGWithLimit(g, 2)).toThrow(OptimizationResourceLimitError);
  });

  it('TestRankDAGHandlesEmptyAndDisconnectedGraphs', () => {
    const result = rankDAG(newGraph());
    expect(result.levelCount).toBe(0);
    expect(result.nodeToLevel.size).toBe(0);
    const { g: disconnected } = nodesOf(2);
    expect(() => rankDAG(disconnected)).toThrow(/input graph is disconnected/);
  });

  it('TestRankDAGHostileDepthIsIterative', () => {
    const count = MAX_ENGINE_NODES;
    const { g, nodes } = nodesOf(count);
    for (let i = 1; i < count; i++) {
      const edge = connect(g, nodes[i - 1] as Node, nodes[i] as Node);
      edge.targetArrowhead = TRIANGLE_ARROWHEAD;
      edge.id = entityId(i);
    }
    g.nodes.reverse();
    const result = rankDAG(g);
    expect(result.levelCount).toBe(count);
    expect(result.nodeToLevel.get(nodes[0] as Node)).toBe(0);
    expect(result.nodeToLevel.get(nodes[count - 1] as Node)).toBe(count - 1);
  });

  it('TestRankDAGDoesNotHaveATopologyIndependentIterationCap', () => {
    const nodeCount = 250;
    const edgeCount = 1_000;
    const { g, nodes } = nodesOf(nodeCount);
    const link = (from: number, to: number): void => {
      const edge = connect(g, nodes[from] as Node, nodes[to] as Node);
      edge.id = entityId(g.edges.length);
      edge.targetArrowhead = TRIANGLE_ARROWHEAD;
      setHierarchyRankWeight(edge, 1 + (g.edges.length % 97));
    };
    for (let i = 0; i + 1 < nodeCount; i++) link(i, i + 1);
    for (let span = 2; g.edges.length < edgeCount; span++) {
      for (let from = 0; from + span < nodeCount && g.edges.length < edgeCount; from++) {
        link(from, from + span);
      }
    }
    const result = rankDAG(g);
    expect(result.levelCount).toBe(nodeCount);
    for (const edge of g.edges) {
      const span =
        (result.nodeToLevel.get(edge.to) ?? 0) - (result.nodeToLevel.get(edge.from) ?? 0);
      expect(span, `edge ${edge.id}`).toBeGreaterThanOrEqual(1);
    }
  });
});
