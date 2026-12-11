// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/post_route_atomicity_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/post_route_atomicity_test.go
// (d2 411e9ce52): the tests of the route stage's guard and rollback themselves,
// `TestRouteStagePreflightCapsExtraEdgesBeforeSnapshot`,
// `TestRouteStagePanicRestoresGraphCachesAndNodePositions` and
// `TestRouteWorkGuardAdditionCannotOverflow`, and filter_test.go. Go runs them through
// `runAtomicRouteStage`, whose topology preflight comes with #1479; they need only what follows the
// preflight (`runAtomicRouteStageAfterPreflight`). The tests of each post-processing stage's rollback
// come with those stages (#1477). The rest checks the snapshot and the stable sort, which Go
// tests through the stages.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { newEdge } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import { restoreRoutingCosts, routingCosts } from '../layoutgraph/graph-costs.ts';
import { newNode } from '../layoutgraph/node.ts';
import { MAX_ENGINE_ROUTE_POINTS } from '../limits/work.ts';
import {
  MAX_ROUTE_STAGE_WORK_UNITS,
  MAX_TOPOLOGY_REFERENCES,
  RouteStageWorkLimitError,
  RouteWorkGuard,
  runAtomicRouteStage,
  runAtomicRouteStageAfterPreflight,
  stableSortRouteValues,
} from './route-stage-guard.ts';
import { filterEdgeAncestorsGuarded } from './standalone-route-guard.ts';

/** Go's `simplificationMutationGraph`: two nodes and a route with four bends. */
function mutationGraph() {
  const g = newGraph();
  const from = newNode(1, 10, 10);
  const to = newNode(2, 10, 10);
  from.topLeft = newPoint(1_000, 1_000);
  to.topLeft = newPoint(2_000, 2_000);
  addNewNodeToContainer(g, undefined, from);
  addNewNodeToContainer(g, undefined, to);
  const edge = connect(g, from, to);
  edge.points = [
    newPoint(0, 0),
    newPoint(10, 0),
    newPoint(10, 10),
    newPoint(20, 10),
    newPoint(20, 0),
  ];
  return { g, edge, from, to };
}

