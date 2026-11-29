// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placementcost),
// Copyright 2022 Terrastruct Inc.

// Test support for the placement cost specs, ported from d2
// d2layouts/d2talalayout/internal/placementcost/*_test.go (d2 411e9ce52): the graphs the Go
// tests build (`newRandomScoringGraph`, `newLargeEdgeLengthGraph`, `newEdgeLengthRuntimeGraph`,
// `newParallelLabeledEdgeLengthGraph`, `newClusteredSessionGraph`, the container-level crossing
// graph) and the node moves they use.
//
// Go's tests call `grouping.AddClusters`. `addTestClusters` was written before #1467 ported it
// (grouping/add-clusters.ts) and builds the state its specs need by hand: a vessel node, members
// that point at the cluster, and one abduction for each edge that leaves the cluster.

// cspell:ignore intn

import { Orientation } from '../../geo/orientation.ts';
import { newPoint } from '../../geo/point.ts';
import type { Point } from '../../geo/point.ts';
import type { GoRand } from '../../go-rand/index.ts';
import { COLUMN, ROW } from '../../layoutgraph/cluster.ts';
import type { Cluster, EdgeAbduction } from '../../layoutgraph/cluster.ts';
import { TRIANGLE_ARROWHEAD } from '../../layoutgraph/edge-style.ts';
import { computeCellSize } from '../../layoutgraph/graph-cell-size.ts';
import { restoreRoutingCosts } from '../../layoutgraph/graph-costs.ts';
import {
  addNewNodeToContainer,
  addNodeToContainer,
  addNodeUnchecked,
  connect,
  newGraph,
} from '../../layoutgraph/graph.ts';
import type { Graph } from '../../layoutgraph/graph.ts';
import { addNear, newNode } from '../../layoutgraph/node.ts';
import type { Node } from '../../layoutgraph/node.ts';
import type { EdgeLengthOptions } from '../edge-length.ts';

/** A node with a position. */
export function placed(id: number, width: number, height: number, x: number, y: number): Node {
  const node = newNode(id, width, height);
  node.topLeft = newPoint(x, y);
  return node;
}

/** Go's `moveNodeWithChildren`: moves the node and everything below it by (dx, dy). */
export function moveWithChildren(graph: Graph, node: Node, dx: number, dy: number): void {
  if (dx === 0 && dy === 0) return;
  const moved = new Set<Node>();
  const walk = (n: Node): void => {
    if (moved.has(n)) return;
    moved.add(n);
    for (const child of graph.containers.get(n) ?? []) walk(child);
  };
  walk(node);
  for (const n of moved) {
    const topLeft = n.topLeft as Point;
    topLeft.x += dx;
    topLeft.y += dy;
  }
}

function pick<T>(random: GoRand, values: readonly T[]): T | undefined {
  return values.length === 0 ? undefined : values[random.intn(values.length)];
}

/**
 * Go's `grouping.AddClusters`, by hand: groups of two or three container-less nodes become
 * clusters. The vessel stands in for the members, and an edge that leaves the cluster is
 * abducted to the vessel.
 */
export function addTestClusters(graph: Graph, random: GoRand): void {
  const candidates = graph.nodes.filter(
    (n) => !n.isContainer && n.container === undefined && n.cluster === undefined
  );
  let nextId = 10_000;
  for (let start = 0; start + 2 <= candidates.length && graph.clusters.size < 3; start += 4) {
    const members = candidates.slice(start, start + 2 + random.intn(2));
    const first = members[0] as Node;
    const vessel = placed(
      nextId++,
      (first.width < 0 ? 40 : first.width) + 10,
      (first.height < 0 ? 40 : first.height) + 10,
      (first.topLeft as Point).x,
      (first.topLeft as Point).y
    );
    addNodeUnchecked(graph, vessel);
    addNodeToContainer(graph, undefined, vessel);
    vessel.isClusterVessel = true;
    const cluster: Cluster = {
      vessel,
      nodes: members,
      arrangement: random.intn(2) === 0 ? ROW : COLUMN,
      desiredArrangement: ROW,
      graph,
      edgeAbductions: [],
      padding: 0,
      fixedSize: false,
      container: undefined,
    };
    const abductions: EdgeAbduction[] = [];
    for (const member of members) {
      member.cluster = cluster;
      for (const edge of member.edges) {
        const fromIn = members.includes(edge.from);
        const toIn = members.includes(edge.to);
        if (fromIn === toIn) continue;
        abductions.push(
          fromIn
            ? {
                edge,
                originallyFrom: edge.from,
                originallyTo: undefined,
                currentFrom: vessel,
                currentTo: edge.to,
              }
            : {
                edge,
                originallyFrom: undefined,
                originallyTo: edge.to,
                currentFrom: edge.from,
                currentTo: vessel,
              }
        );
      }
    }
    cluster.edgeAbductions = abductions;
    graph.clusters.set(vessel, cluster);
  }
}

/**
 * Go's `newRandomScoringGraph`: nested containers, chords, labels, nears, herd fences and uncle
 * siblings at random positions (some boxes with negative sizes), optionally with active
 * clusters. The random stream is Go's; arrowheads are set from the index, so they take none.
 */
