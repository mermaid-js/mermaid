// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/placement_test.go),
// Copyright 2022 Terrastruct Inc.

// Test helpers for the hierarchy placement specs: the graphs of d2
// d2layouts/d2talalayout/internal/hierarchy/placement_test.go (d2 411e9ce52), with
// `declareRootContainment` and `groupNodesByLevel`.

import { NO_ARROWHEAD, TRIANGLE_ARROWHEAD } from '../../layoutgraph/edge-style.ts';
import type { Edge } from '../../layoutgraph/edge.ts';
import { addNode } from '../../layoutgraph/graph-validation.ts';
import { addNodeToContainer, connect, newGraph } from '../../layoutgraph/graph.ts';
import type { Graph } from '../../layoutgraph/graph.ts';
import type { Hierarchy } from '../../layoutgraph/hierarchy.ts';
import { newNode, setNodeNumColumns, setShape } from '../../layoutgraph/node.ts';
import type { Node } from '../../layoutgraph/node.ts';

/** Go's `declareRootContainment`: every node at the top level. */
export function declareRootContainment(graph: Graph): void {
  for (const node of graph.nodes) addNodeToContainer(graph, undefined, node);
}

/** Go's `groupNodesByLevel`. */
export function groupNodesByLevel(
  nodes: readonly Node[],
  hierarchy: Hierarchy
): Map<number, Node[]> {
  const byLevel = new Map<number, Node[]>();
  for (const node of nodes) {
    const level = hierarchy.levels.get(node) ?? 0;
    byLevel.set(level, [...(byLevel.get(level) ?? []), node]);
  }
  return byLevel;
}

/** An edge with a triangle at its target, as Go's tests set `TargetArrowhead`. */
export function connectForward(g: Graph, from: Node, to: Node): Edge {
  const e = connect(g, from, to);
  e.targetArrowhead = TRIANGLE_ARROWHEAD;
  return e;
}

/** Sets an edge's arrowheads, `true` being a triangle. */
export function setArrows(e: Edge, source: boolean, target: boolean): void {
  e.sourceArrowhead = source ? TRIANGLE_ARROWHEAD : NO_ARROWHEAD;
  e.targetArrowhead = target ? TRIANGLE_ARROWHEAD : NO_ARROWHEAD;
}

/** Go's five-node graph of TestPlaceNodesInHierarchy; with `extra`, also n1→n5. */
export function fiveNodeGraph(extra: boolean): { g: Graph; nodes: Node[] } {
  const g = newGraph();
  const sizes = [
    [89, 100],
    [43, 87],
    [91, 67],
    [101, 101],
    [54, 43],
  ] as const;
  const nodes = sizes.map(([w, h], i) => addNode(g, newNode(i + 1, w, h)));
  const [n1, n2, n3, n4, n5] = nodes as [Node, Node, Node, Node, Node];
  connectForward(g, n1, n2);
  connectForward(g, n2, n3);
  connectForward(g, n1, n4);
  connectForward(g, n2, n5);
  if (extra) connectForward(g, n1, n5);
  return { g, nodes };
}

/** A table node with `columns` columns. */
export function addTable(g: Graph, id: number, size: number, columns: number): Node {
  const node = addNode(g, newNode(id, size, size));
  setShape(node, 'Table');
  setNodeNumColumns(node, columns);
  return node;
}
