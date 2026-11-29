// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/stage_context_atomicity_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/stage_context_atomicity_test.go
// (d2 411e9ce52): `crosshatchMutationGraph` and `TestCrosshatchWorkLimitIsDeterministicAndAtomic`,
// with direct specs of the stage's branches. No oracle case changes anything at `Crosshatch`
// (harness/unchanging-stages.ts), so these are its proof.
// `TestCrosshatchCancellationAfterRouteMutationRollsBack` has no counterpart (the port has no
// context); the work-limit test covers the same rollback.

import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { ROW } from '../layoutgraph/cluster.ts';
import type { Cluster } from '../layoutgraph/cluster.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { TopologyError } from '../layoutgraph/topology-preflight-errors.ts';
import { captureExactRoute, routeChanged } from './coordinator-spec-helpers.ts';
import { unboundedRouteWork } from './coordinator-route-line.ts';
import {
  routingCrosshatch,
  crosshatchWithWorkLimit,
  externalEdgesForClusterGuarded,
  findLineBorderIntersection,
  groupEdgesByClusterPortGuarded,
} from './coordinator-crosshatch.ts';
import { RouteStageWorkLimitError } from './route-stage-guard.ts';

interface CrosshatchGraph {
  g: Graph;
  first: Edge;
  second: Edge;
  cluster: Cluster;
  nodes: Node[];
}

/** Go's `crosshatchMutationGraph`: two cluster members whose external edges share a port. */
function crosshatchMutationGraph(): CrosshatchGraph {
  const g = newGraph();
  const left = newNode(1, 100, 100);
  const right = newNode(2, 100, 100);
  const externalLeft = newNode(3, 100, 100);
  const externalRight = newNode(4, 100, 100);
  left.topLeft = newPoint(0, 0);
  right.topLeft = newPoint(0, 200);
  externalLeft.topLeft = newPoint(400, 0);
  externalRight.topLeft = newPoint(400, 200);
  const nodes = [left, right, externalLeft, externalRight];
  for (const node of nodes) addNewNodeToContainer(g, undefined, node);

  const vessel = newNode(5, 250, 400);
  vessel.topLeft = newPoint(-50, -50);
  vessel.graph = g;
  const cluster: Cluster = {
    vessel,
    nodes: [left, right],
    arrangement: ROW,
    desiredArrangement: ROW,
    graph: g,
    edgeAbductions: [],
    padding: 0,
    fixedSize: false,
    container: undefined,
  };
  left.cluster = cluster;
  right.cluster = cluster;
  g.clusters.set(vessel, cluster);

  const first = connect(g, left, externalLeft);
  const second = connect(g, right, externalRight);
  // Crosshatch groups by the cluster-side port; the shared port sends both edges through the
  // straight-line conversion.
  first.points = [newPoint(100, 100), newPoint(400, 50)];
  second.points = [newPoint(100, 100), newPoint(400, 250)];
  cluster.edgeAbductions = [
    {
      edge: first,
      originallyFrom: left,
      originallyTo: undefined,
      currentFrom: left,
      currentTo: externalLeft,
    },
    {
      edge: second,
      originallyFrom: right,
      originallyTo: undefined,
      currentFrom: right,
      currentTo: externalRight,
    },
  ];
  return { g, first, second, cluster, nodes };
}

function succeeds(limit: number): boolean {
  try {
    crosshatchWithWorkLimit(crosshatchMutationGraph().g, limit);
    return true;
  } catch {
    return false;
  }
}

