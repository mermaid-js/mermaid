// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/trees), Copyright 2022 Terrastruct Inc.

// Test helpers for the trees specs, from d2 d2layouts/d2talalayout/internal/trees
// (domain_test.go, atomicity_test.go, test_helpers_test.go at d2 411e9ce52): the graphs
// `createDirectedTreeGraph` and the others, `makeNode`, `mustExtractTrees`,
// `mustBuildPlacementTrees`, `addTreePreprocessNode`, `addTreePreprocessEdge`,
// `treePreprocessReconnectGraph`, `manyBranchingPlacementTreesGraph` and
// `captureReconnectTreeState` with its `assertRestored`.

import { newPoint } from '../../geo/point.ts';
import type { Point } from '../../geo/point.ts';
import { TRIANGLE_ARROWHEAD } from '../../layoutgraph/edge-style.ts';
import type { Edge } from '../../layoutgraph/edge.ts';
import {
  addNodeToContainer,
  addNodeUnchecked,
  connect,
  newGraph,
} from '../../layoutgraph/graph.ts';
import type { Graph } from '../../layoutgraph/graph.ts';
import { newNode } from '../../layoutgraph/node.ts';
import type { Node } from '../../layoutgraph/node.ts';
import type { Tree } from '../../layoutgraph/tree.ts';
import { extractTrees } from '../layout-extract.ts';
import { buildPlacementTrees, treesPreprocess } from '../layout.ts';
import { newWorkGuard } from '../types.ts';

/** Go's `makeNode`. */
export function makeNode(id: number): Node {
  return newNode(id, 100, 100);
}

/** A graph of nodes `0..n-1` in the top-level container, each at `topLefts[i]`. */
function graphOfNodes(topLefts: readonly (readonly [number, number])[]): {
  g: Graph;
  getNode: Map<number, Node>;
  connectDirected: (a: number, b: number) => Edge;
  connectUndirected: (a: number, b: number) => Edge;
} {
  const g = newGraph();
  const getNode = new Map<number, Node>();
  topLefts.forEach(([x, y], i) => {
    const n = makeNode(i);
    addNodeUnchecked(g, n);
    addNodeToContainer(g, undefined, n);
    n.topLeft = newPoint(x, y);
    getNode.set(i, n);
  });
  const node = (i: number): Node => getNode.get(i) as Node;
  const connectUndirected = (a: number, b: number): Edge => connect(g, node(a), node(b));
  const connectDirected = (a: number, b: number): Edge => {
    const e = connectUndirected(a, b);
    e.targetArrowhead = TRIANGLE_ARROWHEAD;
    return e;
  };
  return { g, getNode, connectDirected, connectUndirected };
}

export interface TreeGraph {
  g: Graph;
  getNode: Map<number, Node>;
}

/** Go's `createDirectedTreeGraph`. */
export function createDirectedTreeGraph(): TreeGraph {
  const { g, getNode, connectDirected } = graphOfNodes([
    [200, 0],
    [0, 200],
    [200, 200],
    [100, 400],
    [300, 400],
    [100, 600],
    [300, 600],
  ]);
  for (const [a, b] of [
    [0, 2],
    [2, 0],
    [2, 1],
    [3, 2],
    [5, 3],
    [4, 2],
    [4, 6],
  ] as const) {
    connectDirected(a, b);
  }
  return { g, getNode };
}

/** Go's `createUndirectedTreeGraph`. */
export function createUndirectedTreeGraph(): TreeGraph {
  const { g, getNode, connectUndirected } = graphOfNodes([
    [200, 0],
    [0, 200],
    [200, 200],
    [100, 400],
    [300, 400],
    [100, 600],
    [300, 600],
  ]);
  for (const [a, b] of [
    [0, 2],
    [2, 0],
    [2, 1],
    [3, 2],
    [5, 3],
    [4, 2],
    [4, 6],
  ] as const) {
    connectUndirected(a, b);
  }
  return { g, getNode };
}

/** Go's `createMixedTreeGraph`. */
export function createMixedTreeGraph(): TreeGraph {
  const { g, getNode, connectDirected, connectUndirected } = graphOfNodes([
    [300, 0],
    [500, 0],
    [700, 0],
    [900, 0],
    [300, 200],
    [800, 200],
    [200, 400],
    [400, 400],
    [600, 400],
    [800, 400],
    [1000, 400],
    [0, 600],
    [200, 600],
    [400, 600],
    [900, 600],
    [1100, 600],
  ]);
  const connectBidirectional = (a: number, b: number): void => {
    connectDirected(a, b).sourceArrowhead = TRIANGLE_ARROWHEAD;
  };
  connectBidirectional(0, 1);
  connectBidirectional(1, 2);
  connectBidirectional(2, 3);
  connectBidirectional(0, 4);
  connectBidirectional(4, 5);
  connectBidirectional(5, 4);
  connectDirected(6, 4);
  connectDirected(4, 7);
  connectUndirected(5, 9);
  connectUndirected(9, 10);
  connectDirected(7, 8);
  connectDirected(11, 6);
  connectDirected(12, 6);
  connectDirected(7, 13);
  connectUndirected(10, 14);
  connectUndirected(10, 15);
  return { g, getNode };
}

