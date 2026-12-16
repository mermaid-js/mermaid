// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/routing_cancellation_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/routing_cancellation_test.go and
// graph_test.go (d2 411e9ce52): the tests of the straight line and the quick route that are not
// about cancellation (`TestRouteLineReturnsPorts`,
// `TestRouteLineIgnoresNonOverlappingEdgesWhenCheckingSharedRoutes`,
// `TestQuickRouteMissAndCancellation` without its cancelled half,
// `TestQuickRoutePreservesOrdinaryFallback`, `TestHasSharpAngleToBorder`). The straight-edge
// fallback stage is #1477's, `TestRouteEdges` routes a whole graph (#1476).
import { describe, expect, it } from 'vitest';
import { isDiagonal } from '../geo/orientation-methods.ts';
import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import { INVALID_CANDIDATE } from '../layoutgraph/errors.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import {
  MIN_ARROWHEAD_CLEARANCE,
  MIN_ROUTE_NODE_CLEARANCE,
} from '../layoutgraph/geometry-policy.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import { distanceTo, orientation } from '../layoutgraph/node-geometry.ts';
import { hasSharpAngleToBorder, routeLine, routeLineGuarded } from './coordinator-route-line.ts';
import type { RouteLine } from './coordinator-route-line.ts';
import { buildOVGFromGraph } from './ovg-build.ts';
import { quickRoute } from './ovg-edge-router-quick.ts';
import { newSharingOVGEdgeRouter } from './ovg-edge-router.ts';
import { MAX_ROUTE_SEARCH_WORK_UNITS, RouteSearchWorkGuard } from './route-search-guard.ts';
import { MAX_ROUTE_STAGE_WORK_UNITS, RouteWorkGuard } from './route-stage-guard.ts';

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

const asLine = (line: RouteLine | string): RouteLine => {
  if (typeof line === 'string') throw new Error(line);
  return line;
};

describe('routeLine', () => {
  it('returns ports and a cost (TestRouteLineReturnsPorts)', () => {
    const { graph, edge } = routingTestGraph(200, 0);
    const line = asLine(routeLine(graph, edge, graph.edges, undefined));
    expect(line.cost).toBeGreaterThan(0);
  });

  it.each([false, true])(
    'shares a route only with the edges on its segment (guarded: %s)',
    (guarded) => {
      // Go's TestRouteLineIgnoresNonOverlappingEdgesWhenCheckingSharedRoutes.
      const graph = newGraph();
      const from = add(graph, 1, 100, 100, 0, 0);
      const to = add(graph, 2, 100, 100, 300, 0);
      const candidate = connect(graph, from, to);
      candidate.targetArrowhead = 'triangle';
      const sharedTarget = add(graph, 3, 100, 100, 200, 300);
      const shareable = connect(graph, from, sharedTarget);
      shareable.targetArrowhead = 'triangle';
      shareable.points = [newPoint(100, 50), newPoint(250, 50), newPoint(250, 300)];
      const unrelatedFrom = add(graph, 4, 100, 100, 0, 500);
      const unrelatedTo = add(graph, 5, 100, 100, 300, 500);
      const unrelated = connect(graph, unrelatedFrom, unrelatedTo);
      unrelated.points = [newPoint(100, 550), newPoint(300, 550)];
      const line = asLine(
        guarded
          ? routeLineGuarded(
              graph,
              candidate,
              graph.edges,
              undefined,
              new RouteWorkGuard('route-line overlap test', MAX_ROUTE_STAGE_WORK_UNITS)
            )
          : routeLine(graph, candidate, graph.edges, undefined)
      );
      expect([line.fromPort, line.toPort]).toStrictEqual([newPoint(100, 50), newPoint(300, 50)]);
    }
  );

  it('is no candidate between overlapping nodes', () => {
    const { graph, edge } = routingTestGraph(0, 0);
    expect(routeLine(graph, edge, graph.edges, undefined)).toBe(INVALID_CANDIDATE);
  });

  it('knows a sharp angle to a border (TestHasSharpAngleToBorder)', () => {
    expect(hasSharpAngleToBorder(newPoint(0, 0), newPoint(20, 20), Orientation.Right)).toBe(false);
    expect(hasSharpAngleToBorder(newPoint(0, 10), newPoint(20, 0), Orientation.Top)).toBe(true);
    expect(hasSharpAngleToBorder(newPoint(20, 10), newPoint(0, 0), Orientation.Top)).toBe(true);
  });
});

describe('quickRoute', () => {
  const router = (graph: Graph) =>
    newSharingOVGEdgeRouter(
      new RouteSearchWorkGuard('Default', MAX_ROUTE_SEARCH_WORK_UNITS),
      buildOVGFromGraph(graph, []),
      graph,
      [],
      graph.edges,
      undefined
    );

  it('misses far nodes (TestQuickRouteMissAndCancellation)', () => {
    const { graph, edge } = routingTestGraph(100, 100);
    const o = orientation(edge.from, edge.to);
    expect(quickRoute(router(graph), edge, false, o)).toBeUndefined();
  });

  it('leaves a blocked line to the search (TestQuickRoutePreservesOrdinaryFallback)', () => {
    const { graph, edge } = routingTestGraph(70, 0);
    add(graph, 3, 20, 80, 45, -20);
    const o = orientation(edge.from, edge.to);
    const distance = distanceTo(edge.from, edge.to, true);
    // The graph takes the quick route's path.
    expect(isDiagonal(o)).toBe(false);
    expect(distance).toBeLessThan(2 * (MIN_ROUTE_NODE_CLEARANCE + 1));
    expect(distance).toBeGreaterThan(MIN_ARROWHEAD_CLEARANCE);
    expect(quickRoute(router(graph), edge, false, o)).toBeUndefined();
  });

  it('joins close facing nodes by a straight line', () => {
    const { graph, edge } = routingTestGraph(70, 0);
    const found = quickRoute(router(graph), edge, false, orientation(edge.from, edge.to));
    expect(found?.nodes.map((n) => n.point)).toStrictEqual([
      newPoint(20, 20),
      newPoint(40, 20),
      newPoint(70, 20),
      newPoint(90, 20),
    ]);
  });
});
