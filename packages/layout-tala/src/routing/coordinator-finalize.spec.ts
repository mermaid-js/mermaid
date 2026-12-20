// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/route_search_resource_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/route_search_resource_test.go
// (d2 411e9ce52): `TestRouteFinalizationWorkLimitIsAtomic` and
// `TestRouteFinalizationRejectsMalformedSelectedSetAtomically` (without its nil route: a
// route is never nil here). The reordering of parallel routes has no Go unit test; the stage
// snapshots run it, and the last test here pins what it does.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { InvariantError } from '../invariant/errors.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import { finalizeSelectedRoutes, reorderSelectedRoutes } from './coordinator-finalize.ts';
import { DEFAULT_FLAVOR } from './coordinator-flavors.ts';
import { buildOVGFromGraph } from './ovg-build.ts';
import { search } from './ovg-edge-router-search.ts';
import { newSharingOVGEdgeRouter } from './ovg-edge-router.ts';
import { newOVGNode } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import type { Route } from './route.ts';
import {
  MAX_ROUTE_SEARCH_WORK_UNITS,
  RouteSearchWorkGuard,
  RouteSearchWorkLimitError,
} from './route-search-guard.ts';

function add(g: Graph, id: number, w: number, h: number, x: number, y: number) {
  const node = newNode(id, w, h);
  node.topLeft = newPoint(x, y);
  addNewNodeToContainer(g, undefined, node);
  return node;
}

/** Go's `newRoutingTestGraph`. */
function routingTestGraph(targetX: number, targetY: number): { graph: Graph; edge: Edge } {
  const graph = newGraph();
  const source = add(graph, 1, 40, 40, 0, 0);
  const target = add(graph, 2, 40, 40, targetX, targetY);
  return { graph, edge: connect(graph, source, target) };
}

const unlimited = (): RouteSearchWorkGuard =>
  new RouteSearchWorkGuard(DEFAULT_FLAVOR, MAX_ROUTE_SEARCH_WORK_UNITS);

const lineRoute = (edge: Edge, points: [number, number][]): Route => {
  const ovgNodes = points.map(([x, y]) => newOVGNode(newPoint(x, y)));
  return {
    gEdge: edge,
    ovgNodes,
    fromPort: { ...(ovgNodes[1] as OVGNode).point },
    toPort: { ...(ovgNodes[ovgNodes.length - 2] as OVGNode).point },
  };
};

describe('finalizeSelectedRoutes', () => {
  it('changes no edge when its budget runs out (TestRouteFinalizationWorkLimitIsAtomic)', () => {
    const { graph, edge } = routingTestGraph(100, 100);
    const ovg = buildOVGFromGraph(graph);
    const router = newSharingOVGEdgeRouter(unlimited(), ovg, graph, [], [], undefined);
    const nodes = search(router, edge).nodes;
    const route: Route = {
      gEdge: edge,
      ovgNodes: nodes,
      fromPort: { ...(nodes[1] as OVGNode).point },
      toPort: { ...(nodes[nodes.length - 2] as OVGNode).point },
    };
    const before = edge.points;
    const guard = new RouteSearchWorkGuard(DEFAULT_FLAVOR, 2);
    expect(() => finalizeSelectedRoutes(graph, [route], undefined, guard, false)).toThrow(
      RouteSearchWorkLimitError
    );
    expect(guard.used).toBeGreaterThan(0);
    expect(edge.points).toBe(before);

    finalizeSelectedRoutes(graph, [route], undefined, unlimited(), false);
    expect(edge.points.length).toBeGreaterThanOrEqual(2);
    expect(edge.points[0]).toEqual(route.fromPort);
  });

  it('refuses a malformed selected set and changes nothing (TestRouteFinalizationRejectsMalformedSelectedSetAtomically)', () => {
    const { graph, edge } = routingTestGraph(100, 100);
    const points: Point[] = [newPoint(0, 50), newPoint(100, 50)];
    edge.points = points;
    const route = lineRoute(edge, [
      [0, 50],
      [25, 50],
      [75, 50],
      [100, 50],
    ]);
    const selected = new Set([edge]);
    for (const routes of [[route, route], []]) {
      expect(() => finalizeSelectedRoutes(graph, routes, selected, unlimited(), false)).toThrow(
        InvariantError
      );
      expect(edge.points).toBe(points);
      expect(points).toEqual([newPoint(0, 50), newPoint(100, 50)]);
    }
    // Only the selected edge's route is applied.
    finalizeSelectedRoutes(graph, [route], selected, unlimited(), false);
    expect(edge.points).toEqual([newPoint(25, 50), newPoint(75, 50)]);
  });

  it('needs a guard and a graph', () => {
    const { graph } = routingTestGraph(100, 100);
    expect(() => finalizeSelectedRoutes(graph, [], undefined, undefined, true)).toThrow(
      'selected edge-routing flavor has no work guard'
    );
    expect(() => finalizeSelectedRoutes(undefined, [], undefined, unlimited(), true)).toThrow(
      'selected edge-routing flavor has no graph'
    );
  });

  it('finishes the guard on a failure, so the stage is charged', () => {
    const { graph, edge } = routingTestGraph(100, 100);
    const route = lineRoute(edge, [
      [0, 50],
      [100, 50],
    ]);
    route.ovgNodes.pop();
    const charged: number[] = [];
    const aggregate = {
      defersSearchWork: true,
      step: () => undefined,
      add: (units: number) => void charged.push(units),
      remaining: () => Infinity,
    };
    const guard = new RouteSearchWorkGuard(DEFAULT_FLAVOR, MAX_ROUTE_SEARCH_WORK_UNITS, aggregate);
    expect(() => finalizeSelectedRoutes(graph, [route], undefined, guard, false)).toThrow(
      'selected edge-routing flavor produced an invalid route'
    );
    expect(charged).toEqual([guard.used]);
  });
});

