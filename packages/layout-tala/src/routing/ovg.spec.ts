// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_test.go (d2 411e9ce52). Where a Go
// test goes on to search a route on the OVG, the search is #1475's and is asserted as Go does.
// The route half of `TestTinyNodeRoutesDirectlyToNodeAbove` routes the whole graph and is in
// coordinator-route-edges.spec.ts (#1476). `TestFixedOverlapsCacheConcurrentSubsets` is not ported:
// it tests the cache's mutex under goroutines, and one run owns its OVG here.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { Orientation } from '../geo/orientation.ts';
import {
  addNewNodeToContainer,
  addNodeToContainer,
  connect,
  newGraph,
} from '../layoutgraph/graph.ts';
import { newTree } from '../layoutgraph/tree.ts';
import type { Node } from '../layoutgraph/node.ts';
import { containsPointOnBox } from '../layoutgraph/node-routing.ts';
import { buildOVGFromGraph } from './ovg-build.ts';
import {
  addOVGNode,
  addOVGNodeUnchecked,
  connectOVG,
  FloatSet,
  newOVG,
  removeIsolatedNodes,
} from './ovg.ts';
import type { OVG } from './ovg.ts';
import { fixedOverlapsForBuild } from './ovg-index.ts';
import { deserializeOVG, serializeOVG } from './ovg-json.ts';
import type { SerializedOVG } from './ovg-json.ts';
import { newOVGForHierarchy } from './ovg-hierarchy.ts';
import { hasPortDirection, isPortOf, newOVGNode, portDirectionsFor } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import { addTunnels } from './ovg-edge-points.ts';
import { addPorts } from './ovg-points.ts';
import { hierarchyWithLevels, newTestGuard, ovgEquals, placedNode } from './spec-helpers.ts';
import { treeEdgePath } from './tree-routes.ts';
import { search } from './ovg-edge-router-search.ts';
import { newSharingOVGEdgeRouter } from './ovg-edge-router.ts';
import { MAX_ROUTE_SEARCH_WORK_UNITS, RouteSearchWorkGuard } from './route-search-guard.ts';
import type { Edge } from '../layoutgraph/edge.ts';

/** Go's test helper `(*OVG).ports`: the owner's distinct ports serving `o`. */
function portsOf(ovg: OVG, n: Node, o: Orientation): OVGNode[] {
  return [...new Set(ovg.ports.get(n) ?? [])].filter((port) => hasPortDirection(port, n, o));
}

const point = (x: number, y: number) => newOVGNode(newPoint(x, y));

/** The serialized OVG through JSON text and back, as Go's encoder and decoder take it. */
const roundTrip = (serialized: SerializedOVG): SerializedOVG =>
  JSON.parse(JSON.stringify(serialized)) as SerializedOVG;

