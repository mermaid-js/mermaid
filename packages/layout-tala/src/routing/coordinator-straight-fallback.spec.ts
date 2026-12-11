// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/straight_fallback_atomicity_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/straight_fallback_atomicity_test.go and
// the straight-edge fallback tests of routing_cancellation_test.go (d2 411e9ce52). Go watches
// the stage through its context, which each guard step polls; the specs watch it through a
// `ProbeGuard`. Go's cancellation tests have no counterpart (the port has no context), and
// neither have the cases that fire on Go's last poll, `guard.finish()` after the final
// replacement, which polls only the context: "final replacement" and "after two replacements"
// of `TestStraightEdgesFallbackRollsBack…`. Their rollback is the same code as "before later
// edge".

import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { routingCosts } from '../layoutgraph/graph-costs.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { newNode } from '../layoutgraph/node.ts';
import { newHierarchy } from '../layoutgraph/hierarchy.ts';
import { ROW } from '../layoutgraph/cluster.ts';
import {
  captureExactRoute,
  ProbeError,
  ProbeGuard,
  routeChanged,
} from './coordinator-spec-helpers.ts';
import { unboundedRouteWork } from './coordinator-route-line.ts';
import {
  isStraightEdgeFallbackCandidate,
  routingStraightEdgesFallback,
} from './coordinator-straight-fallback.ts';
import { MAX_ROUTE_STAGE_WORK_UNITS, RouteWorkGuard } from './route-stage-guard.ts';
import { tryStraightEdgeFallbackGuarded } from './standalone-route-guard-straight.ts';

/** Go's `straightFallbackMutationGraph`: `edgeCount` U-shaped routes between facing nodes. */
function straightFallbackMutationGraph(edgeCount: number): { graph: Graph; edges: Edge[] } {
  const graph = newGraph();
  const edges: Edge[] = [];
  for (let index = 0; index < edgeCount; index++) {
    const y = index * 300;
    const from = addNode(graph, newNode(index * 2 + 1, 40, 40));
    const to = addNode(graph, newNode(index * 2 + 2, 40, 40));
    from.topLeft = newPoint(0, y);
    to.topLeft = newPoint(200, y);
    const edge = connect(graph, from, to);
    edge.points = [
      newPoint(40, y + 20),
      newPoint(40, y + 100),
      newPoint(200, y + 100),
      newPoint(200, y + 20),
    ];
    edges.push(edge);
  }
  return { graph, edges };
}

/** Go's `newRoutingTestGraph`: two 40 by 40 nodes, the second at the given top-left. */
function newRoutingTestGraph(targetX: number, targetY: number): { graph: Graph; edge: Edge } {
  const graph = newGraph();
  const source = newNode(1, 40, 40);
  source.topLeft = newPoint(0, 0);
  const target = newNode(2, 40, 40);
  target.topLeft = newPoint(targetX, targetY);
  addNode(graph, source);
  addNode(graph, target);
  return { graph, edge: connect(graph, source, target) };
}

function uShapedEdge(): { graph: Graph; edge: Edge } {
  const { graph, edge } = newRoutingTestGraph(200, 0);
  edge.points = [newPoint(40, 20), newPoint(40, 100), newPoint(200, 100), newPoint(200, 20)];
  return { graph, edge };
}

