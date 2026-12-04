// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/edge_simplify_safety_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/edge_simplify_safety_test.go
// (d2 411e9ce52), with direct specs of the branches it does not reach. No case of TALA's
// testdata changes the graph at `SimplifyEdgeRoutes`, so these are the stage's proof. The
// stage's rollback tests are in post_route_atomicity_test.go, ported with the other stages.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { addNodeUnchecked, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { WorkLimitError } from '../limits/work.ts';
import {
  findIntersectionPoint,
  isHorizontalSegment,
  isVerticalSegment,
  lineIntersectsUnrelatedNode,
  orthogonalSegmentEntersNode,
  sameRouteDirection,
  routingSimplifyEdgeRoutes,
  simplifyEdgeRoutesWithLimit,
  simplifyPoints,
} from './edge-simplify.ts';
import { MAX_ROUTE_STAGE_WORK_UNITS, RouteWorkGuard } from './route-stage-guard.ts';

const P = newPoint;

function placed(g: Graph, id: number, x: number, y: number, w: number, h: number): Node {
  const node = newNode(id, w, h);
  addNodeUnchecked(g, node);
  node.topLeft = P(x, y);
  return node;
}

/** Go's `captureExactRouteTest`: the route array and each point's value. */
function capture(edge: Edge): () => void {
  const route = edge.points;
  const values = route.map((p) => ({ ...p }));
  return () => {
    expect(edge.points).toBe(route);
    expect(edge.points.map((p) => ({ ...p }))).toStrictEqual(values);
  };
}

function transposeGraph(g: Graph): void {
  for (const n of g.nodes) {
    const tl = n.topLeft as Point;
    [tl.x, tl.y] = [tl.y, tl.x];
    [n.width, n.height] = [n.height, n.width];
  }
  for (const edge of g.edges) for (const p of edge.points) [p.x, p.y] = [p.y, p.x];
}

type Obstruction = 'node' | 'edge' | 'target approach' | 'clear';

function legsGraph(obstruction: Obstruction): [Graph, Edge] {
  const g = newGraph();
  const from = placed(g, 1, 0, 0, 40, 40);
  const to = placed(g, 2, 240, 50, 40, 40);
  const e = connect(g, from, to);
  e.points = [P(40, 20), P(80, 20), P(80, 120), P(200, 120), P(200, 70), P(240, 70)];
  if (obstruction === 'node') placed(g, 3, 190, 35, 20, 20);
  if (obstruction === 'edge') {
    const a = placed(g, 3, 140, 40, 10, 10);
    const b = placed(g, 4, 210, 40, 10, 10);
    connect(g, a, b).points = [P(150, 45), P(210, 45)];
  }
  if (obstruction === 'target approach') {
    to.topLeft = P(180, 30);
    e.points = e.points.slice(0, 5);
  }
  return [g, e];
}

describe('SimplifyEdgeRoutes', () => {
  describe('checks both replacement legs (TestSimplifyChecksBothReplacementLegs)', () => {
    for (const transpose of [false, true]) {
      for (const obstruction of ['node', 'edge', 'target approach', 'clear'] as const) {
        it(`${obstruction}/${transpose ? 'vertical' : 'horizontal'}`, () => {
          const [g, e] = legsGraph(obstruction);
          if (transpose) transposeGraph(g);
          const restored = capture(e);
          routingSimplifyEdgeRoutes(g);
          if (obstruction === 'clear') expect(e.points).toHaveLength(4);
          else restored();
        });
      }
    }
  });

  it('checks an obstacle that contains the new bend (TestSimplifyChecksObstacleContainingNewBend)', () => {
    const g = newGraph();
    const from = placed(g, 1, 1_000, 1_000, 10, 10);
    const to = placed(g, 2, 2_000, 2_000, 10, 10);
    const e = connect(g, from, to);
    e.points = [P(0, 0), P(10, 0), P(10, 10), P(20, 10), P(20, 0)];
    placed(g, 3, 16, -4, 8, 8);
    const restored = capture(e);
    routingSimplifyEdgeRoutes(g);
    restored();
  });

  it('turns the clear S into an L that keeps the end points', () => {
    const [g, e] = legsGraph('clear');
    const [first, , , , , last] = e.points;
    routingSimplifyEdgeRoutes(g);
    expect(e.points).toStrictEqual([P(40, 20), P(200, 20), P(200, 70), P(240, 70)]);
    expect(e.points[0]).toBe(first);
    expect(e.points[3]).toBe(last);
  });

  it('simplifies again until nothing changes, one shape per pass', () => {
    const g = newGraph();
    const from = placed(g, 1, -100, -100, 10, 10);
    const to = placed(g, 2, 1_000, 1_000, 10, 10);
    const e = connect(g, from, to);
    // Two S shapes one after another.
    e.points = [
      P(0, 0),
      P(10, 0),
      P(10, 10),
      P(20, 10),
      P(20, 0),
      P(30, 0),
      P(30, 10),
      P(40, 10),
      P(40, 0),
    ];
    const guard = new RouteWorkGuard('test', MAX_ROUTE_STAGE_WORK_UNITS);
    // The L's bend falls on p5, which Go keeps twice.
    expect(simplifyPoints(g, e, guard)).toStrictEqual([
      P(0, 0),
      P(20, 0),
      P(20, 0),
      P(30, 0),
      P(30, 10),
      P(40, 10),
      P(40, 0),
    ]);
    routingSimplifyEdgeRoutes(g);
    expect(e.points.length).toBeLessThan(6);
  });

  it('leaves a route of fewer than five points', () => {
    const g = newGraph();
    const e = connect(g, placed(g, 1, 0, 0, 10, 10), placed(g, 2, 100, 0, 10, 10));
    e.points = [P(10, 5), P(50, 5), P(50, 6), P(100, 6)];
    const guard = new RouteWorkGuard('test', MAX_ROUTE_STAGE_WORK_UNITS);
    expect(simplifyPoints(g, e, guard)).toBe(e.points);
    expect(guard.used).toBe(1);
  });

  it('rolls the routes back when it runs out of work after a change', () => {
    // The smallest limit that passes; one unit less fails in the pass after the change.
    let limit = 1;
    for (;;) {
      const [g] = legsGraph('clear');
      try {
        simplifyEdgeRoutesWithLimit(g, limit);
        break;
      } catch (error) {
        expect(error).toBeInstanceOf(WorkLimitError);
        limit++;
      }
    }
    const [g, e] = legsGraph('clear');
    const restored = capture(e);
    expect(() => simplifyEdgeRoutesWithLimit(g, limit - 1)).toThrow(WorkLimitError);
    restored();
    simplifyEdgeRoutesWithLimit(g, limit);
    expect(e.points).toHaveLength(4);
  });
});

