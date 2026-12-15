// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/fan_ports_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/fan_ports_test.go (d2 411e9ce52).
import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { newHierarchy } from '../layoutgraph/hierarchy.ts';
import { newNode } from '../layoutgraph/node.ts';
import { orderHierarchyFanPorts } from './fan-ports.ts';
import { MAX_ROUTE_STAGE_WORK_UNITS, RouteWorkGuard } from './route-stage-guard.ts';
import { pointsAt } from './swap-ports-points.ts';

const LEAF_X = [120, 75, 160];

describe('orderHierarchyFanPorts (TestHierarchyFanPortsRetainSharedPortsAndAvoidUnrelatedObstacles)', () => {
  for (const extra of [false, true]) {
    it(extra ? 'additional obstacle' : 'isolated fan', () => {
      const g = newGraph();
      const hierarchy = newHierarchy();
      const hub = addNode(g, newNode(1, 40, 40));
      hub.topLeft = newPoint(0, 0);
      hub.hierarchy = hierarchy;
      // The farthest leaf shares the lower port with the nearest. An edge leaving the middle
      // port crosses the line to the far leaf.
      const edges: Edge[] = [];
      [10, 30, 30].forEach((y, i) => {
        const x = LEAF_X[i] as number;
        const leaf = addNode(g, newNode(i + 2, 20, 20));
        leaf.topLeft = newPoint(x - 10, 90);
        leaf.hierarchy = hierarchy;
        const edge = connect(g, leaf, hub);
        edge.points = [newPoint(x, 90), newPoint(x, y), newPoint(40, y)];
        edges.push(edge);
      });
      if (extra) addNode(g, newNode(5, 10, 10)).topLeft = newPoint(125, 5);
      const guard = new RouteWorkGuard('fan', MAX_ROUTE_STAGE_WORK_UNITS);
      expect(orderHierarchyFanPorts(hub, Orientation.Right, edges, guard)).toBe(!extra);
      hub.edges.forEach((edge, i) => {
        const want = (extra ? [10, 30, 30] : [30, 30, 10])[i];
        const [p, bend, end] = pointsAt(edge, hub);
        expect([p.y, bend.y, end.x, end.y]).toStrictEqual([want, want, LEAF_X[i], 90]);
      });
    });
  }
});
