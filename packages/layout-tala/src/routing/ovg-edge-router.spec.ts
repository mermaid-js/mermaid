// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_edge_router_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_edge_router_test.go,
// route_search_index_test.go, route_search_scratch_test.go, route_search_resource_test.go and
// route_search_guard_stepn_test.go (d2 411e9ce52), with Go's test helpers
// (kernel_test_helpers_test.go `newOVGEdgeRouter`, test_helpers_test.go `routesAtPoint`,
// `hasPointRoutes`, `crossedCount`).
//
// Not ported: the tests of Go's context (cancellation before overflow, telemetry samples), of
// the pooled scratch's reuse across routing calls (`TestRouteSearchScratchReuseKeepsRoutes`
// routes through `RouteEdges`, the standalone router of #1476), and of the coordinator
// (finalization, flavor count, `routeEdgesWithSearchWorkLimit`), which are #1476's.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { GoRand } from '../go-rand/rand.ts';
import { COLUMN } from '../layoutgraph/cluster.ts';
import type { Cluster } from '../layoutgraph/cluster.ts';
import { newEdge } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import {
  graphCrossingCost,
  graphNonCenterPortCost,
  graphTurnCost,
} from '../layoutgraph/graph-costs.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { RouteGenerationFlavor } from './coordinator-flavors.ts';
import { buildOVGFromGraph } from './ovg-build.ts';
import {
  newOVGRouterShared,
  newSharedOVGCrossingIndex,
  OVGCrossingIndex,
} from './ovg-crossing-index.ts';
import { newOVGEdge } from './ovg-edge.ts';
import type { OVGEdge } from './ovg-edge.ts';
import { addRoute } from './ovg-edge-router-routes.ts';
import { search } from './ovg-edge-router-search.ts';
import { newSharingOVGEdgeRouter, sortEdges } from './ovg-edge-router.ts';
import type { OVGEdgeRouter } from './ovg-edge-router.ts';
import { addOVGNode, addOVGNodeUnchecked, connectOVG, newOVG, PointMap } from './ovg.ts';
import type { OVG } from './ovg.ts';
import { newOVGNode } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import type { Route } from './route.ts';
import { newOVGPointClasses, RouteSearchIndex } from './route-search-index.ts';
import {
  MAX_ROUTE_SEARCH_WORK_UNITS,
  RouteSearchWorkGuard,
  RouteSearchWorkLimitError,
} from './route-search-guard.ts';
import { releaseSearchScratch } from './route-search-scratch.ts';

/** Go's `newOVGEdgeRouterWithWorkLimit` and `newOVGEdgeRouter`. */
function newRouter(
  flavor: RouteGenerationFlavor,
  ovg: OVG,
  g: Graph,
  existingRoutes: readonly Route[],
  edges: readonly Edge[],
  workLimit = MAX_ROUTE_SEARCH_WORK_UNITS
): OVGEdgeRouter {
  const guard = new RouteSearchWorkGuard(flavor, workLimit);
  return newSharingOVGEdgeRouter(guard, ovg, g, existingRoutes, edges, undefined);
}

function placed(g: Graph | undefined, id: number, size: number, x: number, y: number): Node {
  const node = newNode(id, size, size);
  node.topLeft = newPoint(x, y);
  if (g !== undefined) addNewNodeToContainer(g, undefined, node);
  return node;
}

/** Go's `newRoutingTestGraph`: two 40x40 nodes, one at the origin, and an edge. */
function routingTestGraph(targetX: number, targetY: number): { graph: Graph; edge: Edge } {
  const graph = newGraph();
  const source = placed(graph, 1, 40, 0, 0);
  const target = placed(graph, 2, 40, targetX, targetY);
  return { graph, edge: connect(graph, source, target) };
}