describe('route stage guard', () => {
  it('caps extra edges before the snapshot (TestRouteStagePreflightCapsExtraEdgesBeforeSnapshot)', () => {
    const g = newGraph();
    const from = newNode(1, 10, 10);
    const to = newNode(2, 10, 10);
    from.topLeft = newPoint(0, 0);
    to.topLeft = newPoint(100, 0);
    const edge = newEdge(from, to);
    const never = () => {
      throw new Error('the mutation callback ran');
    };
    const tooMany = Array.from({ length: MAX_TOPOLOGY_REFERENCES + 1 }, () => edge);
    expect(() =>
      runAtomicRouteStageAfterPreflight(
        'extra references',
        g,
        tooMany,
        MAX_ROUTE_STAGE_WORK_UNITS,
        never
      )
    ).toThrow('extra edge references exceed limit');
    // Go's route has the capacity; an array's capacity is its length (D777).
    edge.points = Array.from<Point>({ length: MAX_ENGINE_ROUTE_POINTS + 1 });
    expect(() =>
      runAtomicRouteStageAfterPreflight(
        'extra capacity',
        g,
        [edge],
        MAX_ROUTE_STAGE_WORK_UNITS,
        never
      )
    ).toThrow('route point capacity exceeds limit');
    edge.points = [newPoint(0, 0), newPoint(100, 0)];
    const repeated = Array.from({ length: 20 }, () => edge);
    expect(() =>
      runAtomicRouteStageAfterPreflight('extra duplicates', g, repeated, 10, never)
    ).toThrow(RouteStageWorkLimitError);
  });

  it('restores caches and positions when the stage throws (TestRouteStagePanicRestoresGraphCachesAndNodePositions)', () => {
    const { g, edge, from } = mutationGraph();
    const originalPosition = from.topLeft as Point;
    const originalValue = { ...originalPosition };
    const originalPoints = edge.points;
    const firstPoint = edge.points[0] as Point;
    g.cellSize = 17;
    expect(() =>
      runAtomicRouteStageAfterPreflight(
        'cache rollback',
        g,
        [],
        MAX_ROUTE_STAGE_WORK_UNITS,
        (guard) => {
          g.cellSize = 99;
          restoreRoutingCosts(g, { crossing: 101, turn: 102, nonCenterPort: 103 });
          from.topLeft = newPoint(123, 456);
          firstPoint.x = 7;
          edge.points = [newPoint(1, 1)];
          guard.step();
          throw new Error('route graph mutation probe');
        }
      )
    ).toThrow('route graph mutation probe');
    expect(g.cellSize).toBe(17);
    expect(routingCosts(g)).toStrictEqual({ crossing: 0, turn: 0, nonCenterPort: 0 });
    expect(from.topLeft).toBe(originalPosition);
    expect(from.topLeft).toStrictEqual(originalValue);
    // The route is the same array of the same points, with their values back.
    expect(edge.points).toBe(originalPoints);
    expect(edge.points[0]).toBe(firstPoint);
    expect(firstPoint).toStrictEqual({ x: 0, y: 0 });
  });

  it("restores a route of 200,000 points and keeps the stage's own error", () => {
    const { g, edge } = mutationGraph();
    const long = Array.from({ length: 200_000 }, (_, i) => newPoint(i, 0));
    edge.points = long;
    const first = long[0] as Point;
    const stageError = new RouteStageWorkLimitError('long route', 1);
    expect(() =>
      runAtomicRouteStage('long route', g, [], MAX_ENGINE_ROUTE_POINTS * 2, () => {
        first.x = -1;
        edge.points.length = 3;
        throw stageError;
      })
    ).toThrow(stageError);
    expect(edge.points).toBe(long);
    expect(edge.points).toHaveLength(200_000);
    expect(edge.points[199_999]).toStrictEqual(newPoint(199_999, 0));
    expect(first).toStrictEqual(newPoint(0, 0));
  });

  it('cannot overflow its count (TestRouteWorkGuardAdditionCannotOverflow)', () => {
    const guard = new RouteWorkGuard('test', Number.MAX_SAFE_INTEGER);
    guard.used = Number.MAX_SAFE_INTEGER - 1;
    guard.add(1);
    expect(() => guard.add(1)).toThrow('work exceeds limit');
  });

  it('sorts stably, a step per element merged and one pass per width', () => {
    const values = [3, 1, 2, 1, 3, 2].map((key, order) => ({ key, order }));
    const guard = new RouteWorkGuard('sort', Number.MAX_SAFE_INTEGER);
    stableSortRouteValues(values, (a, b) => a.key < b.key, guard);
    expect(values.map((v) => v.order)).toStrictEqual([1, 3, 2, 5, 0, 4]);
    // Widths 1, 2 and 4 each move all six values, then charge the pass.
    expect(guard.used).toBe(3 * (6 + 6));
  });

  it('charges a sort reservation per doubling', () => {
    const guard = new RouteWorkGuard('sort', Number.MAX_SAFE_INTEGER);
    guard.reserveSort(1);
    expect(guard.used).toBe(1);
    guard.reserveSort(6); // widths 1, 2 and 4
    expect(guard.used).toBe(1 + 3 * 6);
  });
});

describe('filterEdgeAncestorsGuarded (TestFilterEdgeAncestorsOwnsRoutingObstaclePolicy)', () => {
  it("leaves out the containers of the edge's ends, a step per node", () => {
    const g = newGraph();
    const ancestor = newNode(1, 100, 100);
    const from = newNode(2, 10, 10);
    const to = newNode(3, 10, 10);
    const unrelated = newNode(4, 10, 10);
    addNewNodeToContainer(g, undefined, ancestor);
    addNewNodeToContainer(g, ancestor, from);
    addNewNodeToContainer(g, undefined, to);
    addNewNodeToContainer(g, undefined, unrelated);
    const edge: Edge = connect(g, from, to);
    const nodes = [ancestor, from, to, unrelated];
    const guard = new RouteWorkGuard('ancestor filter', nodes.length);
    expect(filterEdgeAncestorsGuarded(edge, nodes, guard)).toStrictEqual([from, to, unrelated]);
    const limited = new RouteWorkGuard('ancestor filter', nodes.length - 1);
    expect(() => filterEdgeAncestorsGuarded(edge, nodes, limited)).toThrow(
      RouteStageWorkLimitError
    );
  });
});
