// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/edge_routing_stage_resource_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/edge_routing_stage_resource_test.go
// (d2 411e9ce52): `TestRouteStageGraphBoundingBoxMatchesLegacyAndConsumesAggregate` and
// `TestRouteStageGraphBoundingBoxChargesLabelRouteScans`.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { OUTSIDE_BOTTOM_RIGHT, UNLOCKED_MIDDLE } from '../label/edge-positions.ts';
import { UNSET } from '../label/position.ts';
import { boundingBox } from '../layoutgraph/bounds.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Label } from '../layoutgraph/label.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { routeStageGraphBoundingBox } from './route-stage-guard-bounds.ts';
import { RouteStageWorkLimitError, RouteWorkGuard } from './route-stage-guard.ts';

const label = (position: number, width: number, height: number): Label => ({
  text: '',
  position,
  width,
  height,
  positionFixed: false,
});

const unbounded = (): RouteWorkGuard => new RouteWorkGuard('EdgeRouting', Number.MAX_SAFE_INTEGER);

describe('routeStageGraphBoundingBox', () => {
  it("is the graph's bounding box, and charges every scan (TestRouteStageGraphBoundingBoxMatchesLegacyAndConsumesAggregate)", () => {
    const g = newGraph();
    for (let index = 0; index < 8; index++) {
      const node = newNode(index + 1, 20 + index, 15 + index);
      node.topLeft = newPoint(index * 40, (index % 3) * 30);
      node.label = label(OUTSIDE_BOTTOM_RIGHT, 60 + index, 15);
      addNewNodeToContainer(g, undefined, node);
    }
    const edge = connect(g, g.nodes[0] as Node, g.nodes[g.nodes.length - 1] as Node);
    edge.points = [newPoint(0, 0), newPoint(25, -50), newPoint(100, -50), newPoint(300, 60)];
    edge.label = label(UNLOCKED_MIDDLE, 35, 12);
    edge.sourceArrowheadLabel = label(UNSET, 20, 10);
    edge.targetArrowheadLabel = label(UNSET, 22, 11);

    const guard = unbounded();
    expect(routeStageGraphBoundingBox(g, guard)).toEqual(boundingBox(g));
    // Bounds visit each node once and scan the set once for the label extrema. With every
    // node at the root, the origin lookup checks the first owner and then every possible fixed
    // origin. The edge charges its record, one geometry scan, two scans for the label and
    // three for each arrowhead label.
    const nodeUnits = 2 * g.nodes.length + 1 + g.nodes.length;
    const edgeUnits = 1 + (1 + 2 + 3 + 3) * edge.points.length;
    const required = nodeUnits + edgeUnits;
    expect(guard.used).toBe(required);

    const exact = new RouteWorkGuard('EdgeRouting', required);
    routeStageGraphBoundingBox(g, exact);
    expect(exact.used).toBe(required);

    const limited = new RouteWorkGuard('EdgeRouting', required - 1);
    expect(() => routeStageGraphBoundingBox(g, limited)).toThrow(RouteStageWorkLimitError);
  });

  it('charges the route scans of each label (TestRouteStageGraphBoundingBoxChargesLabelRouteScans)', () => {
    const g = newGraph();
    const from = newNode(1, 10, 10);
    const to = newNode(2, 10, 10);
    from.topLeft = newPoint(0, 0);
    to.topLeft = newPoint(100, 0);
    addNewNodeToContainer(g, undefined, from);
    addNewNodeToContainer(g, undefined, to);
    const edge = connect(g, from, to);
    edge.points = [
      newPoint(10, 5),
      newPoint(25, -20),
      newPoint(50, -20),
      newPoint(75, 5),
      newPoint(100, 5),
    ];
    const used = (): number => {
      const guard = unbounded();
      routeStageGraphBoundingBox(g, guard);
      return guard.used;
    };
    const baseline = used();
    const pointCount = edge.points.length;
    edge.label = label(UNLOCKED_MIDDLE, 30, 12);
    expect(used() - baseline).toBe(2 * pointCount);
    edge.label = undefined;
    edge.sourceArrowheadLabel = label(UNSET, 20, 10);
    expect(used() - baseline).toBe(3 * pointCount);
    edge.sourceArrowheadLabel = undefined;
    edge.targetArrowheadLabel = label(UNSET, 20, 10);
    expect(used() - baseline).toBe(3 * pointCount);
  });
});