describe('newSharingOVGEdgeRouter', () => {
  // n2 and n3 are a cluster; n1-n4 is the shortest edge, n1-n5 the middle one and n1-n6 the
  // longest (n6 is not in the graph).
  function clusterGraph() {
    const graph = newGraph();
    const n1 = placed(graph, 1, 5, 50, 50);
    const n2 = placed(graph, 2, 5, 20, 40);
    const n3 = placed(graph, 3, 5, 20, 60);
    const n4 = placed(graph, 4, 5, 60, 50);
    const n5 = placed(graph, 5, 5, 75, 50);
    const n6 = placed(undefined, 6, 5, 90, 50);
    // The edges go in out of order, so the sorts show.
    const e16 = connect(graph, n1, n6);
    const e13 = connect(graph, n1, n3);
    const e14 = connect(graph, n1, n4);
    const e12 = connect(graph, n1, n2);
    const e15 = connect(graph, n1, n5);
    const vessel = newNode(100, 20, 40);
    const cluster: Cluster = {
      vessel,
      nodes: [n2, n3],
      arrangement: COLUMN,
      desiredArrangement: COLUMN,
      graph,
      edgeAbductions: [],
      padding: 0,
      fixedSize: false,
      container: newNode(101, 20, 40),
    };
    graph.clusters.set(vessel, cluster);
    return { graph, e12, e13, e14, e15, e16 };
  }

  it.each([
    ['ShortestToLongest', ['e13', 'e12', 'e14', 'e15', 'e16']],
    ['LongestToShortest', ['e13', 'e12', 'e16', 'e15', 'e14']],
    ['Default', ['e13', 'e12', 'e16', 'e14', 'e15']],
  ] as const)(
    '%s sorts the edges and adds the existing routes (TestNewOVGEdgeRouter)',
    (flavor, order) => {
      const { graph, ...edges } = clusterGraph();
      const ovg = newOVG([]);
      const ovgNode1 = addOVGNode(ovg, newOVGNode(newPoint(10, 10)));
      const ovgNode2 = addOVGNode(ovg, newOVGNode(newPoint(15, 15)));
      const existingRoutes: Route[] = [
        {
          gEdge: graph.edges[0] as Edge,
          ovgNodes: [ovgNode1],
          fromPort: newPoint(0, 0),
          toPort: newPoint(0, 0),
        },
        {
          gEdge: graph.edges[1] as Edge,
          ovgNodes: [ovgNode2],
          fromPort: newPoint(0, 0),
          toPort: newPoint(0, 0),
        },
      ];
      const router = newRouter(flavor, ovg, graph, existingRoutes, graph.edges);
      expect(router.ovg).toBe(ovg);
      expect(router.graph).toBe(graph);
      expect(router.flavor).toBe(flavor);
      expect(router.turnCost).toBe(graphTurnCost(graph));
      expect(router.crossingCost).toBe(graphCrossingCost(graph));
      expect(router.nonCenterPortCost).toBe(graphNonCenterPortCost(graph));
      // The routes are copied into the router's own list.
      expect(router.routes).not.toBe(existingRoutes);
      expect(router.routes).toStrictEqual(existingRoutes);
      expect(router.index.routesAtPoint(ovgNode1.point)).toStrictEqual([existingRoutes[0]]);
      expect(router.index.routesAtPoint(ovgNode2.point)).toStrictEqual([existingRoutes[1]]);
      const names = new Map<Edge, string>(Object.entries(edges).map(([name, e]) => [e, name]));
      expect(router.edges.map((e) => names.get(e))).toStrictEqual(order);
    }
  );

  it('refuses a router whose budget cannot hold its edges, before any work', () => {
    // Go's TestRouteSearchRejectsBeforeEdgeSliceAllocation, without its telemetry.
    const { graph } = routingTestGraph(100, 100);
    const guard = new RouteSearchWorkGuard('Default', 0);
    expect(() =>
      newSharingOVGEdgeRouter(guard, newOVG([]), graph, [], graph.edges, undefined)
    ).toThrow(RouteSearchWorkLimitError);
    expect(guard.used).toBe(0);
  });
});

