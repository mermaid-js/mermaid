// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/loop_router_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/loop_router_test.go and
// loop_router_correctness_test.go (d2 411e9ce52).
import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { OUTSIDE_BOTTOM_RIGHT } from '../label/edge-positions.ts';
import { edgeBoundingBoxValues } from '../layoutgraph/edge-labels.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { enableSeparateCorners, route, routeSelected } from '../loops/loops.ts';
import { portIndices } from '../nodeshape/ports.ts';
import { makeLoopRoute } from './loop-router.ts';
import { buildOVGFromGraph } from './ovg-build.ts';
import type { OVGNode } from './ovg-node.ts';
import type { OVG } from './ovg.ts';

const TRIANGLE = 'triangle';
const NONE = '';

function hostGraph(): { g: Graph; n1: Node } {
  const g = newGraph();
  const n1 = addNode(g, newNode(1, 100, 100));
  n1.topLeft = newPoint(0, 0);
  return { g, n1 };
}

function loop(g: Graph, n: Node, source: string, target: string): Edge {
  const e = connect(g, n, n);
  e.sourceArrowhead = source;
  e.targetArrowhead = target;
  return e;
}

/** The point of the node's `index`-th port on a side. */
function portAt(ovg: OVG, n: Node, side: Orientation, index: number): Point {
  const ports = ovg.ports.get(n) as OVGNode[];
  return (ports[portIndices(n.shape, side)[index] as number] as OVGNode).point;
}

describe('loop routes', () => {
  it('routes nothing on a node without loops (TestNoLoops)', () => {
    const { g, n1 } = hostGraph();
    const n2 = addNode(g, newNode(2, 100, 100));
    n2.topLeft = newPoint(200, 200);
    connect(g, n1, n2);
    expect(route(n1)).toHaveLength(0);
  });

  it('routes one loop from the left to the top (TestRouteLoop)', () => {
    const { g, n1 } = hostGraph();
    connect(g, n1, n1);
    const ovg = buildOVGFromGraph(g);
    const edges = route(n1);
    expect(edges).toHaveLength(1);
    const first = edges[0] as Edge;
    const made = makeLoopRoute(first, first.points, ovg);
    expect(made.gEdge).toBe(g.edges[0]);
    expect(made.ovgNodes).toHaveLength(7);
    expect(made.fromPort).toEqual(portAt(ovg, n1, Orientation.Left, 0));
    expect(made.toPort).toEqual(portAt(ovg, n1, Orientation.Top, 0));
    // The route's nodes share the edge's points; its ports are values.
    expect((made.ovgNodes[1] as OVGNode).point).toBe(first.points[0]);
    expect(made.fromPort).not.toBe(first.points[0]);
  });

  it('gives loops with different arrowheads different corners (TestRouteLoopsWithDifferentArrowheads)', () => {
    const { g, n1 } = hostGraph();
    loop(g, n1, NONE, NONE);
    loop(g, n1, TRIANGLE, TRIANGLE);
    loop(g, n1, TRIANGLE, NONE);
    const ovg = buildOVGFromGraph(g);
    const edges = route(n1);
    const made = edges.map((e) => makeLoopRoute(e, e.points, ovg));
    expect(made[0]?.fromPort).toEqual(portAt(ovg, n1, Orientation.Left, 0));
    expect(made[0]?.toPort).toEqual(portAt(ovg, n1, Orientation.Top, 0));
    expect(made[1]?.fromPort).toEqual(portAt(ovg, n1, Orientation.Top, 2));
    expect(made[1]?.toPort).toEqual(portAt(ovg, n1, Orientation.Right, 0));
    expect(made[2]?.fromPort).toEqual(portAt(ovg, n1, Orientation.Bottom, 0));
    expect(made[2]?.toPort).toEqual(portAt(ovg, n1, Orientation.Left, 2));
  });

  it('nests a later loop around an earlier one (TestRouteLoopsSortedByArea)', () => {
    const { g, n1 } = hostGraph();
    loop(g, n1, NONE, NONE);
    const e2 = loop(g, n1, TRIANGLE, TRIANGLE);
    loop(g, n1, TRIANGLE, NONE);
    const e4 = loop(g, n1, TRIANGLE, NONE);
    const e5 = loop(g, n1, TRIANGLE, TRIANGLE);
    e5.label = {
      text: '',
      position: OUTSIDE_BOTTOM_RIGHT,
      width: 100,
      height: 100,
      positionFixed: false,
    };
    route(n1);
    const area = (e: Edge): number => {
      const { tl, br } = edgeBoundingBoxValues(e);
      return (br.x - tl.x) * (br.y - tl.y);
    };
    expect(area(e4)).toBeGreaterThan(area(e2));
  });

  it('supports all four arrow categories (TestRouteLoopsSupportsAllFourArrowCategories)', () => {
    const { g, n1 } = hostGraph();
    loop(g, n1, TRIANGLE, NONE);
    loop(g, n1, NONE, TRIANGLE);
    loop(g, n1, TRIANGLE, TRIANGLE);
    loop(g, n1, NONE, NONE);
    const routed = route(n1);
    expect(routed).toHaveLength(4);
    const portPairs = new Set<string>();
    for (const edge of routed) {
      expect(edge.points).toHaveLength(5);
      const first = edge.points[0] as Point;
      const last = edge.points[edge.points.length - 1] as Point;
      portPairs.add([first.x, first.y, last.x, last.y].join(','));
    }
    expect(portPairs.size).toBe(4);
  });

  it('gives equal loops the corners in turn once separate corners are enabled', () => {
    const corners = (separate: boolean): string[] => {
      const { g, n1 } = hostGraph();
      const other = addNode(g, newNode(2, 100, 100));
      other.topLeft = newPoint(300, 0);
      connect(g, n1, other);
      loop(g, n1, NONE, TRIANGLE);
      loop(g, n1, NONE, TRIANGLE);
      if (separate) enableSeparateCorners(g);
      // Only the hosts of loops are marked.
      expect(other.separateLoopCorners).toBe(false);
      expect(n1.separateLoopCorners).toBe(separate);
      return route(n1).map((e) => {
        const first = e.points[0] as Point;
        return `${first.x},${first.y}`;
      });
    };
    const nested = corners(false);
    const separated = corners(true);
    expect(nested[0]).toBe(nested[1]);
    expect(separated[0]).not.toBe(separated[1]);
  });

  it('routes only the selected loops and keeps the others (RouteSelected)', () => {
    const { g, n1 } = hostGraph();
    const kept = loop(g, n1, NONE, TRIANGLE);
    const moving = loop(g, n1, TRIANGLE, NONE);
    route(n1);
    const keptPoints = kept.points;
    const before = moving.points;
    expect(routeSelected(n1, new Set([moving]))).toEqual([moving]);
    expect(kept.points).toBe(keptPoints);
    expect(moving.points).not.toBe(before);
    expect(moving.points).toHaveLength(5);
  });
});
