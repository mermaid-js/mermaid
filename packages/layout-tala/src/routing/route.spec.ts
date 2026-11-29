// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/route_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/route_test.go, turns_test.go and
// cost_test.go (d2 411e9ce52). Go's unguarded references `estimateRouteCost` and
// `countNonSharedCrossings` (cost_test.go) are ported here with them.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { euclideanDistance } from '../geo/route.ts';
import { pow } from '../go-math/index.ts';
import { newEdge } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { CROSSING_COST_WEIGHT } from '../layoutgraph/geometry-policy.ts';
import { newNode } from '../layoutgraph/node.ts';
import { estimateRouteCostGuarded } from './cluster-route-guard.ts';
import { isNonSharedCrossing } from './cost.ts';
import { newOVGNode } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import { hasOpposingSegment } from './route-directions.ts';
import type { RouteDirectionIndex } from './route-directions.ts';
import type { Route } from './route.ts';
import { MAX_ROUTE_SEARCH_WORK_UNITS, RouteSearchWorkGuard } from './route-search-guard.ts';
import { RouteStageWorkLimitError, RouteWorkGuard } from './route-stage-guard.ts';
import { TURN_PENALTY } from './tuning.ts';
import { idealTurnAxes } from './turns.ts';

const node = (x: number, y: number): OVGNode => newOVGNode(newPoint(x, y));

describe('hasOpposingSegment (TestRouteOpposingColinear)', () => {
  const owner = newNode(1, 1, 1);
  const gEdge = newEdge(owner, owner);
  gEdge.targetArrowhead = 'triangle';
  const route: Route = {
    gEdge,
    ovgNodes: [node(0, 0), node(100, 0), node(100, 100), node(200, 100)],
    fromPort: newPoint(100, 0),
    toPort: newPoint(100, 100),
  };
  const indexes = new Map<Route, RouteDirectionIndex>();
  const work = new RouteSearchWorkGuard('Default', MAX_ROUTE_SEARCH_WORK_UNITS);
  const opposing = (a: [number, number], b: [number, number]) =>
    hasOpposingSegment(indexes, route, node(...a), node(...b), work);

  it.each([
    ['horizontal', [0, 0], [100, 0], false, true],
    ['vertical', [100, 0], [100, 100], false, true],
    ['touch', [190, 0], [100, 0], false, false],
    ['partial', [90, 0], [120, 0], false, true],
    ['non intersecting', [101, 0], [200, 0], false, false],
    ['non colinear', [0, 0], [100, 100], false, false],
    ['non colinear, past the last segment', [120, 100], [300, 100], false, false],
  ] as const)('%s', (_, from, to, forward, backward) => {
    expect(opposing([...from], [...to])).toBe(forward);
    expect(opposing([...to], [...from])).toBe(backward);
  });
});

describe('idealTurnAxes (TestIdealTurnAxesOwnsRouteTurnPolicy)', () => {
  it('are the midlines between the boxes, none for overlapping boxes', () => {
    const source = newNode(1, 20, 20);
    source.topLeft = newPoint(100, 100);
    const target = newNode(2, 20, 20);
    target.topLeft = newPoint(0, 0);
    expect(idealTurnAxes(source, target)).toStrictEqual([
      { isX: true, val: 60 },
      { isX: false, val: 60 },
    ]);
    target.topLeft = newPoint(105, 105);
    expect(idealTurnAxes(source, target)).toStrictEqual([]);
  });
});

const owners = [newNode(1, 1, 1), newNode(2, 1, 1)] as const;
const pointsEdge = (points: Point[]): Edge => {
  const edge = newEdge(...owners);
  edge.points = points;
  return edge;
};

/** Go's `countNonSharedCrossings`. */
function countNonSharedCrossings(edge: Edge, otherEdge: Edge): number {
  let count = 0;
  for (let s = 0; s < edge.points.length - 1; s++) {
    for (let o = 0; o < otherEdge.points.length - 1; o++) {
      if (isNonSharedCrossing(edge, otherEdge, s, o)) count++;
    }
  }
  return count;
}

/** Go's `estimateRouteCost`: the unguarded reference. */
function estimateRouteCost(edges: readonly Edge[], edge: Edge): number {
  let length = 0;
  for (let i = 0; i < edge.points.length - 1; i++) {
    const a = edge.points[i] as Point;
    const b = edge.points[i + 1] as Point;
    length += euclideanDistance(a.x, a.y, b.x, b.y);
  }
  let cost = length * pow(TURN_PENALTY, edge.points.length - 2);
  let crossings = 0;
  for (const other of edges) if (other !== edge) crossings += countNonSharedCrossings(edge, other);
  cost += CROSSING_COST_WEIGHT * crossings;
  return cost;
}

describe('estimateRouteCostGuarded', () => {
  const first = () => pointsEdge([newPoint(0, 0), newPoint(10, 10)]);
  const second = () => pointsEdge([newPoint(0, 10), newPoint(10, 0)]);

  it('counts each crossing (TestEstimateRouteCostCountsNonSharedCrossingsWithFixedWidthAccumulator)', () => {
    const a = first();
    const b = second();
    expect(countNonSharedCrossings(a, b)).toBe(1);
    expect(estimateRouteCost([a, b], a)).toBe(
      euclideanDistance(0, 0, 10, 10) + CROSSING_COST_WEIGHT
    );
  });

  it('equals the reference and charges every scan (TestEstimateRouteCostGuardedMatchesAndChargesEveryScan)', () => {
    const a = first();
    const edges = [a, second()];
    const guard = new RouteWorkGuard('route cost', 4);
    expect(estimateRouteCostGuarded(edges, a, guard)).toBe(estimateRouteCost(edges, a));
    expect(guard.used).toBe(4);
    const limited = new RouteWorkGuard('route cost', 3);
    expect(() => estimateRouteCostGuarded(edges, a, limited)).toThrow(RouteStageWorkLimitError);
  });

  it('charges edges without segments (TestEstimateRouteCostGuardedChargesEdgesWithoutSegments)', () => {
    const edges = Array.from({ length: 1_000 }, () => pointsEdge([]));
    const guard = new RouteWorkGuard('route cost', 10);
    expect(() => estimateRouteCostGuarded(edges, pointsEdge([]), guard)).toThrow(
      RouteStageWorkLimitError
    );
  });
});