describe('addRoute', () => {
  const pathRoute = (from: Node, to: Node): Route => {
    // *
    // |
    // *--*
    //    |
    //    *--*
    const nodes = [
      [5, 5],
      [5, 10],
      [15, 10],
      [15, 15],
      [20, 15],
    ].map(([x, y]) => newOVGNode(newPoint(x as number, y as number)));
    return {
      gEdge: newEdge(from, to),
      ovgNodes: nodes,
      fromPort: newPoint(5, 10),
      toPort: newPoint(15, 15),
    };
  };

  it('keeps the route segments once and the route at each point (TestAddRoute)', () => {
    const router = newRouter('ShortestToLongest', newOVG([]), newGraph(), [], []);
    const route = pathRoute(newNode(1, 100, 100), newNode(2, 100, 100));
    addRoute(router, route);
    addRoute(router, route); // Twice adds no segment twice.
    expect(router.routes).toHaveLength(2);
    // The first and last hops (port to center) are not kept for crossings.
    expect(router.edgeSet.verticalEdges.size).toBe(1);
    expect(router.edgeSet.horizontalEdges.size).toBe(1);
    for (const node of route.ovgNodes) {
      expect(router.index.routesAtPoint(node.point)).toStrictEqual([route, route]);
    }
  });

  it('refuses a route through one OVG node twice (TestAddRouteRejectsDuplicateOVGNode)', () => {
    const router = newRouter('ShortestToLongest', newOVG([]), newGraph(), [], []);
    const duplicate = newOVGNode(newPoint(5, 5));
    const route: Route = {
      gEdge: newEdge(newNode(1, 10, 10), newNode(2, 10, 10)),
      ovgNodes: [duplicate, newOVGNode(newPoint(10, 5)), duplicate],
      fromPort: newPoint(10, 5),
      toPort: newPoint(10, 5),
    };
    expect(() => addRoute(router, route)).toThrow('duplicate OVGNode');
  });

  it("allows a loop's center at both ends (TestAddRouteAllowsLoopCenterAtBothEnds)", () => {
    const router = newRouter('ShortestToLongest', newOVG([]), newGraph(), [], []);
    const node = newNode(1, 10, 10);
    const center = newOVGNode(newPoint(5, 5));
    const route: Route = {
      gEdge: newEdge(node, node),
      ovgNodes: [center, newOVGNode(newPoint(10, 5)), center],
      fromPort: newPoint(10, 5),
      toPort: newPoint(10, 5),
    };
    expect(() => addRoute(router, route)).not.toThrow();
  });

  it('stops at its limit after indexing (TestAddRouteWorkLimitStopsAfterRealIndexing)', () => {
    const { graph, edge } = routingTestGraph(100, 100);
    const ovg = buildOVGFromGraph(graph, []);
    const router = newRouter('Default', ovg, graph, [], []);
    const { nodes } = search(router, edge);
    const route: Route = {
      gEdge: edge,
      ovgNodes: nodes,
      fromPort: { ...(nodes[1] as OVGNode).point },
      toPort: { ...(nodes.at(-2) as OVGNode).point },
    };
    const start = router.work.used;
    (router.work as { limit: number }).limit = start + nodes.length + 2;
    expect(() => addRoute(router, route)).toThrow(RouteSearchWorkLimitError);
    expect(router.work.used).toBeGreaterThan(start);
    expect(router.index.hasPointRoutes()).toBe(true);
  });
});

describe('sortEdges', () => {
  it('orders top down, left to right (TestSortEdgesTopDownLeftRight)', () => {
    // n1 n2 on top, n3 n4 in the middle, n6 n5 below; e1 n2->n3, e2 n1->n4, e3 n5->n4,
    // e4 n1->n3, e5 n2->n4, e6 n6->n3.
    const g = newGraph();
    const at = (id: number, x: number, y: number) => placed(g, id, 1, x, y);
    const [n1, n2, n3, n4, n5, n6] = [
      at(1, 0, 0),
      at(2, 100, 0),
      at(3, 0, 100),
      at(4, 100, 100),
      at(5, 100, 200),
      at(6, 0, 200),
    ] as const;
    const directed = (a: Node, b: Node): Edge => {
      const e = connect(g, a, b);
      e.sourceArrowhead = 'none';
      e.targetArrowhead = 'triangle';
      return e;
    };
    const e1 = directed(n2, n3);
    const e2 = directed(n1, n4);
    const e3 = directed(n5, n4);
    const e4 = directed(n1, n3);
    const e5 = directed(n2, n4);
    const e6 = directed(n6, n3);
    sortEdges('TopDownLeftRight', g.edges, new Set());
    // e4 before e2, e1 and e5 (n1 left of n2, n3 left of n4); e1 before e5; e5 above e6 and
    // e3; e6 before e3 (n3 left of n4).
    expect(g.edges).toStrictEqual([e4, e2, e1, e5, e6, e3]);
  });

  it('keeps equal distances in order (TestSortEdgesPreservesDistanceTies)', () => {
    const g = newGraph();
    const from = placed(g, 1, 10, 0, 0);
    const to = placed(g, 2, 10, 100, 0);
    const first = connect(g, from, to);
    const second = connect(g, from, to);
    for (const flavor of ['ShortestToLongest', 'LongestToShortest'] as const) {
      const edges = [second, first];
      sortEdges(flavor, edges, new Set());
      expect(edges).toStrictEqual([second, first]);
    }
  });

  it('keeps ties in the cluster pass in order (TestSortEdgesPreservesClusterTies)', () => {
    const g = newGraph();
    const clusterNode = placed(g, 1, 10, 0, 0);
    const outside = placed(g, 2, 10, 100, 0);
    const otherOutside = placed(g, 3, 10, 200, 0);
    const firstClusterEdge = connect(g, clusterNode, outside);
    const secondClusterEdge = connect(g, clusterNode, otherOutside);
    const plainEdge = connect(g, outside, otherOutside);
    const edges = [plainEdge, secondClusterEdge, firstClusterEdge];
    sortEdges('Default', edges, new Set([clusterNode]));
    expect(edges).toStrictEqual([secondClusterEdge, firstClusterEdge, plainEdge]);
  });

  it('treats a NaN distance as a tie (TestSortEdgesPreservesNaNDistanceTie)', () => {
    const g = newGraph();
    const nonFiniteFrom = placed(g, 1, 10, NaN, 0);
    const finiteFrom = placed(g, 2, 10, 0, 0);
    const to = placed(g, 3, 10, 100, 0);
    const nonFinite = connect(g, nonFiniteFrom, to);
    const finite = connect(g, finiteFrom, to);
    for (const flavor of ['ShortestToLongest', 'LongestToShortest'] as const) {
      const edges = [nonFinite, finite];
      sortEdges(flavor, edges, new Set());
      expect(edges).toStrictEqual([nonFinite, finite]);
    }
  });
});