describe('reorderSelectedRoutes', () => {
  it('gives parallel routes the edges in graph order, left to right', () => {
    const graph = newGraph();
    const top = add(graph, 1, 100, 40, 0, 0);
    const bottom = add(graph, 2, 100, 40, 0, 200);
    const first = connect(graph, top, bottom);
    const second = connect(graph, bottom, top);
    // The first edge's route is the right one, and the second edge runs the other way.
    const right = lineRoute(first, [
      [50, 20],
      [75, 40],
      [75, 200],
      [50, 220],
    ]);
    const left = lineRoute(second, [
      [50, 220],
      [25, 200],
      [25, 40],
      [50, 20],
    ]);
    const routes = [right, left];
    reorderSelectedRoutes(graph, routes, unlimited());
    // Sorted by port: `left` then `right`; they get `first` and `second` in that order.
    expect(left.gEdge).toBe(first);
    expect(right.gEdge).toBe(second);
    // Each was reversed to run from its new edge's source.
    expect(left.fromPort).toEqual(newPoint(25, 40));
    expect(left.ovgNodes.map((n) => n.point.y)).toEqual([20, 40, 200, 220]);
    expect(right.fromPort).toEqual(newPoint(75, 200));
    expect(right.ovgNodes.map((n) => n.point.y)).toEqual([220, 200, 40, 20]);
  });

  // Go's order of a bucket compares the first route's source port with the other's source
  // port when both edges leave the same node, and with its target port when they run in
  // opposite directions. Each case below gives another order with the two swapped.
  it('orders parallel routes of one direction by their source ports', () => {
    const graph = newGraph();
    const top = add(graph, 1, 100, 40, 0, 0);
    const bottom = add(graph, 2, 100, 40, 0, 200);
    const first = connect(graph, top, bottom);
    const second = connect(graph, top, bottom);
    const a = lineRoute(first, [
      [50, 20],
      [50, 40],
      [10, 200],
      [50, 220],
    ]);
    const b = lineRoute(second, [
      [50, 20],
      [30, 40],
      [90, 200],
      [50, 220],
    ]);
    reorderSelectedRoutes(graph, [a, b], unlimited());
    // `b` leaves further left, so it gets the first edge.
    expect(b.gEdge).toBe(first);
    expect(a.gEdge).toBe(second);
    expect(b.fromPort).toEqual(newPoint(30, 40));
  });

  it("orders parallel routes of opposite directions by one's source and the other's target port", () => {
    const graph = newGraph();
    const top = add(graph, 1, 100, 40, 0, 0);
    const bottom = add(graph, 2, 100, 40, 0, 200);
    const first = connect(graph, top, bottom);
    const second = connect(graph, bottom, top);
    const down = lineRoute(first, [
      [50, 20],
      [20, 40],
      [20, 200],
      [50, 220],
    ]);
    const up = lineRoute(second, [
      [50, 220],
      [90, 200],
      [10, 40],
      [50, 20],
    ]);
    reorderSelectedRoutes(graph, [up, down], unlimited());
    // Neither is before the other (20 < 10 and 90 < 20 are both false), so they keep their
    // order: `up` gets the first edge and turns round.
    expect(up.gEdge).toBe(first);
    expect(down.gEdge).toBe(second);
    expect(up.fromPort).toEqual(newPoint(10, 40));
    expect(down.fromPort).toEqual(newPoint(20, 200));
  });

  it('orders routes between nodes side by side from top to bottom', () => {
    const graph = newGraph();
    const left = add(graph, 1, 40, 100, 0, 0);
    const right = add(graph, 2, 40, 100, 200, 0);
    const first = connect(graph, left, right);
    const second = connect(graph, left, right);
    const a = lineRoute(first, [
      [20, 50],
      [40, 50],
      [200, 10],
      [220, 50],
    ]);
    const b = lineRoute(second, [
      [20, 50],
      [40, 30],
      [200, 90],
      [220, 50],
    ]);
    reorderSelectedRoutes(graph, [a, b], unlimited());
    expect(b.gEdge).toBe(first);
    expect(a.gEdge).toBe(second);
  });
});