/** Go's `createDirectedPairGraph`. */
export function createDirectedPairGraph(): TreeGraph {
  const { g, getNode, connectDirected } = graphOfNodes([
    [0, 0],
    [200, 0],
  ]);
  connectDirected(0, 1);
  return { g, getNode };
}

/** Go's `createLineGraph`. */
export function createLineGraph(): TreeGraph {
  const { g, getNode, connectDirected } = graphOfNodes([
    [0, 0],
    [200, 0],
    [400, 0],
  ]);
  connectDirected(0, 1);
  connectDirected(1, 2);
  return { g, getNode };
}

/** Go's `createDirectedGraph1`. */
export function createDirectedGraph1(): TreeGraph {
  const { g, getNode, connectDirected } = graphOfNodes([
    [200, 0],
    [400, 0],
    [0, 200],
    [200, 200],
    [400, 200],
    [600, 200],
  ]);
  for (const [a, b] of [
    [0, 3],
    [1, 4],
    [2, 3],
    [4, 3],
    [5, 4],
  ] as const)
    connectDirected(a, b);
  return { g, getNode };
}

/** Go's `createDirectedGraph2`. */
export function createDirectedGraph2(): TreeGraph {
  const { g, getNode, connectDirected } = graphOfNodes([
    [200, 0],
    [400, 0],
    [0, 200],
    [200, 200],
    [400, 200],
    [600, 200],
  ]);
  for (const [a, b] of [
    [0, 3],
    [1, 4],
    [3, 2],
    [4, 3],
    [5, 4],
  ] as const)
    connectDirected(a, b);
  return { g, getNode };
}

/** Go's `createDirectedGraph3`. */
export function createDirectedGraph3(): TreeGraph {
  const { g, getNode, connectDirected } = graphOfNodes([
    [600, 0],
    [600, 200],
    [0, 400],
    [200, 400],
    [400, 400],
    [600, 400],
    [800, 400],
  ]);
  for (const [a, b] of [
    [0, 1],
    [1, 4],
    [6, 5],
    [5, 4],
    [4, 3],
    [3, 2],
  ] as const) {
    connectDirected(a, b);
  }
  return { g, getNode };
}

/** Go's `mustExtractTrees`, without the topology preflight (#1479). */
export function mustExtractTrees(g: Graph): Map<Node, Tree[]> {
  return extractTrees(g, newWorkGuard('ExtractTrees'));
}

/** Go's `mustBuildPlacementTrees`. */
export function mustBuildPlacementTrees(g: Graph): Tree[] {
  return buildPlacementTrees(g, newWorkGuard('GetPlacementTrees'));
}

/** Go's `addTreePreprocessNode`. */
export function addTreePreprocessNode(g: Graph, id: number): Node {
  const node = newNode(id, 10, 10);
  node.topLeft = newPoint(id * 20, 0);
  addNodeUnchecked(g, node);
  addNodeToContainer(g, undefined, node);
  return node;
}

/** Go's `addTreePreprocessEdge`: an edge with a two point route. */
export function addTreePreprocessEdge(g: Graph, from: Node, to: Node): Edge {
  const edge = connect(g, from, to);
  const f = from.topLeft as Point;
  const t = to.topLeft as Point;
  edge.points = [newPoint(f.x, f.y), newPoint(t.x, t.y)];
  return edge;
}

/**
 * Go's `treePreprocessReconnectGraph`: a core cycle prevents the attached line from being
 * treated as a wholly isolated tree, so its nodes are removed during extraction and reconnected
 * by `putBackNonBranchingTrees`. Go's version also pads the node, edge and container lists and
 * each route with spare capacity, to check that a rollback restores the backing arrays; JS
 * arrays have no capacity, so that part has no counterpart.
 */
export function treePreprocessReconnectGraph(lineLength: number): { g: Graph; leaf: Node } {
  const g = newGraph();
  const core = [1, 2, 3].map((id) => addTreePreprocessNode(g, id)) as [Node, Node, Node];
  addTreePreprocessEdge(g, core[0], core[1]);
  addTreePreprocessEdge(g, core[1], core[2]);
  addTreePreprocessEdge(g, core[2], core[0]);
  let previous = core[0];
  let leaf = previous;
  for (let i = 0; i < lineLength; i++) {
    leaf = addTreePreprocessNode(g, 10 + i);
    addTreePreprocessEdge(g, previous, leaf);
    previous = leaf;
  }
  return { g, leaf };
}