describe('RouteSearchWorkGuard', () => {
  // stepN must leave the guard as n steps do, after exhaustion too: the straight-line
  // fallback keeps using an exhausted flavor guard. Go also varies the context poll point
  // (`nextCheck`), which the port does not have.
  it('stepN equals n steps (TestRouteSearchWorkGuardStepNMatchesSteps)', () => {
    for (const limit of [0, 1, 5, 1023, 1024, 1025, 3000]) {
      for (const used of [0, 1, 4, 1022, 1023, 1024, 2047, 2999, 3000]) {
        if (used > limit) continue;
        for (const n of [0, 1, 2, 3, 1023, 1024, 1025, 4000]) {
          const literal = new RouteSearchWorkGuard('Default', limit);
          const bulk = new RouteSearchWorkGuard('Default', limit);
          literal.used = used;
          bulk.used = used;
          let literalError: unknown;
          let bulkError: unknown;
          try {
            for (let i = 0; i < n; i++) literal.step();
          } catch (error) {
            literalError = error;
          }
          try {
            bulk.stepN(n);
          } catch (error) {
            bulkError = error;
          }
          expect((bulkError as Error | undefined)?.message).toBe(
            (literalError as Error | undefined)?.message
          );
          expect(bulk.used).toBe(literal.used);
        }
      }
    }
  });

  it('refuses an overflow without charging it (TestRouteSearchGuardRejectsOverflow)', () => {
    const guard = new RouteSearchWorkGuard('Default', Number.MAX_SAFE_INTEGER);
    guard.used = Number.MAX_SAFE_INTEGER;
    expect(() => guard.step()).toThrow(RouteSearchWorkLimitError);
    expect(guard.used).toBe(Number.MAX_SAFE_INTEGER);
    guard.used = 0;
    expect(() => guard.reserveProduct(Number.MAX_SAFE_INTEGER, 2)).toThrow(
      'route-search work arithmetic overflow'
    );
    expect(guard.used).toBe(0);
    expect(() => guard.reserveSum(Number.MAX_SAFE_INTEGER, 1)).toThrow(
      'route-search work arithmetic overflow'
    );
    expect(guard.used).toBe(0);
  });

  it('defers its charge to the stage guard until it finishes', () => {
    const stage = { defersSearchWork: true, used: 0, step() {}, remaining: () => Infinity };
    const charged: number[] = [];
    const aggregate = { ...stage, add: (units: number) => void charged.push(units) };
    const guard = new RouteSearchWorkGuard('Default', MAX_ROUTE_SEARCH_WORK_UNITS, aggregate);
    guard.step();
    guard.add(4);
    expect(charged).toStrictEqual([]);
    guard.finish();
    guard.finish();
    expect(charged).toStrictEqual([5]);
  });
});