describe('StraightEdgesFallback (coordinator.go)', () => {
  it('commits a replacement (TestStraightEdgesFallbackCommitsSuccessfulReplacement)', () => {
    const { graph, edges } = straightFallbackMutationGraph(1);
    const original = captureExactRoute(edges[0] as Edge);
    routingStraightEdgesFallback(graph);
    expect(routeChanged(original)).toBe(true);
    expect(edges[0]?.points).toHaveLength(2);
    expect(routingCosts(graph).nonCenterPort).not.toBe(0);
  });

  it('rolls back a failure after a replacement (TestStraightEdgesFallbackRollsBackPanicAfterReplacement, before later edge)', () => {
    const { graph, edges } = straightFallbackMutationGraph(2);
    const snapshots = edges.map(captureExactRoute);
    const wantCosts = routingCosts(graph);
    let observed = false;
    const guard = new ProbeGuard('EdgeRouting', () => {
      if (routeChanged(snapshots[0]!)) {
        observed = true;
        throw new ProbeError('straight-edge fallback mutation probe');
      }
    });
    expect(() => routingStraightEdgesFallback(graph, guard)).toThrow(ProbeError);
    expect(observed).toBe(true);
    for (const snapshot of snapshots) expect(routeChanged(snapshot)).toBe(false);
    expect(routingCosts(graph)).toStrictEqual(wantCosts);
  });

  it('restores the routing costs after a failure during evaluation (TestStraightEdgesFallbackRestoresCostsWhenCanceledDuringEvaluation)', () => {
    const { graph, edges } = straightFallbackMutationGraph(1);
    const snapshot = captureExactRoute(edges[0] as Edge);
    const wantCosts = routingCosts(graph);
    let observed = false;
    const guard = new ProbeGuard('EdgeRouting', () => {
      if (JSON.stringify(routingCosts(graph)) !== JSON.stringify(wantCosts)) {
        observed = true;
        throw new ProbeError('routing costs changed');
      }
    });
    expect(() => routingStraightEdgesFallback(graph, guard)).toThrow(ProbeError);
    expect(observed).toBe(true);
    expect(routeChanged(snapshot)).toBe(false);
    expect(routingCosts(graph)).toStrictEqual(wantCosts);
  });

  it('restores a cost-only change (TestStraightEdgesFallbackFinalPollRestoresCostOnlyMutation)', () => {
    const straight = (): { graph: Graph; edge: Edge } => {
      const made = newRoutingTestGraph(200, 0);
      made.edge.points = [newPoint(40, 20), newPoint(200, 20)];
      return made;
    };
    let charges = 0;
    const counted = straight();
    const kept = captureExactRoute(counted.edge);
    routingStraightEdgesFallback(
      counted.graph,
      new ProbeGuard('EdgeRouting', () => {
        charges++;
      })
    );
    expect(routeChanged(kept)).toBe(false);
    // Fail on the last charge: the costs are set by then, and the straight route is kept.
    const { graph, edge } = straight();
    const snapshot = captureExactRoute(edge);
    const wantCosts = routingCosts(graph);
    expect(routingCosts(counted.graph)).not.toStrictEqual(wantCosts);
    let remaining = charges;
    const guard = new ProbeGuard('EdgeRouting', () => {
      if (--remaining === 0) throw new ProbeError('last charge');
    });
    expect(() => routingStraightEdgesFallback(graph, guard)).toThrow(ProbeError);
    expect(routeChanged(snapshot)).toBe(false);
    expect(routingCosts(graph)).toStrictEqual(wantCosts);
  });

  it('skips cluster members, tree edges, hierarchies and table columns', () => {
    const { graph, edge } = uShapedEdge();
    const none = new Set<never>();
    expect(isStraightEdgeFallbackCandidate(edge, none, none)).toBe(true);
    expect(isStraightEdgeFallbackCandidate(edge, new Set([edge.from]), none)).toBe(false);
    expect(isStraightEdgeFallbackCandidate(edge, new Set([edge.to]), none)).toBe(false);
    expect(isStraightEdgeFallbackCandidate(edge, none, new Set([edge]))).toBe(false);
    edge.fromTableColumnIndex = 0;
    expect(isStraightEdgeFallbackCandidate(edge, none, none)).toBe(false);
    edge.fromTableColumnIndex = undefined;
    edge.from.hierarchy = newHierarchy();
    expect(isStraightEdgeFallbackCandidate(edge, none, none)).toBe(false);
    const before = edge.points;
    routingStraightEdgesFallback(graph);
    expect(edge.points).toBe(before);
  });

  it('leaves the routes of cluster members', () => {
    const { graph, edge } = uShapedEdge();
    const vessel = newNode(9, 40, 40);
    graph.clusters.set(vessel, {
      vessel,
      nodes: [edge.from],
      arrangement: ROW,
      desiredArrangement: ROW,
      graph,
      edgeAbductions: [],
      padding: 0,
      fixedSize: false,
      container: undefined,
    });
    const before = edge.points;
    routingStraightEdgesFallback(graph);
    expect(edge.points).toBe(before);
  });
});

describe('tryStraightEdgeFallbackGuarded (standalone_route_guard.go)', () => {
  it('keeps the route when no line is a candidate (TestStraightEdgeFallbackPreservesCandidateRejection)', () => {
    const { graph, edge } = newRoutingTestGraph(0, 0);
    edge.points = [newPoint(0, 20), newPoint(40, 20)];
    const want = [...edge.points];
    expect(tryStraightEdgeFallbackGuarded(graph, edge, unboundedRouteWork('EdgeRouting'))).toBe(
      false
    );
    expect(edge.points).toStrictEqual(want);
    edge.points.forEach((point, index) => expect(point).toBe(want[index]));
  });

  it('passes other failures on (TestStraightEdgeFallbackPropagatesUnexpectedErrors)', () => {
    const { graph, edge } = newRoutingTestGraph(200, 0);
    edge.points = [newPoint(40, 20), newPoint(200, 20)];
    const before = edge.points;
    let remaining = 1;
    const guard = new ProbeGuard('EdgeRouting', () => {
      if (remaining-- === 0) throw new ProbeError('unexpected routing failure');
    });
    expect(() => tryStraightEdgeFallbackGuarded(graph, edge, guard)).toThrow(
      'unexpected routing failure'
    );
    expect(edge.points).toBe(before);
  });

  it('replaces as the unbounded stage does under a budget (TestGuardedStraightEdgeFallbackMatchesOrdinarySuccess)', () => {
    const ordinary = uShapedEdge();
    expect(
      tryStraightEdgeFallbackGuarded(
        ordinary.graph,
        ordinary.edge,
        unboundedRouteWork('EdgeRouting')
      )
    ).toBe(true);
    const guarded = uShapedEdge();
    const guard = new RouteWorkGuard('fallback parity', MAX_ROUTE_STAGE_WORK_UNITS);
    tryStraightEdgeFallbackGuarded(guarded.graph, guarded.edge, guard);
    expect(guard.used).toBeGreaterThan(0);
    expect(ordinary.edge.points).toHaveLength(2);
    expect(guarded.edge.points).toStrictEqual(ordinary.edge.points);
  });

  it('prefers a line over a short jog of four points', () => {
    const { graph, edge } = newRoutingTestGraph(200, 0);
    const jog: Point[] = [
      newPoint(40, 20),
      newPoint(120, 20),
      newPoint(120, 23),
      newPoint(200, 23),
    ];
    edge.points = jog;
    expect(tryStraightEdgeFallbackGuarded(graph, edge, unboundedRouteWork('EdgeRouting'))).toBe(
      true
    );
    expect(edge.points).toHaveLength(2);
  });
});