describe('segment helpers', () => {
  it('finds the intersection of a horizontal and a vertical segment only', () => {
    expect(findIntersectionPoint(P(0, 0), P(10, 0), P(5, 5), P(5, 9))).toStrictEqual(P(5, 0));
    expect(findIntersectionPoint(P(0, 0), P(0, 10), P(5, 5), P(9, 5))).toStrictEqual(P(0, 5));
    expect(findIntersectionPoint(P(0, 0), P(10, 0), P(5, 5), P(9, 5))).toBeUndefined();
    expect(isHorizontalSegment(P(0, 1), P(5, 1))).toBe(true);
    expect(isVerticalSegment(P(0, 1), P(5, 1))).toBe(false);
  });

  it('compares signed directions', () => {
    expect(sameRouteDirection(P(0, 0), P(10, 0), P(5, 5), P(6, 5))).toBe(true);
    expect(sameRouteDirection(P(0, 0), P(10, 0), P(6, 5), P(5, 5))).toBe(false);
    expect(sameRouteDirection(P(0, 0), P(10, 0), P(5, 5), P(5, 5))).toBe(false);
    expect(sameRouteDirection(P(0, 0), P(10, 0), P(5, 5), P(6, 6))).toBe(false);
  });

  it('tests the open interior of a node, and counts a diagonal as entering', () => {
    const g = newGraph();
    const node = placed(g, 1, 0, 0, 10, 10);
    expect(orthogonalSegmentEntersNode(node, P(-5, 5), P(15, 5))).toBe(true);
    expect(orthogonalSegmentEntersNode(node, P(-5, 0), P(15, 0))).toBe(false);
    expect(orthogonalSegmentEntersNode(node, P(5, -5), P(5, 15))).toBe(true);
    expect(orthogonalSegmentEntersNode(node, P(10, -5), P(10, 15))).toBe(false);
    expect(orthogonalSegmentEntersNode(node, P(20, 20), P(30, 30))).toBe(true);
  });

  it('skips ancestor containers, unplaced and empty nodes', () => {
    const g = newGraph();
    const container = placed(g, 1, 0, 0, 100, 100);
    container.isContainer = true;
    const a = placed(g, 2, 10, 10, 10, 10);
    const b = placed(g, 3, 70, 10, 10, 10);
    a.container = container;
    b.container = container;
    addNodeUnchecked(g, newNode(4, 10, 10));
    placed(g, 5, 40, 0, 0, 30);
    const e = connect(g, a, b);
    const guard = new RouteWorkGuard('test', MAX_ROUTE_STAGE_WORK_UNITS);
    expect(lineIntersectsUnrelatedNode(g, e, P(20, 15), P(70, 15), guard)).toBe(false);
    // The end's own node, entered from its far side.
    expect(lineIntersectsUnrelatedNode(g, e, P(20, 15), P(90, 15), guard)).toBe(true);
  });
});
