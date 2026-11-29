// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/slingshot_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/slingshot_test.go (d2 411e9ce52).
import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { buildOVGFromGraph } from './ovg-build.ts';
import { newSharingOVGEdgeRouter } from './ovg-edge-router.ts';
import { addOVGNode, connectOVG, newOVG } from './ovg.ts';
import { newOVGNode } from './ovg-node.ts';
import { MAX_ROUTE_SEARCH_WORK_UNITS, RouteSearchWorkGuard } from './route-search-guard.ts';
import { fillPathGuarded } from './slingshot-flight.ts';
import { preferLaunchingVertically, slingshot } from './slingshot.ts';
import type { OVGEdgeRouter } from './ovg-edge-router.ts';
import type { Edge } from '../layoutgraph/edge.ts';

function add(g: Graph, id: number, w: number, h: number, x: number, y: number): Node {
  const node = newNode(id, w, h);
  node.topLeft = newPoint(x, y);
  addNewNodeToContainer(g, undefined, node);
  return node;
}

const router = (g: Graph): OVGEdgeRouter =>
  newSharingOVGEdgeRouter(
    new RouteSearchWorkGuard('Default', MAX_ROUTE_SEARCH_WORK_UNITS),
    buildOVGFromGraph(g, []),
    g,
    [],
    g.edges,
    undefined
  );

describe('slingshot', () => {
  it('prefers the launch that keeps clear of other neighbours (TestPreferLaunchingVertically)', () => {
    const g = newGraph();
    const a = add(g, 1, 5, 5, 10, 10);
    const b = add(g, 2, 5, 5, 20, 20);
    expect(preferLaunchingVertically(a, b, Orientation.TopLeft).isStrong).toBe(false);
    connect(g, a, b);
    const c = add(g, 3, 5, 5, 10, 20);
    connect(g, a, c);
    expect(preferLaunchingVertically(a, b, Orientation.TopLeft)).toStrictEqual({
      preferred: false,
      isStrong: true,
    });
    c.topLeft = newPoint(20, 10);
    expect(preferLaunchingVertically(a, b, Orientation.TopLeft)).toStrictEqual({
      preferred: true,
      isStrong: true,
    });
  });

  it('fills the straight path to the anchor (TestFillPath)', () => {
    const g = newGraph();
    add(g, 1, 4, 4, 10, 10);
    add(g, 2, 4, 4, 20, 20);
    const ovg = newOVG(g.nodes);
    const at = (x: number, y: number) => addOVGNode(ovg, newOVGNode(newPoint(x, y)));
    const aCenter = at(12, 12);
    const aPort = at(12, 14);
    const inPathNode = at(12, 16);
    const notInPathNode = at(10, 16);
    const bPort = at(20, 22);
    const bCenter = at(22, 22);
    const anchor = at(12, 22);
    connectOVG(ovg, aCenter, aPort);
    connectOVG(ovg, aPort, inPathNode);
    connectOVG(ovg, aPort, notInPathNode);
    connectOVG(ovg, inPathNode, anchor);
    connectOVG(ovg, anchor, bPort);
    connectOVG(ovg, bPort, bCenter);
    const work = new RouteSearchWorkGuard('Default', MAX_ROUTE_SEARCH_WORK_UNITS);
    const got = fillPathGuarded({ work } as OVGEdgeRouter, aPort, anchor);
    expect(got?.map((n) => n.point)).toStrictEqual([aPort.point, inPathNode.point]);
  });

  it('finds L routes, then S routes, then none (TestSlingshot)', () => {
    const g = newGraph();
    const a = add(g, 1, 40, 40, 0, 0);
    const b = add(g, 2, 40, 40, 100, 100);
    connect(g, a, b);
    const edge = g.edges[0] as Edge;
    // On its own.
    const distance = slingshot(router(g), edge).distance;
    expect(distance).toBeGreaterThan(0);
    // With one side blocked.
    add(g, 3, 10, 40, 80, 0);
    expect(slingshot(router(g), edge).distance).toBe(distance);
    // Both sides blocked: an S route, which costs more.
    add(g, 4, 10, 40, 0, 80);
    expect(slingshot(router(g), edge).distance).toBeGreaterThan(distance);
    // Every slingshot route blocked.
    add(g, 5, 1000, 10, 0, 20);
    expect(slingshot(router(g), edge).distance).toBe(Infinity);
  });
});
