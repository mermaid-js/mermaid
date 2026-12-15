// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/charge_snapshot_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/charge_snapshot_test.go and
// `TestTopologyRollbackRestoresEveryExactSliceBacking` of atomicity_p1_test.go
// (d2 411e9ce52): the topology snapshot of transaction_snapshot.go. A JavaScript array has no
// spare capacity, so "the backing array" is the array object and its elements.
import { describe, expect, it } from 'vitest';
import { GoRand } from '../go-rand/rand.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { Orientation } from '../geo/orientation.ts';
import { WorkGuard } from '../limits/work.ts';
import type { Cluster, EdgeAbduction } from './cluster.ts';
import { newEdge } from './edge.ts';
import { addNodeUnchecked, connect, newGraph } from './graph.ts';
import type { Graph } from './graph.ts';
import { addNear, newNode } from './node.ts';
import type { Node } from './node.ts';
import type { Sequence } from './sequence.ts';
import {
  chargeTopologySnapshot,
  newGraphStateSnapshot,
  tracksNode,
  updateGraphState,
} from './transaction-state.ts';
import { restoreGraphState } from './transaction.ts';
import type { Tree } from './tree.ts';

const cluster = (
  graph: Graph,
  vessel: Node,
  nodes: Node[],
  edgeAbductions: EdgeAbduction[]
): Cluster => ({
  vessel,
  nodes,
  edgeAbductions,
  graph,
  arrangement: '',
  desiredArrangement: '',
  padding: 0,
  fixedSize: false,
  container: undefined,
});

const tree = (node: Node, children: Tree[] = []): Tree => ({
  node,
  parent: undefined,
  children,
  sentinelEdge: undefined,
  orientation: 0,
});

const abduction = (edge: EdgeAbduction['edge'], from?: Node, to?: Node): EdgeAbduction => ({
  edge,
  originallyFrom: from,
  originallyTo: to,
  currentFrom: from,
  currentTo: to,
});

function addEdges(rng: GoRand, graph: Graph, nodes: Node[], make: () => Node): void {
  for (let e = rng.intn(6); e > 0; e--) {
    const from = nodes[rng.intn(nodes.length)] as Node;
    const to = nodes[rng.intn(nodes.length)] as Node;
    const edge = connect(graph, from, to);
    const length = 1 + rng.intn(3);
    rng.intn(4); // Go's spare capacity, which an array does not have.
    edge.points = Array.from({ length }, (_, i) => newPoint(i, i));
    if (rng.intn(3) === 0) {
      const vessel = make();
      const c = cluster(graph, vessel, [from], [abduction(edge, from, to)]);
      graph.clusters.set(vessel, c);
      from.cluster = c;
    }
  }
}

function addStructure(rng: GoRand, graph: Graph, nodes: Node[], make: () => Node): void {
  const [first, second] = nodes as [Node, Node];
  if (rng.intn(2) === 0) {
    const vessel = make();
    const member = nodes[rng.intn(nodes.length)] as Node;
    const s: Sequence = {
      vessel,
      nodes: [member, make()],
      graph,
      edgeAbductions: [],
      container: undefined,
    };
    graph.sequences.set(vessel, s);
  }
  if (rng.intn(2) === 0) {
    const leaf = make();
    const child = tree(leaf);
    child.sentinelEdge = newEdge(first, leaf);
    const root = tree(first, [child]);
    child.parent = root;
    graph.trees.set(undefined, [...(graph.trees.get(undefined) ?? []), root]);
    graph.nodeToTree = new Map([[leaf, child]]);
  }
  if (rng.intn(2) === 0) graph.hubs.set(first, [nodes.at(-1) as Node, make()]);
  if (rng.intn(2) === 0) graph.commonUncleSiblings = new Map([[second, [first, make()]]]);
  if (rng.intn(2) === 0) {
    graph.directions = new Map([
      [first, Orientation.Left],
      [make(), Orientation.Right],
    ]);
  }
  if (rng.intn(2) === 0) {
    second.herdAssignment = {
      oppositeSidePaired: new Set([make()]),
      sameSidePaired: new Set([first]),
      orientation: Orientation.Top,
      val: 0,
    };
  }
  if (rng.intn(2) === 0) {
    first.hierarchy = {
      levels: new Map([
        [make(), 1],
        [first, 0],
      ]),
      levelCount: 2,
    };
  }
  if (rng.intn(3) === 0) addNear(first, make());
}

/**
 * Go's `chargeSnapshotFixture`: a graph with every kind of object the topology capture visits,
 * and random extra structure.
 */
function chargeSnapshotFixture(rng: GoRand): { graph: Graph; nodes: Node[] } {
  const graph = newGraph();
  const nodes: Node[] = [];
  const make = (): Node => {
    const node = newNode(nodes.length + 1, 10 + rng.intn(40), 10 + rng.intn(40));
    node.topLeft = newPoint(rng.intn(500), rng.intn(500));
    nodes.push(node);
    return node;
  };
  const count = 2 + rng.intn(10);
  for (let i = 0; i < count; i++) addNodeUnchecked(graph, make());
  // Containers, some children only reachable through the map.
  for (let c = rng.intn(4); c > 0; c--) {
    const container = nodes[rng.intn(nodes.length)] as Node;
    const child = make();
    child.container = container;
    graph.containers.set(container, [...(graph.containers.get(container) ?? []), child]);
  }
  addEdges(rng, graph, nodes, make);
  addStructure(rng, graph, nodes, make);
  return { graph, nodes };
}

