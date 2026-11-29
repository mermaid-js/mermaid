// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy), Copyright 2022 Terrastruct Inc.

// Test helpers for the hierarchy discovery specs: Go's test_helpers_test.go
// (`newHierarchyWithLevels`), `setContainerChildrenForTest` of discovery_test.go and
// `flowRuleGraph`, `appendPairs` and `reverseAuthoredEndpoints` of flow_rules_test.go, from d2
// d2layouts/d2talalayout/internal/hierarchy (d2 411e9ce52).

import { NO_ARROWHEAD, TRIANGLE_ARROWHEAD } from '../../layoutgraph/edge-style.ts';
import type { Edge } from '../../layoutgraph/edge.ts';
import { addNode } from '../../layoutgraph/graph-validation.ts';
import { connect, newGraph } from '../../layoutgraph/graph.ts';
import type { Graph } from '../../layoutgraph/graph.ts';
import { newHierarchy } from '../../layoutgraph/hierarchy.ts';
import type { Hierarchy } from '../../layoutgraph/hierarchy.ts';
import { entityId } from '../../layoutgraph/id.ts';
import { newNode } from '../../layoutgraph/node.ts';
import type { Node } from '../../layoutgraph/node.ts';

/** Go's `newHierarchyWithLevels`. */
export function newHierarchyWithLevels(levels: Map<Node, number>): Hierarchy {
  const hierarchy = newHierarchy();
  hierarchy.levels = levels;
  return hierarchy;
}

/** Go's `setContainerChildrenForTest`: `container`'s children become `children`. */
export function setContainerChildrenForTest(
  graph: Graph,
  container: Node | undefined,
  children: Node[]
): void {
  graph.containers.set(container, children);
  if (container !== undefined) container.isContainer = true;
  for (const child of children) child.container = container;
}

/** A directed edge from `from` to `to`, as Go's tests' `connect` closures make it. */
export function connectDirected(g: Graph, from: Node, to: Node): Edge {
  const e = connect(g, from, to);
  e.sourceArrowhead = NO_ARROWHEAD;
  e.targetArrowhead = TRIANGLE_ARROWHEAD;
  return e;
}

/** Go's `(*Graph).Disconnect` (`layoutgraph/node-sequences.ts`). */
export { disconnect } from '../../layoutgraph/node-sequences.ts';

/** `count` nodes with ids 1, 2, … added by `addNode`, as Go's tests make them. */
export function addNodes(g: Graph, count: number, size: number, firstId = 0): Node[] {
  const nodes: Node[] = [];
  for (let i = 0; i < count; i++)
    nodes.push(addNode(g, newNode(entityId(firstId + i), size, size)));
  return nodes;
}

/** Go's `flowRuleGraph`: `count` 100×60 nodes, the edges directed and numbered after them. */
export function flowRuleGraph(count: number, edges: readonly (readonly [number, number])[]): Graph {
  const g = newGraph();
  for (let i = 0; i < count; i++) addNode(g, newNode(entityId(i + 1), 100, 60));
  edges.forEach(([from, to], i) => {
    const e = connectDirected(g, g.nodes[from] as Node, g.nodes[to] as Node);
    e.id = entityId(count + i + 1);
  });
  return g;
}

/** Go's `appendPairs`. */
export function appendPairs(
  base: readonly (readonly [number, number])[],
  ...pairs: (readonly [number, number])[]
): (readonly [number, number])[] {
  return [...base, ...pairs];
}

/** Go's `reverseAuthoredEndpoints`: every edge declared the other way with its arrow at the source. */
export function reverseAuthoredEndpoints(g: Graph): void {
  for (const e of g.edges) {
    [e.from, e.to] = [e.to, e.from];
    e.sourceArrowhead = TRIANGLE_ARROWHEAD;
    e.targetArrowhead = NO_ARROWHEAD;
  }
}