describe('Crosshatch (coordinator.go)', () => {
  it('straightens the external edges that share a port', () => {
    const { g, first, second } = crosshatchMutationGraph();
    routingCrosshatch(g);
    expect(first.points).toStrictEqual([newPoint(100, 50), newPoint(400, 50)]);
    expect(second.points).toStrictEqual([newPoint(100, 250), newPoint(400, 250)]);
  });

  it('is atomic at its work limit (TestCrosshatchWorkLimitIsDeterministicAndAtomic)', () => {
    let minimum = 1;
    while (!succeeds(minimum)) {
      minimum *= 2;
      expect(minimum).toBeLessThanOrEqual(1 << 20);
    }
    let low = Math.floor(minimum / 2);
    let high = minimum;
    while (low + 1 < high) {
      const mid = low + Math.floor((high - low) / 2);
      if (succeeds(mid)) high = mid;
      else low = mid;
    }
    expect(high).toBeGreaterThan(1);
    const { g, first, second } = crosshatchMutationGraph();
    const firstSnapshot = captureExactRoute(first);
    const secondSnapshot = captureExactRoute(second);
    expect(() => crosshatchWithWorkLimit(g, high - 1)).toThrow(RouteStageWorkLimitError);
    expect(routeChanged(firstSnapshot)).toBe(false);
    expect(routeChanged(secondSnapshot)).toBe(false);
  });

  it('keeps a route whose line would cross an unrelated node', () => {
    const { g, first, second } = crosshatchMutationGraph();
    const blocker = newNode(6, 20, 20);
    blocker.topLeft = newPoint(200, 40);
    addNewNodeToContainer(g, undefined, blocker);
    const firstPoints = first.points;
    routingCrosshatch(g);
    expect(first.points).toBe(firstPoints);
    expect(second.points).toHaveLength(2);
    expect(second.points).toStrictEqual([newPoint(100, 250), newPoint(400, 250)]);
  });

  it('leaves edges that do not share a port, and clusters with fewer than two external edges', () => {
    const apart = crosshatchMutationGraph();
    apart.second.points = [newPoint(100, 300), newPoint(400, 250)];
    const before = [apart.first.points, apart.second.points];
    routingCrosshatch(apart.g);
    expect([apart.first.points, apart.second.points]).toStrictEqual(before);
    expect(apart.first.points).toBe(before[0]);

    const lone = crosshatchMutationGraph();
    lone.cluster.edgeAbductions.pop();
    const lonePoints = lone.first.points;
    routingCrosshatch(lone.g);
    expect(lone.first.points).toBe(lonePoints);
  });

  it('fails on a missing abduction edge, at the topology preflight, and changes nothing', () => {
    const { g, cluster, first } = crosshatchMutationGraph();
    const snapshot = captureExactRoute(first);
    cluster.edgeAbductions.push(undefined as never);
    expect(() => routingCrosshatch(g)).toThrow(TopologyError);
    expect(() => routingCrosshatch(g)).toThrow(
      'TALA engine topology contains nil cluster edge abduction'
    );
    expect(routeChanged(snapshot)).toBe(false);
  });

  it('groups by the port at the first member an edge ends at', () => {
    const { cluster, first, second, nodes } = crosshatchMutationGraph();
    const guard = unboundedRouteWork('Crosshatch');
    const external = externalEdgesForClusterGuarded(cluster, guard);
    expect(external).toStrictEqual([first, second]);
    second.points = [newPoint(400, 250), newPoint(100, 100)];
    // The edge now ends at the member instead of starting there.
    second.from = nodes[3] as Node;
    second.to = nodes[1] as Node;
    const grouped = groupEdgesByClusterPortGuarded(cluster, external, guard);
    expect(grouped.ports).toStrictEqual([newPoint(100, 100)]);
    expect(grouped.byPort.get(newPoint(100, 100))).toStrictEqual([first, second]);
  });
});

describe('findLineBorderIntersection (coordinator.go)', () => {
  const node = newNode(1, 100, 50);
  node.topLeft = newPoint(0, 0);
  const center = newPoint(50, 25);

  it('is the center for a target at the center', () => {
    expect(findLineBorderIntersection(center, newPoint(50, 25), node)).toBe(center);
  });

  it('leaves the box on the nearest side', () => {
    expect(findLineBorderIntersection(center, newPoint(250, 25), node)).toStrictEqual(
      newPoint(100, 25)
    );
    expect(findLineBorderIntersection(center, newPoint(-150, 25), node)).toStrictEqual(
      newPoint(0, 25)
    );
    expect(findLineBorderIntersection(center, newPoint(50, 125), node)).toStrictEqual(
      newPoint(50, 50)
    );
    expect(findLineBorderIntersection(center, newPoint(50, -75), node)).toStrictEqual(
      newPoint(50, 0)
    );
    expect(findLineBorderIntersection(center, newPoint(150, 125), node)).toStrictEqual(
      newPoint(75, 50)
    );
  });

  it('is the start for a start outside the box', () => {
    const outside = newPoint(200, 25);
    expect(findLineBorderIntersection(outside, newPoint(300, 25), node)).toBe(outside);
  });
});