function capture(graph: Graph, guard: WorkGuard): string | undefined {
  try {
    updateGraphState(
      newGraphStateSnapshot({ captureTopology: true, captureEdgeRoutes: true }),
      graph,
      guard
    );
    return undefined;
  } catch (error) {
    return String(error);
  }
}

describe('the topology snapshot', () => {
  it('charges, without capturing, exactly what the capture charges', { timeout: 60_000 }, () => {
    const rng = new GoRand(0x7a1a3c);
    for (let iteration = 0; iteration < 200; iteration++) {
      const { graph, nodes } = chargeSnapshotFixture(rng);
      let probe = nodes[rng.intn(nodes.length)] as Node;
      if (rng.intn(4) === 0) probe = newNode(9999, 1, 1);
      const full = new WorkGuard('PlaceTrees', 2 ** 40);
      const state = newGraphStateSnapshot({ captureTopology: true, captureEdgeRoutes: true });
      updateGraphState(state, graph, full);
      for (let limit = 0; limit <= full.used + 1; limit++) {
        const want = new WorkGuard('PlaceTrees', limit);
        const got = new WorkGuard('PlaceTrees', limit);
        const wantError = capture(graph, want);
        let tracked: boolean | undefined;
        let gotError: string | undefined;
        try {
          tracked = chargeTopologySnapshot(graph, got, probe);
        } catch (error) {
          gotError = String(error);
        }
        expect(gotError, `iteration ${iteration} limit ${limit}`).toBe(wantError);
        expect(got.used, `iteration ${iteration} limit ${limit}`).toBe(want.used);
        if (wantError === undefined) expect(tracked).toBe(tracksNode(state, probe));
      }
    }
  });

  it('a rollback restores every array object and its elements', () => {
    const graph = newGraph();
    const node = newNode(1, 10, 10);
    node.topLeft = newPoint(0, 0);
    addNodeUnchecked(graph, node);
    const edge = connect(graph, node, node);
    edge.points = [newPoint(0, 0)];
    const tailNode = newNode(90, 1, 1);
    const tailAbduction = abduction(newEdge(tailNode, tailNode));
    const clusterVessel = newNode(2, 1, 1);
    const c = cluster(graph, clusterVessel, [node], [abduction(edge)]);
    graph.clusters.set(clusterVessel, c);
    const sequenceVessel = newNode(3, 1, 1);
    const s: Sequence = {
      vessel: sequenceVessel,
      nodes: [node],
      edgeAbductions: [abduction(edge)],
      graph,
      container: undefined,
    };
    graph.sequences.set(sequenceVessel, s);
    const childTree = tree(tailNode);
    const t = tree(node, [childTree]);
    graph.trees.set(undefined, [t]);
    graph.nodeToTree = new Map([[node, t]]);
    graph.hubs.set(node, [node]);
    graph.commonUncleSiblings = new Map([[node, [node]]]);
    graph.containers.set(undefined, [node]);

    const state = newGraphStateSnapshot({ captureTopology: true, captureEdgeRoutes: true });
    updateGraphState(state, graph, new WorkGuard('Test', 2 ** 40));
    const clustersMap = graph.clusters;
    const arrays: [string, () => unknown[]][] = [
      ['Cluster.Nodes', () => c.nodes],
      ['Cluster.EdgeAbductions', () => c.edgeAbductions],
      ['Sequence.Nodes', () => s.nodes],
      ['Sequence.EdgeAbductions', () => s.edgeAbductions],
      ['Tree.Children', () => t.children],
      ['Graph.Trees[nil]', () => graph.trees.get(undefined) ?? []],
      ['Graph.Hubs[node]', () => graph.hubs.get(node) ?? []],
      ['Graph.CommonUncleSiblings[node]', () => graph.commonUncleSiblings?.get(node) ?? []],
      ['Edge.Points', () => edge.points],
    ];
    const before = arrays.map(([name, read]) => ({ name, array: read(), elements: [...read()] }));
    const routePoint = { ...(edge.points[0] as Point) };

    c.nodes.push(tailNode);
    c.edgeAbductions.push(tailAbduction);
    s.nodes.push(tailNode);
    s.edgeAbductions = [...s.edgeAbductions, tailAbduction];
    t.children.push(childTree);
    graph.trees.set(undefined, [...(graph.trees.get(undefined) ?? []), childTree]);
    graph.hubs.get(node)?.push(tailNode);
    graph.commonUncleSiblings.get(node)?.push(tailNode);
    (edge.points[0] as Point).x = 123;
    edge.points.push(newPoint(5, 5));
    clustersMap.set(tailNode, cluster(graph, tailNode, [], []));
    graph.clusters = new Map([[clusterVessel, c]]);

    restoreGraphState(graph, state);
    expect(graph.clusters).toBe(clustersMap);
    expect([...clustersMap]).toEqual([[clusterVessel, c]]);
    for (const [i, [name, read]] of arrays.entries()) {
      const saved = before[i] as (typeof before)[number];
      expect(read(), name).toBe(saved.array);
      expect([...read()], name).toEqual(saved.elements);
    }
    expect(edge.points[0]).toEqual(routePoint);
  });
});