export function newRandomScoringGraph(random: GoRand, clusters: boolean): Graph {
  const g = newGraph();
  let id = 1;
  const containers: Node[] = [];
  const nodes: Node[] = [];
  for (let i = 0; i < 4; i++) {
    const c = newNode(id, 300 + random.intn(400), 200 + random.intn(300));
    id++;
    c.topLeft = newPoint(20 * random.intn(100) - 1000, 20 * random.intn(100) - 1000);
    c.isContainer = true;
    const parent = random.intn(2) === 0 ? pick(random, containers) : undefined;
    addNewNodeToContainer(g, parent, c);
    containers.push(c);
    nodes.push(c);
  }
  const count = 12 + random.intn(20);
  for (let i = 0; i < count; i++) {
    let w = 20 + 20 * random.intn(3);
    const h = 20 + 20 * random.intn(2);
    if (random.intn(15) === 0) w = -w;
    const n = newNode(id, w, h);
    id++;
    n.topLeft = newPoint(20 * random.intn(60) - 600, 20 * random.intn(60) - 600);
    const parent = random.intn(3) === 0 ? pick(random, containers) : undefined;
    addNewNodeToContainer(g, parent, n);
    nodes.push(n);
  }
  for (const node of nodes) {
    const links = 1 + random.intn(3);
    for (let k = 0; k < links; k++) {
      const other = pick(random, nodes) as Node;
      if (other === node) continue;
      const e = connect(g, node, other);
      if (random.intn(4) === 0) {
        e.label = { text: 'label', position: 0, width: 20, height: 8, positionFixed: false };
      }
    }
  }
  g.edges.forEach((e, i) => {
    if (i % 2 === 0) e.targetArrowhead = TRIANGLE_ARROWHEAD;
  });
  const last = nodes.length;
  addNear(nodes[last - 1], nodes[last - 2]);
  (nodes[last - 3] as Node).herdAssignment = {
    oppositeSidePaired: new Set(),
    sameSidePaired: new Set(),
    orientation: Orientation.Left,
    val: -50,
  };
  g.commonUncleSiblings = new Map([
    [nodes[last - 4] as Node, [nodes[last - 4], nodes[last - 5], nodes[last - 6]] as Node[]],
  ]);
  computeCellSize(g);
  if (clusters) addTestClusters(g, random);
  return g;
}

/** Go's `newEdgeLengthRuntimeGraph`: a chain of twelve nodes. */
export function newEdgeLengthRuntimeGraph(): Graph {
  const g = newGraph();
  let previous: Node | undefined;
  for (let i = 0; i < 12; i++) {
    const node = placed(i + 1, 20 + i, 10 + (i % 3), i * 40, (i % 4) * 30);
    addNodeUnchecked(g, node);
    addNodeToContainer(g, undefined, node);
    if (previous !== undefined) connect(g, previous, node);
    previous = node;
  }
  computeCellSize(g);
  return g;
}

/** Go's `newLargeEdgeLengthGraph`: a chain, chords, labels and one container. */
export function newLargeEdgeLengthGraph(): Graph {
  const g = newGraph();
  const container = placed(1000, 400, 300, -600, -500);
  container.isContainer = true;
  addNewNodeToContainer(g, undefined, container);
  const nodes: Node[] = [];
  for (let i = 0; i < 150; i++) {
    const n = placed(
      i + 1,
      20 + (i % 7),
      10 + (i % 3),
      (i % 15) * 60,
      Math.trunc(i / 15) * 45 + (i % 4) * 3
    );
    let parent: Node | undefined;
    if (i % 25 === 3) {
      parent = container;
      n.topLeft = newPoint(-580 + (i % 5) * 40, -480 + (i % 3) * 30);
    }
    addNewNodeToContainer(g, parent, n);
    nodes.push(n);
    if (i > 0) {
      const e = connect(g, nodes[i - 1] as Node, n);
      if (i % 9 === 0) {
        e.label = { text: 'label', position: 0, width: 20, height: 8, positionFixed: false };
      }
    }
    if (i >= 17 && i % 4 === 1) connect(g, n, nodes[i - 17] as Node);
  }
  connect(g, container, nodes[0] as Node);
  computeCellSize(g);
  return g;
}

/** Go's `newParallelLabeledEdgeLengthGraph`: two nodes with `edgeCount` labeled parallel edges. */
export function newParallelLabeledEdgeLengthGraph(edgeCount: number): {
  graph: Graph;
  from: Node;
  options: EdgeLengthOptions;
} {
  const g = newGraph();
  const from = placed(1, 10, 10, 0, 0);
  const to = placed(2, 10, 10, 0, 100);
  addNodeUnchecked(g, from);
  addNodeUnchecked(g, to);
  addNodeToContainer(g, undefined, from);
  addNodeToContainer(g, undefined, to);
  g.cellSize = 10;
  g.directions.set(undefined, Orientation.Right);
  restoreRoutingCosts(g, { crossing: 0, turn: 1, nonCenterPort: 0 });
  for (let i = 0; i < edgeCount; i++) {
    const edge = connect(g, from, to);
    edge.label = { text: 'edge', position: 0, width: 28, height: 10, positionFixed: false };
  }
  return {
    graph: g,
    from,
    options: {
      edgeAbductions: [],
      includeNodeSizes: true,
      enforceMinimumGap: false,
      penalizeDirection: true,
    },
  };
}