/** Go's `manyBranchingPlacementTreesGraph`: a triangle with `treeCount` branching trees on it. */
export function manyBranchingPlacementTreesGraph(treeCount: number): { g: Graph; firstLeaf: Node } {
  const g = newGraph();
  const core = [1, 2, 3].map((id) => addTreePreprocessNode(g, id)) as [Node, Node, Node];
  addTreePreprocessEdge(g, core[0], core[1]);
  addTreePreprocessEdge(g, core[1], core[2]);
  addTreePreprocessEdge(g, core[2], core[0]);
  let firstLeaf: Node | undefined;
  for (let i = 0; i < treeCount; i++) {
    const rootId = 1000 + 3 * i;
    const root = addTreePreprocessNode(g, rootId);
    const first = addTreePreprocessNode(g, rootId + 1);
    const second = addTreePreprocessNode(g, rootId + 2);
    addTreePreprocessEdge(g, core[0], root);
    addTreePreprocessEdge(g, root, first);
    addTreePreprocessEdge(g, root, second);
    firstLeaf ??= first;
  }
  treesPreprocess(g);
  if (g.nodes.length !== core.length) {
    throw new Error(`tree preprocessing retained ${g.nodes.length} nodes, want ${core.length}`);
  }
  if ((g.trees.get(core[0]) ?? []).length !== treeCount) {
    throw new Error(`tree preprocessing produced the wrong number of roots, want ${treeCount}`);
  }
  return { g, firstLeaf: firstLeaf as Node };
}

/** The graph's own objects, for the state a rollback must give back. */
export interface TreeState {
  /** The map objects themselves: a rollback must keep them (Go compares their pointers). */
  containersMap: Graph['containers'];
  treesMap: Graph['trees'];
  nodeToTreeMap: Graph['nodeToTree'];
  nodeIsContainer: Map<Node, boolean>;
  nodeBoxes: Map<Node, [number, number]>;
  edgeLabels: Map<Edge, { label: Edge['label']; value: string }>;
  labelPercentages: Map<Edge, number>;
  nodes: Node[];
  edges: Edge[];
  containers: Map<Node | undefined, Node[]>;
  trees: Map<Node | undefined, Tree[]>;
  nodeToTree: Map<Node, Tree>;
  nodeEdges: Map<Node, Edge[]>;
  nodeGraphs: Map<Node, Graph | undefined>;
  nodeContainers: Map<Node, Node | undefined>;
  topLefts: Map<Node, Point | undefined>;
  treeChildren: Map<Tree, Tree[]>;
  treeParents: Map<Tree, Tree | undefined>;
  treeOrientations: Map<Tree, number>;
  routes: Map<Edge, Point[]>;
  routeValues: Map<Point, Point>;
}

/** Go's `captureReconnectTreeState`: every list copied, to compare element by element. */
export function captureTreeState(g: Graph): TreeState {
  const nodes = new Set<Node>();
  const edges = new Set<Edge>();
  const trees = new Set<Tree>();
  const addNode = (node: Node | undefined): void => {
    if (node === undefined) return;
    nodes.add(node);
    for (const edge of node.edges) edges.add(edge);
  };
  g.nodes.forEach(addNode);
  for (const [container, children] of g.containers) {
    addNode(container);
    children.forEach(addNode);
  }
  for (const edge of g.edges) edges.add(edge);
  for (const [sentinel, roots] of g.trees) {
    addNode(sentinel);
    const stack = [...roots];
    for (let tree = stack.pop(); tree !== undefined; tree = stack.pop()) {
      if (trees.has(tree)) continue;
      trees.add(tree);
      addNode(tree.node);
      if (tree.sentinelEdge !== undefined) edges.add(tree.sentinelEdge);
      stack.push(...tree.children);
    }
  }
  const state: TreeState = {
    containersMap: g.containers,
    treesMap: g.trees,
    nodeToTreeMap: g.nodeToTree,
    nodeIsContainer: new Map(),
    nodeBoxes: new Map(),
    edgeLabels: new Map(),
    labelPercentages: new Map(),
    nodes: [...g.nodes],
    edges: [...g.edges],
    containers: new Map([...g.containers].map(([k, v]) => [k, [...v]])),
    trees: new Map([...g.trees].map(([k, v]) => [k, [...v]])),
    nodeToTree: new Map(g.nodeToTree),
    nodeEdges: new Map(),
    nodeGraphs: new Map(),
    nodeContainers: new Map(),
    topLefts: new Map(),
    treeChildren: new Map(),
    treeParents: new Map(),
    treeOrientations: new Map(),
    routes: new Map(),
    routeValues: new Map(),
  };
  for (const node of nodes) {
    state.nodeEdges.set(node, [...node.edges]);
    state.nodeGraphs.set(node, node.graph);
    state.nodeContainers.set(node, node.container);
    state.topLefts.set(node, node.topLeft && { ...node.topLeft });
    state.nodeIsContainer.set(node, node.isContainer);
    state.nodeBoxes.set(node, [node.width, node.height]);
  }
  for (const tree of trees) {
    state.treeChildren.set(tree, [...tree.children]);
    state.treeParents.set(tree, tree.parent);
    state.treeOrientations.set(tree, tree.orientation);
  }
  for (const edge of edges) {
    state.routes.set(edge, [...edge.points]);
    state.edgeLabels.set(edge, { label: edge.label, value: JSON.stringify(edge.label) });
    state.labelPercentages.set(edge, edge.labelPercentage);
    for (const point of edge.points) state.routeValues.set(point, { ...point });
  }
  return state;
}

