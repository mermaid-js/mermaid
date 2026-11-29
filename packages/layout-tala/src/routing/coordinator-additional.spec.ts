// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/standalone_router_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/standalone_router_test.go
// (d2 411e9ce52): `TestRouteAdditionalEdgesIndexesInjectedRouteNodes`. The other tests of that
// file and of standalone_table_ports_test.go go through `RouteEdges`, the standalone router,
// which the spec leaves out; the reroute records of the conformance suite check
// `routeAdditionalEdgesWithLimits` against Go, with and without node labels.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { computeCellSize } from '../layoutgraph/graph-cell-size.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { passesThrough } from '../layoutgraph/node-geometry.ts';
import { newNode, setShape } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import {
  routeAdditionalEdgesWithLimits,
  routeAdditionalEdgesWithResourceLimits,
} from './coordinator-additional.ts';
import { defaultOVGBuildLimits } from './ovg-resource.ts';
import { RouteSearchWorkLimitError } from './route-search-guard.ts';

/** Go's `newInjectedRouteNodeIndexGraph`. */
function injectedRouteNodeIndexGraph(): { graph: Graph; selected: Edge; unrelated: Node } {
  const graph = newGraph();
  const add = (id: number, x: number, y: number, width: number, height: number, type: string) => {
    const node = addNode(graph, newNode(id, width, height));
    node.topLeft = newPoint(x, y);
    setShape(node, type);
    return node;
  };
  const n4 = add(4, 782, 21, 62, 61, 'RealSquare');
  add(5, 0, 287, 96, 110, 'Package');
  const n6 = add(6, 265, 261, 88, 87, 'Cylinder');
  const n7 = add(7, 550, 269, 96, 82, 'Package');
  const n8 = add(8, 808, 264, 60, 64, 'Person');
  const fixedReverse = connect(graph, n8, n6);
  fixedReverse.points = [
    newPoint(838, 328),
    newPoint(838, 414),
    newPoint(309, 414),
    newPoint(309, 348),
  ];
  const fixedOther = connect(graph, n7, n4);
  fixedOther.points = [
    newPoint(598, 269),
    newPoint(598, 116),
    newPoint(813, 116),
    newPoint(813, 82),
  ];
  return { graph, selected: connect(graph, n6, n8), unrelated: n7 };
}

describe('routeAdditionalEdges', () => {
  it('indexes the OVG nodes it adds for kept routes (TestRouteAdditionalEdgesIndexesInjectedRouteNodes)', () => {
    const { graph, selected, unrelated } = injectedRouteNodeIndexGraph();
    const kept = graph.edges.filter((edge) => edge !== selected).map((edge) => edge.points);
    computeCellSize(graph);
    const ovg = routeAdditionalEdgesWithLimits(graph, [selected], defaultOVGBuildLimits());
    ovg.nodes.forEach((node, index) => expect(node.index).toBe(index));
    expect(selected.points.length).toBeGreaterThanOrEqual(2);
    for (let index = 1; index < selected.points.length; index++) {
      const from = selected.points[index - 1] as Point;
      expect(passesThrough(unrelated, from, selected.points[index])).toBe(false);
    }
    // The other edges keep their routes, point for point.
    expect(graph.edges.filter((edge) => edge !== selected).map((edge) => edge.points)).toEqual(
      kept
    );
  });

  it('changes no route when a flavor runs out of work', () => {
    const { graph, selected } = injectedRouteNodeIndexGraph();
    computeCellSize(graph);
    expect(() =>
      routeAdditionalEdgesWithResourceLimits(graph, [selected], defaultOVGBuildLimits(), 50)
    ).toThrow(RouteSearchWorkLimitError);
    expect(selected.points).toEqual([]);
  });

  it('plans a chosen loop by rule and keeps the other loop where it is', () => {
    const graph = newGraph();
    const host = addNode(graph, newNode(1, 100, 100));
    host.topLeft = newPoint(0, 0);
    const other = addNode(graph, newNode(2, 100, 100));
    other.topLeft = newPoint(400, 0);
    const keptLoop = connect(graph, host, host);
    const chosen = connect(graph, host, host);
    const line = connect(graph, host, other);
    computeCellSize(graph);
    routeAdditionalEdgesWithLimits(graph, [keptLoop, chosen, line], defaultOVGBuildLimits());
    const first = keptLoop.points.map((p) => ({ ...p }));
    expect(first).toHaveLength(5);
    expect(chosen.points).toHaveLength(5);
    expect(line.points.length).toBeGreaterThanOrEqual(2);
    chosen.points = [];
    routeAdditionalEdgesWithLimits(graph, [chosen], defaultOVGBuildLimits());
    expect(keptLoop.points).toEqual(first);
    expect(chosen.points).toHaveLength(5);
    expect(chosen.points).not.toEqual(first);
  });
});
