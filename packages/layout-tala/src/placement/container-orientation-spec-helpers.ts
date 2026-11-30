// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/container_orientation_test.go),
// Copyright 2022 Terrastruct Inc.

// Test helpers of container-orientation.spec.ts and container-orientation-area-budget.spec.ts,
// from d2 d2layouts/d2talalayout/internal/placement/container_orientation_test.go and
// cluster_optimization_test.go (d2 411e9ce52): `newContainerOrientationFixture`,
// `newClusterContainerOrientationFixture`, the node-state capture and
// `abductClusterEdgesForOptimizationFixture`. Go's `grouping.AddCluster` is `addCluster` here:
// the port has no grouping stage yet. Go validates each fixture with `layoutgraph.Validate`,
// which #1479 ports.
import type { Box } from '../geo/box.ts';
import { Orientation } from '../geo/orientation.ts';
import { copyPoint, newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import {
  resizeCluster,
  syncClusterGeometry,
  UNMETERED_GROUP_GEOMETRY,
} from '../layoutgraph/cluster-geometry.ts';
import { COLUMN, ROW } from '../layoutgraph/cluster.ts';
import type { Cluster, EdgeAbduction } from '../layoutgraph/cluster.ts';
import { TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { reconnect } from '../layoutgraph/edge.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { replaceEdgesUnchecked } from '../layoutgraph/hierarchy-access.ts';
import { containerPadding } from '../layoutgraph/node-fit.ts';
import { fitToGraph } from '../layoutgraph/node-fit-placement.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { orientSourceInterior } from './container-orientation.ts';

export interface ContainerOrientationFixture {
  graph: Graph;
  root: Node;
  nodes: Node[];
}

/**
 * Go's `newContainerOrientationFixture`: a source container holding a chain of nodes, with
 * three boundary edges to outside nodes. The interior graph shares the container maps and the
 * boundary edges, but holds only the local nodes and their internal edges.
 */
export function newContainerOrientationFixture(
  direction: Orientation,
  positions: readonly Point[],
  reverse: boolean
): ContainerOrientationFixture {
  const g = newGraph();
  const root = newNode(1, 30000, 30000);
  root.topLeft = newPoint(0, 0);
  root.isContainer = true;
  addNewNodeToContainer(g, undefined, root);
  g.directions.set(undefined, direction);
  const nodes: Node[] = [];
  positions.forEach((p, i) => {
    const n = newNode(i + 2, 100, 60);
    n.topLeft = copyPoint(p);
    addNewNodeToContainer(g, root, n);
    nodes.push(n);
  });
  for (let i = 1; i < nodes.length; i++) {
    const e = connect(g, nodes[i - 1] as Node, nodes[i] as Node);
    if (reverse) e.sourceArrowhead = TRIANGLE_ARROWHEAD;
    else e.targetArrowhead = TRIANGLE_ARROWHEAD;
  }
  const internal = [...g.edges];
  for (let i = 0; i < 3; i++) {
    const n = newNode(100 + i, 100, 60);
    n.topLeft = newPoint(40000 + i * 200, 40000);
    addNewNodeToContainer(g, undefined, n);
    connect(g, root, n).targetArrowhead = TRIANGLE_ARROWHEAD;
  }
  // Go assigns the slice; a copy keeps later appends to the graph out of `nodes`.
  g.nodes = [...nodes];
  g.edges = internal;
  g.cellSize = 100;
  return { graph: g, root, nodes };
}

/** Go's `grouping.AddCluster`. */
export function addCluster(graph: Graph, cluster: Cluster): void {
  addNewNodeToContainer(graph, cluster.container, cluster.vessel);
  for (const node of cluster.nodes) node.cluster = cluster;
  const children = graph.containers.get(cluster.container) ?? [];
  graph.containers.set(
    cluster.container,
    children.filter((child) => child.cluster !== cluster)
  );
  for (const node of cluster.nodes) {
    graph.nodes = graph.nodes.filter((n) => n !== node);
    node.container = undefined;
  }
  graph.clusters.set(cluster.vessel, cluster);
}

/** Go's `abductClusterEdgesForOptimizationFixture` (cluster_optimization_test.go). */
export function abductClusterEdges(cluster: Cluster): void {
  const abductions: EdgeAbduction[] = [];
  for (const edge of (cluster.graph as Graph).edges) {
    if (edge.from.cluster === cluster) {
      abductions.push({
        edge,
        originallyFrom: edge.from,
        originallyTo: undefined,
        currentFrom: cluster.vessel,
        currentTo: edge.to,
      });
      reconnect(edge, cluster.vessel, false);
    }
    if (edge.to.cluster === cluster) {
      abductions.push({
        edge,
        originallyFrom: undefined,
        originallyTo: edge.to,
        currentFrom: edge.from,
        currentTo: cluster.vessel,
      });
      reconnect(edge, cluster.vessel, true);
    }
  }
  cluster.edgeAbductions = abductions;
}

/**
 * Go's `newClusterContainerOrientationFixture`: two nodes in a column, each joined to a member
 * of a column cluster of two `width`-wide members.
 */
export function newClusterContainerOrientationFixture(width: number): {
  fixture: ContainerOrientationFixture;
  cluster: Cluster;
} {
  const fixture = newContainerOrientationFixture(
    Orientation.Bottom,
    [
      { x: 0, y: 0 },
      { x: 0, y: 500 },
      { x: 1000, y: 0 },
      { x: 1000, y: 100 },
    ],
    false
  );
  const { graph, nodes } = fixture;
  replaceEdgesUnchecked(graph, []);
  for (let i = 0; i < 2; i++) {
    connect(graph, nodes[i] as Node, nodes[i + 2] as Node).targetArrowhead = TRIANGLE_ARROWHEAD;
    (nodes[i + 2] as Node).width = width;
    (nodes[i + 2] as Node).height = 40;
  }
  const vessel = newNode(50, width, 100);
  vessel.topLeft = newPoint(1000, 0);
  vessel.isClusterVessel = true;
  const cluster: Cluster = {
    nodes: nodes.slice(2),
    vessel,
    graph,
    container: fixture.root,
    arrangement: COLUMN,
    desiredArrangement: COLUMN,
    padding: 20,
    edgeAbductions: [],
    fixedSize: false,
  };
  addCluster(graph, cluster);
  resizeCluster(cluster, vessel, UNMETERED_GROUP_GEOMETRY);
  syncClusterGeometry(cluster);
  abductClusterEdges(cluster);
  nodes.push(vessel);
  return { fixture, cluster };
}

export interface NodeState {
  node: Node;
  pointer: Point | undefined;
  point: Point;
  width: number;
  height: number;
}

/** Go's `captureContainerOrientationNodes` of the fixture's nodes and root. */
export function captureNodes(f: ContainerOrientationFixture): NodeState[] {
  return [...f.nodes, f.root].map((node) => ({
    node,
    pointer: node.topLeft,
    point: { ...(node.topLeft as Point) },
    width: node.width,
    height: node.height,
  }));
}

/**
 * Go's `assertContainerOrientationNodesRestored`: the nodes whose position object, position or
 * size changed, by id (empty when all are restored).
 */
export function unrestoredNodes(states: readonly NodeState[]): (number | bigint)[] {
  const changed: (number | bigint)[] = [];
  for (const state of states) {
    const { node } = state;
    if (
      node.topLeft !== state.pointer ||
      node.topLeft?.x !== state.point.x ||
      node.topLeft.y !== state.point.y ||
      node.width !== state.width ||
      node.height !== state.height
    ) {
      changed.push(node.id);
    }
  }
  return changed;
}

/**
 * Go's `observeContainerClusterTurn` without its cancellation: Go polls the context while it
 * works; here every write of the cluster's arrangement or its vessel's width is watched. It
 * records whether the cluster turned to a row, and the widest vessel of a row.
 */
export interface ClusterTurnObserver {
  observed: boolean;
  maximumWidth: number;
}

export function observeClusterTurn(cluster: Cluster): ClusterTurnObserver {
  const observer: ClusterTurnObserver = { observed: false, maximumWidth: 0 };
  const check = (): void => {
    if (arrangement !== ROW) return;
    observer.observed = true;
    observer.maximumWidth = Math.max(observer.maximumWidth, width);
  };
  let arrangement = cluster.arrangement;
  let width = cluster.vessel.width;
  Object.defineProperty(cluster, 'arrangement', {
    enumerable: true,
    get: () => arrangement,
    set: (value: string) => {
      arrangement = value;
      check();
    },
  });
  Object.defineProperty(cluster.vessel, 'width', {
    enumerable: true,
    get: () => width,
    set: (value: number) => {
      width = value;
      check();
    },
  });
  return observer;
}

/** Go's `orientationFootprintSize`: the root fitted around the graph, its size put back. */
export function footprintSize(graph: Graph, root: Node): { width: number; height: number } {
  const old = { width: root.width, height: root.height };
  fitToGraph(root, graph, containerPadding(graph, root, false));
  const size = { width: root.width, height: root.height };
  root.width = old.width;
  root.height = old.height;
  return size;
}

/** `orientSourceInterior` with no obstacles under a fresh context, or `ctx`. */
export function orient(
  f: ContainerOrientationFixture,
  ctx: RunContext = newRunContext('Test'),
  obstacles: readonly Box[] = []
): void {
  orientSourceInterior(ctx, f.graph, f.root, obstacles);
}