describe('route search index', () => {
  it("rebuilding the shared lines for another OVG drops the old OVG's point classes", () => {
    const shared = newOVGRouterShared();
    const first = routingTestGraph(100, 100);
    const ovg = buildOVGFromGraph(first.graph, []);
    newSharingOVGEdgeRouter(
      new RouteSearchWorkGuard('Default', MAX_ROUTE_SEARCH_WORK_UNITS),
      ovg,
      first.graph,
      [],
      [],
      shared
    );
    expect(shared.classes?.ovg).toBe(ovg);
    const other = buildOVGFromGraph(routingTestGraph(200, 0).graph, []);
    newSharedOVGCrossingIndex(other, shared, new RouteSearchWorkGuard('Default', 1e9));
    expect(shared.classes).toBeUndefined();
  });

  // Go's slots are positions in the OVG's edges as the router found them; an edge the OVG
  // gains afterwards (#1476's routeAdditionalEdges connects some) has slot -1 and the maps
  // answer for it.
  it('answers from the maps for an edge added after the router was made', () => {
    const { graph } = routingTestGraph(100, 100);
    const ovg = buildOVGFromGraph(graph, []);
    const router = newRouter('Default', ovg, graph, [], []);
    const a = ovg.nodes[0] as OVGNode;
    const b = ovg.nodes[1] as OVGNode;
    const late = connectOVG(ovg, a, b) as OVGEdge;
    expect(ovg.edges.at(-1)).toBe(late);
    const route = { gEdge: undefined } as unknown as Route;
    expect(router.index.isNearbyEdge(late)).toBe(false);
    router.index.markNearbyEdge(late);
    router.index.addOverlappingRoute(late, route);
    router.crossings.markCrossed(late);
    expect(router.index.isNearbyEdge(late)).toBe(true);
    expect(router.index.overlappingRoutesOf(late)).toStrictEqual([route]);
    expect(router.crossings.isCrossed(late)).toBe(true);
    expect(router.crossings.crossedOther?.has(late)).toBe(true);
  });

  // The slot and class lookups answer as the maps they replace: the same route lists in the
  // same order per point (coincident nodes, -0 and +0, points of no OVG node), and the same
  // edge memberships (edges outside the OVG's list too). Go draws from seed 17 of math/rand.
  it('matches the maps (TestRouteSearchIndexMatchesMaps)', () => {
    const random = new GoRand(17n);
    const coordinate = (): number => {
      const r = random.intn(8);
      if (r === 0) return -0;
      if (r === 1) return 0;
      return random.intn(6) * 10;
    };
    const failures: string[] = [];
    for (let trial = 0; trial < 100; trial++) {
      const ovg = newOVG([]);
      const count = 5 + random.intn(30);
      for (let i = 0; i < count; i++) {
        const node = newOVGNode(newPoint(coordinate(), coordinate()));
        // An unchecked node may coincide with an earlier one.
        if (random.intn(5) === 0) addOVGNodeUnchecked(ovg, node);
        else addOVGNode(ovg, node);
      }
      ovg.nodes.forEach((node, i) => {
        node.index = i;
      });
      for (let i = 0; i < 2 * ovg.nodes.length; i++) {
        const a = ovg.nodes[random.intn(ovg.nodes.length)] as OVGNode;
        const b = ovg.nodes[random.intn(ovg.nodes.length)] as OVGNode;
        connectOVG(ovg, a, b);
      }
      const foreign: OVGEdge[] = [newOVGEdge(ovg.nodes[0] as OVGNode, ovg.nodes.at(-1) as OVGNode)];
      const first = ovg.edges[0];
      if (first !== undefined) {
        // The index of an OVG edge, but not that edge.
        const impostor = newOVGEdge(first.from, first.to);
        impostor.index = first.index;
        foreign.push(impostor);
      }
      // A node outside the OVG whose index points at an OVG node.
      const stray = newOVGNode(newPoint(coordinate(), coordinate()));
      const crossings = new OVGCrossingIndex(ovg, [], []);
      const index = new RouteSearchIndex(newOVGPointClasses(ovg), crossings.edges);
      const pointRoutes = new PointMap<Route[]>();
      const nearby = new Set<OVGEdge>();
      const overlapping = new Map<OVGEdge, Route[]>();
      const crossed = new Set<OVGEdge>();
      const allEdges = [...ovg.edges, ...foreign];
      const pickEdge = () => allEdges[random.intn(allEdges.length)] as OVGEdge;
      for (let i = 0; i < 200; i++) {
        const route = { gEdge: undefined } as unknown as Route;
        const r = random.intn(4);
        if (r === 0) {
          let point: Point = { ...(ovg.nodes[random.intn(ovg.nodes.length)] as OVGNode).point };
          if (random.intn(4) === 0) point = { x: coordinate() + 5, y: coordinate() };
          index.addRouteAtPoint(point, route);
          const list = pointRoutes.get(point);
          if (list === undefined) pointRoutes.set(point, [route]);
          else list.push(route);
        } else if (r === 1) {
          const edge = pickEdge();
          index.markNearbyEdge(edge);
          nearby.add(edge);
        } else if (r === 2) {
          const edge = pickEdge();
          index.addOverlappingRoute(edge, route);
          overlapping.set(edge, [...(overlapping.get(edge) ?? []), route]);
        } else {
          const edge = pickEdge();
          crossings.markCrossed(edge);
          crossed.add(edge);
        }
      }
      const same = (a: readonly Route[], b: readonly Route[] | undefined) =>
        a.length === (b?.length ?? 0) && a.every((route, i) => route === b?.[i]);
      for (const node of [...ovg.nodes, stray]) {
        if (!same(index.routesAtNode(node), pointRoutes.get(node.point))) {
          failures.push(`trial ${trial}: routes at node`);
        }
      }
      for (let i = 0; i < 50; i++) {
        const point = { x: coordinate() + random.intn(2) * 5, y: coordinate() };
        if (!same(index.routesAtPoint(point), pointRoutes.get(point))) {
          failures.push(`trial ${trial}: routes at point`);
        }
      }
      if (index.hasPointRoutes() !== pointRoutes.size > 0) failures.push(`trial ${trial}: has`);
      for (const edge of allEdges) {
        if (
          index.isNearbyEdge(edge) !== nearby.has(edge) ||
          crossings.isCrossed(edge) !== crossed.has(edge) ||
          !same(index.overlappingRoutesOf(edge), overlapping.get(edge))
        ) {
          failures.push(`trial ${trial}: edge memberships`);
        }
      }
      const crossedCount =
        crossings.crossedSlots.filter(Boolean).length + (crossings.crossedOther?.size ?? 0);
      if (crossedCount !== crossed.size) failures.push(`trial ${trial}: crossed count`);
    }
    expect(failures).toStrictEqual([]);
  });
});