describe('OVG', () => {
  it('keeps the last zero of a float key, as a Go map does', () => {
    const negativeLast = new FloatSet();
    negativeLast.add(0);
    negativeLast.add(-0);
    expect(Object.is(negativeLast.toArray()[0], -0)).toBe(true);
    const positiveLast = new FloatSet();
    positiveLast.add(-0);
    positiveLast.add(0);
    expect(Object.is(positiveLast.toArray()[0], 0)).toBe(true);
    expect(positiveLast.size).toBe(1);
  });

  it('AddNodeUnchecked keeps both nodes at one point', () => {
    const ovg = newOVG([]);
    addOVGNodeUnchecked(ovg, point(1, 1));
    addOVGNodeUnchecked(ovg, point(1, 1));
    expect(ovg.nodes).toHaveLength(2);
  });

  it('AddNode returns the node already at the point', () => {
    const ovg = newOVG([]);
    const p = newPoint(42, 23);
    const node1 = newOVGNode(p);
    expect(addOVGNode(ovg, node1)).toBe(node1);
    expect(addOVGNode(ovg, newOVGNode(p))).toBe(node1);
    expect(ovg.nodes).toEqual([node1]);
  });

  it('canonicalizes coincident ports of touching nodes', () => {
    const g = newGraph();
    const left = placedNode(g, 1, [100, 100], [0, 0]);
    const right = placedNode(g, 2, [100, 100], [100, 0]);
    connect(g, left, right);
    const ovg = buildOVGFromGraph(g);
    const ovgNodes = new Set(ovg.nodes);
    for (const [graphNode, ports] of ovg.ports) {
      for (const port of ports) {
        expect(ovgNodes.has(port)).toBe(true);
        expect(isPortOf(port, graphNode)).toBe(true);
      }
    }
    let sharedPorts = 0;
    for (const leftPort of ovg.ports.get(left) ?? []) {
      for (const rightPort of ovg.ports.get(right) ?? []) {
        if (leftPort.point.x !== rightPort.point.x || leftPort.point.y !== rightPort.point.y) {
          continue;
        }
        sharedPorts++;
        expect(leftPort).toBe(rightPort);
        expect(hasPortDirection(leftPort, left, Orientation.Right)).toBe(true);
        expect(hasPortDirection(leftPort, right, Orientation.Left)).toBe(true);
      }
    }
    expect(sharedPorts).toBeGreaterThan(0);
  });

  it('keeps every port role of a 1x1 node', () => {
    const g = newGraph();
    const tiny = placedNode(g, 1, [1, 1], [100, 100]);
    const target = placedNode(g, 2, [20, 20], [90, 0]);
    connect(g, tiny, target);
    const ovg = newOVG(g.nodes);
    addPorts(ovg, g, newTestGuard());
    for (const direction of [
      Orientation.Top,
      Orientation.Right,
      Orientation.Bottom,
      Orientation.Left,
    ]) {
      expect(portsOf(ovg, tiny, direction).length, `direction ${direction}`).toBeGreaterThan(0);
    }
  });

  it.each([Orientation.Top, Orientation.Left])(
    'transforms shared hierarchy ports once when mirroring (%i)',
    (direction) => {
      const g = newGraph();
      const left = placedNode(g, 1, [100, 100], [0, 0]);
      const right = placedNode(g, 2, [100, 100], [100, 0]);
      g.directions.set(undefined, direction);
      const hierarchy = hierarchyWithLevels([
        [left, 0],
        [right, 0],
      ]);
      left.hierarchy = hierarchy;
      right.hierarchy = hierarchy;
      const ovg = newOVGForHierarchy(g, hierarchy, newTestGuard());
      let shared = 0;
      for (const leftPort of ovg.ports.get(left) ?? []) {
        expect(containsPointOnBox(left, leftPort.point)).toBe(true);
        for (const rightPort of ovg.ports.get(right) ?? []) {
          if (leftPort.point.x !== rightPort.point.x || leftPort.point.y !== rightPort.point.y) {
            continue;
          }
          shared++;
          expect(leftPort).toBe(rightPort);
          expect(containsPointOnBox(right, rightPort.point)).toBe(true);
          expect(hasPortDirection(leftPort, left, Orientation.Right)).toBe(true);
          expect(hasPortDirection(leftPort, right, Orientation.Left)).toBe(true);
        }
      }
      expect(shared).toBeGreaterThan(0);
      for (const node of ovg.nodes) expect(ovg.occupiedPoints.get(node.point)).toBe(node);
    }
  );

  it('merges base and hierarchy ports into one canonical node', () => {
    const g = newGraph();
    const base = placedNode(g, 1, [100, 100], [0, 0]);
    const hierarchical = placedNode(g, 2, [100, 100], [100, 0]);
    hierarchical.hierarchy = hierarchyWithLevels([[hierarchical, 0]]);
    const ovg = buildOVGFromGraph(g);
    const sharedPoint = newPoint(100, 50);
    const canonical = ovg.occupiedPoints.get(sharedPoint);
    expect(canonical).toBeDefined();
    if (canonical === undefined) return;
    expect(hasPortDirection(canonical, base, Orientation.Right)).toBe(true);
    expect(hasPortDirection(canonical, hierarchical, Orientation.Left)).toBe(true);
    for (const owner of [base, hierarchical]) {
      const atPoint = (ovg.ports.get(owner) ?? []).filter(
        (port) => port.point.x === sharedPoint.x && port.point.y === sharedPoint.y
      );
      expect(atPoint.length).toBeGreaterThan(0);
      for (const port of atPoint) expect(port).toBe(canonical);
    }
    for (const edge of ovg.edges) {
      for (const end of [edge.from, edge.to]) {
        if (end.point.x === sharedPoint.x && end.point.y === sharedPoint.y) {
          expect(end).toBe(canonical);
        }
      }
    }
  });

  it('keeps the port directions of tunnel endpoints', () => {
    const g = newGraph();
    const left = placedNode(g, 1, [100, 100], [0, 0]);
    const right = placedNode(g, 2, [100, 100], [300, 0]);
    connect(g, left, right);
    const ovg = newOVG(g.nodes);
    addPorts(ovg, g, newTestGuard());
    addTunnels(ovg, g, newTestGuard());
    for (const test of [
      { owner: left, at: newPoint(100, 50), direction: Orientation.Right },
      { owner: right, at: newPoint(300, 50), direction: Orientation.Left },
    ]) {
      const port = ovg.occupiedPoints.get(test.at);
      expect(port?.isTunnel).toBe(true);
      if (port === undefined) continue;
      const directions = portDirectionsFor(port, test.owner);
      expect(isPortOf(port, test.owner)).toBe(true);
      expect(hasPortDirection(port, test.owner, test.direction)).toBe(true);
      expect(directions & (1 << Orientation.TopLeft)).toBe(0);
    }
  });

  it.each([false, true])(
    'shares an occupied aligned port with a tree child (child is source: %s)',
    (childIsSource) => {
      const g = newGraph();
      const parent = placedNode(g, 1, [101, 100], [0, 0]);
      const child = placedNode(g, 2, [100, 100], [0, 200]);
      // The top-center port is (51, 200), the aligned child port of the parent's odd width.
      const other = placedNode(g, 3, [20, 20], [41, 200]);
      const edge = childIsSource ? connect(g, child, parent) : connect(g, parent, child);
      const tree = newTree(child);
      tree.sentinelEdge = edge;
      tree.orientation = Orientation.Bottom;
      g.nodeToTree = new Map([[child, tree]]);
      const ovg = buildOVGFromGraph(g);
      // The aligned point is taken by the other node's top port: the child shares it.
      const canonical = ovg.occupiedPoints.get(newPoint(51, 200));
      expect(canonical !== undefined && isPortOf(canonical, other)).toBe(true);
      if (canonical === undefined) return;
      expect(isPortOf(canonical, child)).toBe(true);
      expect(hasPortDirection(canonical, child, Orientation.Top)).toBe(true);
      expect(ovg.ports.get(child)).toContain(canonical);
      const treePath = treeEdgePath(tree, ovg.ports, new Map());
      const childPort = childIsSource ? treePath.sourcePortNode : treePath.targetPortNode;
      expect(childPort).toBe(canonical);
    }
  );

  it('caches fixed overlaps per node list', () => {
    const g = newGraph();
    const fixed = placedNode(g, 1, [10, 10], [0, 0]);
    fixed.fixedTopLeft = newPoint(0, 0);
    const overlapping = placedNode(g, 2, [10, 10], [0, 0]);
    const subset = [fixed];
    const full = [fixed, overlapping];
    const ovg = newOVG(full);
    const guard = newTestGuard();
    expect(fixedOverlapsForBuild(ovg, g, subset, guard).size).toBe(0);
    const got = fixedOverlapsForBuild(ovg, g, full, guard);
    expect([...got]).toEqual([fixed]);
    expect(fixedOverlapsForBuild(ovg, g, subset, guard).size).toBe(0);
  });

  it('bounds its points', () => {
    const ovg = newOVG([]);
    const guard = newTestGuard();
    expect(guard.ovgBoundingBox(ovg)).toEqual({
      tl: newPoint(-Infinity, -Infinity),
      br: newPoint(Infinity, Infinity),
    });
    for (const [x, y] of [
      [1, 45],
      [42, 23],
      [45, 0],
      [33, 8],
      [12, 7],
    ] as const) {
      addOVGNode(ovg, point(x, y));
    }
    expect(guard.ovgBoundingBox(ovg)).toEqual({ tl: newPoint(1, 0), br: newPoint(45, 45) });
  });

  it('connects nodes and indexes axis edges', () => {
    const ovg = newOVG([]);
    let n1 = addOVGNode(ovg, point(1, 2));
    let n2 = addOVGNode(ovg, point(5, 10));
    let e = connectOVG(ovg, n1, n2);
    expect(ovg.edges).toHaveLength(1);
    expect(n1.edges).toEqual([e]);
    expect(n2.edges).toEqual([e]);
    expect(e?.from).toBe(n1);
    expect(e?.to).toBe(n2);
    expect(ovg.verticalEdges.size).toBe(0);
    expect(ovg.horizontalEdges.size).toBe(0);

    n1 = addOVGNode(ovg, point(1, 2));
    n2 = addOVGNode(ovg, point(1, 10));
    e = connectOVG(ovg, n1, n2);
    expect(ovg.verticalEdges.size).toBe(1);
    expect(ovg.verticalEdges.get(1)?.[0]).toBe(e);
    expect(ovg.horizontalEdges.size).toBe(0);

    n1 = addOVGNode(ovg, point(1, 2));
    n2 = addOVGNode(ovg, point(10, 2));
    e = connectOVG(ovg, n1, n2);
    expect(ovg.verticalEdges.size).toBe(1);
    expect(ovg.horizontalEdges.size).toBe(1);
    expect(ovg.horizontalEdges.get(2)?.[0]).toBe(e);
  });

  it('removes isolated nodes and keeps the order', () => {
    const ovg = newOVG([]);
    const n1 = addOVGNode(ovg, point(1, 2));
    const n2 = addOVGNode(ovg, point(5, 10));
    addOVGNode(ovg, point(7, 11));
    connectOVG(ovg, n1, n2);
    removeIsolatedNodes(ovg, newTestGuard());
    expect(ovg.nodes).toEqual([n1, n2]);
  });

  /**
   * n1----n4----n5
   * |           |
   * n2          |
   * |           |
   * n3----------n6
   */
  function sixNodes(order: readonly [number, number][]): { ovg: OVG; nodes: OVGNode[] } {
    const ovg = newOVG([]);
    return { ovg, nodes: order.map(([x, y]) => addOVGNode(ovg, point(x, y))) };
  }

  it('compares OVGs by points and undirected edges', () => {
    const one = sixNodes([
      [10, 10],
      [10, 15],
      [10, 20],
      [15, 10],
      [20, 10],
      [20, 20],
    ]);
    const [a1, a2, a3, a4, a5, a6] = one.nodes as [
      OVGNode,
      OVGNode,
      OVGNode,
      OVGNode,
      OVGNode,
      OVGNode,
    ];
    for (const [p, q] of [
      [a1, a2],
      [a1, a4],
      [a2, a3],
      [a4, a5],
      [a5, a6],
      [a3, a6],
    ] as const) {
      connectOVG(one.ovg, p, q);
    }
    const two = sixNodes([
      [10, 15],
      [10, 10],
      [10, 20],
      [15, 10],
      [20, 10],
    ]);
    expect(ovgEquals(one.ovg, two.ovg)).toBe(false);
    const b6 = addOVGNode(two.ovg, point(20, 20));
    const [b1, b2, b3, b4, b5] = two.nodes as [OVGNode, OVGNode, OVGNode, OVGNode, OVGNode];
    // Some edges are reversed: direction does not matter.
    for (const [p, q] of [
      [b2, b1],
      [b2, b4],
      [b1, b3],
      [b5, b4],
      [b5, b6],
    ] as const) {
      connectOVG(two.ovg, p, q);
    }
    expect(ovgEquals(one.ovg, two.ovg)).toBe(false);
    connectOVG(two.ovg, b6, b3);
    expect(ovgEquals(one.ovg, two.ovg)).toBe(true);
  });

  it('serializes and reads back', () => {
    const one = sixNodes([
      [10, 10],
      [10, 15],
      [10, 20],
      [15, 10],
      [20, 10],
      [20, 20],
    ]);
    const [n1, n2, n3, n4, n5, n6] = one.nodes as [
      OVGNode,
      OVGNode,
      OVGNode,
      OVGNode,
      OVGNode,
      OVGNode,
    ];
    for (const [p, q] of [
      [n1, n2],
      [n1, n4],
      [n2, n3],
      [n4, n5],
      [n5, n6],
      [n3, n6],
    ] as const) {
      connectOVG(one.ovg, p, q);
    }
    const two = deserializeOVG(roundTrip(serializeOVG(one.ovg)));
    expect(ovgEquals(one.ovg, two)).toBe(true);
  });

  it('keeps fractional coordinates through JSON', () => {
    const ovg = newOVG([]);
    // The points share their integer bucket: identity must use exact coordinates.
    const from = addOVGNode(ovg, point(0.1, 0));
    const to = addOVGNode(ovg, point(0.9, 0));
    connectOVG(ovg, from, to);
    const decoded = deserializeOVG(roundTrip(serializeOVG(ovg)));
    expect(decoded.nodes).toHaveLength(2);
    expect(decoded.edges).toHaveLength(1);
    expect(decoded.occupiedPoints.get(newPoint(0.1, 0))).toBeDefined();
    expect(decoded.occupiedPoints.get(newPoint(0.9, 0))).toBeDefined();
    expect(decoded.edges[0]?.from).not.toBe(decoded.edges[0]?.to);
    expect(ovgEquals(ovg, decoded)).toBe(true);
  });

  it('refuses an edge to a missing point', () => {
    expect(() =>
      deserializeOVG({
        nodes: [{ x: 0, y: 0 }],
        edges: [{ from: { x: 0, y: 0 }, to: { x: 1, y: 0 } }],
      })
    ).toThrow('OVG edge references a missing endpoint');
  });

  it('builds an OVG whose ports reach out of a crowded container', () => {
    // The Go test also searches a route from 9 to 19 on it (#1475). Each port of 9 must have
    // an edge, and some OVG edge must leave the container toward 19.
    const g = newGraph();
    const c8 = placedNode(g, 8, [602, 490], [2091, 1622], 'Step');
    const inside: [number, [number, number], [number, number], string][] = [
      [9, [57, 61], [2311, 1840], 'Page'],
      [10, [57, 57], [2166, 1978], 'Page'],
      [11, [51, 53], [2567, 1978], 'Square'],
      [12, [59, 63], [2311, 1697], 'Step'],
      [13, [51, 64], [2448, 1840], 'Square'],
      [14, [50, 59], [2437, 1978], 'Cloud'],
      [15, [57, 57], [2450, 1697], 'Page'],
      [16, [61, 56], [2166, 1842], 'StoredData'],
      [17, [54, 59], [2303, 1978], 'Document'],
      [18, [65, 65], [2166, 1697], 'Circle'],
    ];
    const nodes = new Map<number, Node>();
    for (const [id, size, at, shape] of inside) {
      const n = placedNode(undefined, id, size, at, shape);
      addNewNodeToContainer(g, c8, n);
      nodes.set(id, n);
    }
    const n19 = placedNode(g, 19, [602, 490], [3000, 1622], 'Step');
    placedNode(g, 20, [100, 490], [2800, 1622], 'Step');
    const n9 = nodes.get(9) as Node;
    const edge = connect(g, n9, n19);
    const ovg = buildOVGFromGraph(g);
    for (const port of ovg.ports.get(n9) ?? []) expect(port.edges?.length ?? 0).toBeGreaterThan(0);
    const leaving = ovg.edges.filter(
      (e) =>
        containsPointOnBox(c8, e.from.point) !== containsPointOnBox(c8, e.to.point) &&
        e.from.point.y > 1622 &&
        e.from.point.y < 2112
    );
    expect(leaving.length).toBeGreaterThan(0);
    // Go's assertion: there is a route from 9 to 19.
    const router = newSharingOVGEdgeRouter(
      new RouteSearchWorkGuard('LongestToShortest', MAX_ROUTE_SEARCH_WORK_UNITS),
      ovg,
      g,
      [],
      g.edges,
      undefined
    );
    expect(search(router, edge).nodes.length).toBeGreaterThan(1);
  });

  it('pads the corners of the whole graph, containers included', () => {
    const g = newGraph();
    const leaves: Node[] = [];
    const padding = 60; // Go's layoutgraph.ContainerPadding
    for (let i = 0; i < 3; i++) {
      let baseX = i * 450;
      let baseY = 0;
      const n1 = placedNode(g, i * 10, [400, 450], [baseX, baseY]);
      baseX += padding;
      baseY += padding;
      const n2 = placedNode(g, i * 10 + 1, [300, 300], [baseX, baseY]);
      baseX += padding;
      baseY += padding;
      const n3 = placedNode(g, i * 10 + 2, [200, 200], [baseX, baseY]);
      baseX += padding;
      baseY += padding;
      const n4 = placedNode(g, i * 10 + 3, [70, 70], [baseX, baseY]);
      leaves.push(n4);
      addNodeToContainer(g, undefined, n1);
      addNodeToContainer(g, n1, n2);
      addNodeToContainer(g, n2, n3);
      addNodeToContainer(g, n3, n4);
    }
    leaves.forEach((leaf, i) => {
      for (const other of leaves.slice(i + 1)) connect(g, leaf, other);
    });
    expect(g.edges).toHaveLength(3);
    const ovg = buildOVGFromGraph(g);
    // The rings go round the whole graph: a corner point outside every container.
    const { tl, br } = newTestGuard().ovgBoundingBox(ovg);
    expect(tl.x).toBeLessThan(0);
    expect(br.x).toBeGreaterThan(1300);
    expect(ovg.occupiedPoints.get(newPoint(tl.x, tl.y))).toBeDefined();
    // Go's assertion: a -> c is routed (round the outside, not through b's containers).
    const ac = g.edges[1] as Edge;
    expect([ac.from, ac.to]).toStrictEqual([leaves[0], leaves[2]]);
    const router = newSharingOVGEdgeRouter(
      new RouteSearchWorkGuard('Default', MAX_ROUTE_SEARCH_WORK_UNITS),
      ovg,
      g,
      [],
      g.edges,
      undefined
    );
    const route = search(router, ac);
    expect(route.distance).toBeGreaterThan(0);
    expect(route.nodes.length).toBeGreaterThan(0);
  });
});