/** Go's `assertRestored`: what differs from the state `state` captured, one line each. */
export function restoreProblems(state: TreeState, g: Graph): string[] {
  const problems: string[] = [];
  graphProblems(state, g, problems);
  for (const [node, list] of state.nodeEdges) {
    sameList(problems, `Node ${String(node.id)} edges`, node.edges, list);
    nodeProblems(state, node, problems);
  }
  for (const [tree, children] of state.treeChildren) {
    sameList(problems, 'Tree.children', tree.children, children);
    if (tree.parent !== state.treeParents.get(tree)) problems.push('a tree parent');
    if (tree.orientation !== state.treeOrientations.get(tree)) problems.push('a tree orientation');
  }
  for (const [edge, route] of state.routes) {
    sameList(problems, 'Edge.points', edge.points, route);
    edgeProblems(state, edge, problems);
  }
  for (const [point, value] of state.routeValues) {
    if (point.x !== value.x || point.y !== value.y) problems.push('a route point value');
  }
  return problems;
}

function sameList<T>(
  problems: string[],
  name: string,
  got: readonly T[],
  want: readonly T[]
): void {
  if (got.length !== want.length || want.some((item, i) => got[i] !== item)) {
    problems.push(`${name} is not the captured list`);
  }
}

/** The graph's own lists and maps: the maps must be the same objects. */
function graphProblems(state: TreeState, g: Graph, problems: string[]): void {
  if (g.containers !== state.containersMap) problems.push('the container map was replaced');
  if (g.trees !== state.treesMap) problems.push('the tree map was replaced');
  if (g.nodeToTree !== state.nodeToTreeMap) problems.push('the node-to-tree map was replaced');
  sameList(problems, 'Graph.nodes', g.nodes, state.nodes);
  sameList(problems, 'Graph.edges', g.edges, state.edges);
  if (g.containers.size !== state.containers.size) problems.push('Graph.containers size');
  for (const [k, v] of state.containers) {
    sameList(problems, 'Graph.containers entry', g.containers.get(k) ?? [], v);
  }
  if (g.trees.size !== state.trees.size) problems.push('Graph.trees size');
  for (const [k, v] of state.trees) {
    sameList(problems, 'Graph.trees entry', g.trees.get(k) ?? [], v);
  }
  if (g.nodeToTree.size !== state.nodeToTree.size) problems.push('Graph.nodeToTree size');
  for (const [k, v] of state.nodeToTree) {
    if (g.nodeToTree.get(k) !== v) problems.push(`nodeToTree entry of node ${String(k.id)}`);
  }
}

function nodeProblems(state: TreeState, node: Node, problems: string[]): void {
  const id = String(node.id);
  if (node.graph !== state.nodeGraphs.get(node)) problems.push(`graph of node ${id}`);
  if (node.container !== state.nodeContainers.get(node)) problems.push(`container of node ${id}`);
  if (node.isContainer !== state.nodeIsContainer.get(node)) {
    problems.push(`container flag of node ${id}`);
  }
  const box = state.nodeBoxes.get(node);
  if (node.width !== box?.[0] || node.height !== box[1]) problems.push(`box of node ${id}`);
  if (JSON.stringify(node.topLeft) !== JSON.stringify(state.topLefts.get(node))) {
    problems.push(`position of node ${id}`);
  }
}

function edgeProblems(state: TreeState, edge: Edge, problems: string[]): void {
  const label = state.edgeLabels.get(edge);
  if (edge.label !== label?.label) problems.push('an edge label object');
  if (JSON.stringify(edge.label) !== label?.value) problems.push('an edge label value');
  if (edge.labelPercentage !== state.labelPercentages.get(edge)) {
    problems.push('an edge label percentage');
  }
}