/** Go's `randomRoutingGraph`: nodes on a coarse grid without overlaps, random pairs joined. */
function randomRoutingGraph(random: GoRand, size: number): Graph {
  const graph = newGraph();
  const used = new Set<string>();
  const nodes: Node[] = [];
  for (let id = 1; nodes.length < size; id++) {
    const cell = [random.intn(6), random.intn(6)] as const;
    if (used.has(`${cell[0]},${cell[1]}`)) continue;
    used.add(`${cell[0]},${cell[1]}`);
    const node = newNode(id, 8 + random.intn(3) * 4, 8 + random.intn(3) * 4);
    node.topLeft = newPoint(cell[0] * 40, cell[1] * 40);
    addNewNodeToContainer(graph, undefined, node);
    nodes.push(node);
  }
  const edges = size + random.intn(size);
  for (let i = 0; i < edges; i++) {
    const a = nodes[random.intn(nodes.length)] as Node;
    const b = nodes[random.intn(nodes.length)] as Node;
    if (a !== b) connect(graph, a, b);
  }
  return graph;
}

describe('route search scratch', () => {
  // A released scratch holds no search state, so a router that searched leaves nothing for
  // the next. Go draws from seed 11 of math/rand.
  it('is clean after release (TestRouteSearchScratchCleanAfterRelease)', () => {
    const random = new GoRand(11n);
    for (let trial = 0; trial < 20; trial++) {
      const graph = randomRoutingGraph(random, 3 + random.intn(10));
      const ovg = buildOVGFromGraph(graph, []);
      const router = newRouter('Default', ovg, graph, [], graph.edges);
      for (const edge of graph.edges) expect(search(router, edge).nodes.length).toBeGreaterThan(1);
      releaseSearchScratch(router.scratch);
      const { scratch } = router;
      expect(scratch.verticalHops).toStrictEqual([]);
      expect(scratch.horizontalHops).toStrictEqual([]);
      expect(scratch.nodeContext).toStrictEqual([]);
      expect(scratch.touchedNodes).toStrictEqual([]);
      expect(scratch.queue.empty()).toBe(true);
    }
  });
});
