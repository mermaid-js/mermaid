// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/edge_postprocess_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/edge_postprocess_test.go
// (d2 411e9ce52): the tests of `BalanceEdgeSegments`, its bounds and spread, and
// `FixClusterEdgeBranching`; and from post_route_atomicity_test.go the balance and cluster
// branching cases of `TestPostRouteStagesEnforceInjectedWorkLimits` and
// `TestPostRouteStageWorkLimitsRollBackAfterMutation`, and counterparts of
// `TestPostRouteStagePanicRestoresExactRoute` for both stages. Go's
// `TestPostRouteStagesRestoreExactRoutesOnLateCancellation` cancels a context, which the port
// does not have; the work-limit rollbacks cover the same restore. balance_order_test.go and
// port_interior_balance_test.go are in balance-order.spec.ts and port-interior-balance.spec.ts. `TestBounds` tests `geo.Segment.GetBounds`, which TALA no longer
// calls; its cases run against `routeSegmentBounds`, the guarded copy that keeps its
// comparisons. Direct specs follow for branches the Go tests do not reach.

import { describe, expect, it } from 'vitest';
import { round } from '../go-math/mod.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { Segment } from '../geo/segment.ts';
import type { Cluster } from '../layoutgraph/cluster.ts';
import { COLUMN, ROW } from '../layoutgraph/cluster.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { newEdgeSegment } from '../layoutgraph/edge-segment.ts';
import {
  addNewNodeToContainer,
  addNodeUnchecked,
  connect,
  newGraph,
} from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode, setShape } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { balanceCollinearOverlap, balanceReversalRemovesCrossings } from './balance-crossings.ts';
import {
  BALANCE_ORDER_CONTACT_CHANGED,
  BALANCE_ORDER_PRESERVED,
  BALANCE_ORDER_REVERSED,
  checkBalanceOrder,
  evenlyDistributeGuarded,
  newBalanceSegmentBounds,
  removeDuplicatePointsGuarded,
  routeSegmentBounds,
  updateBalanceSegmentBounds,
} from './balance-route-guard.ts';
import {
  routingBalanceEdgeSegments,
  balanceEdgeSegmentsGuarded,
  balanceEdgeSegmentsWithLimit,
  isSpecialEdgeForBalancing,
} from './postprocess.ts';
import {
  routingFixClusterEdgeBranching,
  fixClusterEdgeBranchingGuarded,
  fixClusterEdgeBranchingWithLimit,
} from './postprocess-cluster-branching.ts';
import {
  captureExactRoute,
  ProbeError,
  ProbeGuard,
  routeChanged,
} from './coordinator-spec-helpers.ts';
import type { ExactRouteSnapshot } from './coordinator-spec-helpers.ts';
import { changedRouteIsClear } from './port-interior-balance.ts';
import { hasFixedBalancingPorts } from './port-interior-balance-ports.ts';
import {
  MAX_ROUTE_STAGE_WORK_UNITS,
  RouteStageWorkLimitError,
  RouteWorkGuard,
  runAtomicRouteStageWithGuard,
} from './route-stage-guard.ts';

const guard = (): RouteWorkGuard =>
  new RouteWorkGuard('BalanceEdgeSegments', MAX_ROUTE_STAGE_WORK_UNITS);

function placed(
  graph: Graph,
  id: number,
  width: number,
  height: number,
  x: number,
  y: number
): Node {
  const node = newNode(id, width, height);
  node.topLeft = newPoint(x, y);
  addNodeUnchecked(graph, node);
  return node;
}

function route(graph: Graph, from: Node, to: Node, points: [number, number][]): Edge {
  const edge = connect(graph, from, to);
  edge.points = points.map(([x, y]) => newPoint(x, y));
  return edge;
}

const xy = (p: Point | undefined): [number, number] => [p?.x ?? NaN, p?.y ?? NaN];

/** Go's test helper `evenlyDistribute`, the unguarded spread. */
function evenlyDistribute(floor: number, ceil: number, num: number): number[] {
  return evenlyDistributeGuarded(floor, ceil, num, guard());
}

describe('balance bounds and spread', () => {
  it('reuses the bounds of unchanged segments (TestBalanceBoundsReuseUnchangedSegments)', () => {
    const g = guard();
    const vertical = (x: number): Segment => ({ start: newPoint(x, 20), end: newPoint(x, 80) });
    const moving = vertical(10);
    const locked = [vertical(0), vertical(30)];
    const bounds = newBalanceSegmentBounds();
    const check = (known: number, floor: number, ceil: number, work: number) => {
      const before = g.used;
      expect(updateBalanceSegmentBounds(bounds, moving, locked, known, g)).toEqual([floor, ceil]);
      expect(g.used - before).toBe(work);
    };
    check(0, 0, 30, 2);
    locked.push(vertical(15));
    check(2, 0, 15, 1);
    moving.start.x = 20;
    moving.end.x = 20;
    check(3, 15, 30, 3);
  });

  it('spreads evenly (TestEvenlyDistribute)', () => {
    expect(evenlyDistribute(0, 10, 1)).toEqual([5]);
    expect(evenlyDistribute(0, 10, 2)).toEqual([3, 6]);
    expect(evenlyDistribute(0, 5, 3)).toEqual([1, 2, 3]);
    expect(evenlyDistribute(20, 40, 5)).toEqual([23, 26, 29, 32, 35]);
    expect(evenlyDistribute(0, 10, 0)).toEqual([]);
    expect(evenlyDistribute(0, 10, -1)).toEqual([]);
    // Must not loop forever.
    expect(evenlyDistribute(-235, -234, 1)).toEqual([]);
  });

  it('finds the nearest segments on each side (TestBounds)', () => {
    const seg = (x1: number, y1: number, x2: number, y2: number): Segment => ({
      start: newPoint(x1, y1),
      end: newPoint(x2, y2),
    });
    const bounds = (line: Segment, others: Segment[]) =>
      routeSegmentBounds(line, others, 2, guard());
    expect(bounds(seg(10, 0, 10, 10), [seg(0, 0, 0, 10), seg(20, 0, 20, 10)])).toEqual([0, 20]);
    expect(bounds(seg(0, 10, 10, 10), [seg(0, 0, 10, 0), seg(0, 20, 10, 20)])).toEqual([0, 20]);
    expect(
      bounds(seg(10, 0, 10, 10), [
        seg(0, 0, 0, 10),
        seg(20, 0, 20, 10),
        seg(8, 100, 8, 110),
        seg(18, -100, 18, -110),
        seg(15, -2, 15, -12),
      ])
    ).toEqual([0, 20]);
    expect(bounds(seg(10, 0, 10, 10), [seg(21, 0, 21, 10), seg(20, 0, 20, 10)])).toEqual([
      -Infinity,
      20,
    ]);
    expect(bounds(seg(10, 0, 10, 0), [seg(21, 0, 21, 10), seg(20, 0, 20, 10)])).toEqual([
      -Infinity,
      Infinity,
    ]);
  });
});

/** Two 1000 by 1000 nodes, one above the other with a gap of 1000. */
function stacked(): { g: Graph; a: Node; b: Node } {
  const g = newGraph();
  const a = placed(g, 0, 1000, 1000, 0, 0);
  const b = placed(g, 0, 1000, 1000, 0, 2000);
  return { g, a, b };
}

describe('BalanceEdgeSegments', () => {
  it('centers a single route (TestBalanceEdgeSegmentsSimpleSingle)', () => {
    const { g, a, b } = stacked();
    const e1 = route(g, a, b, [
      [1, 1000],
      [1, 2000],
    ]);
    routingBalanceEdgeSegments(g);
    expect(e1.points.map((p) => p.x)).toEqual([500, 500]);
  });

  it('spreads two routes (TestBalanceEdgeSegmentsSimpleDouble)', () => {
    const { g, a, b } = stacked();
    const e1 = route(g, a, b, [
      [1, 1000],
      [1, 2000],
    ]);
    const e2 = route(g, a, b, [
      [3, 1000],
      [3, 2000],
    ]);
    routingBalanceEdgeSegments(g);
    expect(e1.points.map((p) => p.x)).toEqual([333, 333]);
    expect(e2.points.map((p) => p.x)).toEqual([666, 666]);
  });

  it('spreads two opposite routes (TestBalanceEdgeSegmentsSimpleDoubleOppositeDirections)', () => {
    const { g, a, b } = stacked();
    const e1 = route(g, a, b, [
      [1, 1000],
      [1, 2000],
    ]);
    const e2 = route(g, b, a, [
      [3, 2000],
      [3, 1000],
    ]);
    routingBalanceEdgeSegments(g);
    expect(e1.points.map((p) => p.x)).toEqual([333, 333]);
    expect(e2.points.map((p) => p.x)).toEqual([666, 666]);
  });

  it('balances under each source (TestBalanceEdgeSegmentsMultipleNodes)', () => {
    const g = newGraph();
    const a = placed(g, 0, 200, 1000, 0, 0);
    const b = placed(g, 0, 200, 1000, 500, 0);
    const c = placed(g, 0, 1000, 1000, 0, 2000);
    const e1 = route(g, a, c, [
      [1, 1000],
      [1, 2000],
    ]);
    const e2 = route(g, b, c, [
      [501, 1000],
      [501, 2000],
    ]);
    routingBalanceEdgeSegments(g);
    expect(e1.points.map((p) => p.x)).toEqual([100, 100]);
    expect(e2.points.map((p) => p.x)).toEqual([600, 600]);
  });

  it('straightens a bendy route (TestBalanceEdgeSegmentsSingleBendy)', () => {
    const { g, a, b } = stacked();
    const e = route(g, a, b, [
      [1, 1000],
      [1, 1300],
      [300, 1300],
      [300, 2000],
    ]);
    routingBalanceEdgeSegments(g);
    expect(e.points.slice(0, 3).map((p) => p.x)).toEqual([500, 500, 500]);
  });

  it('spreads back-to-back routes (TestBalanceEdgeSegmentsBackToBack)', () => {
    const { g, a, b } = stacked();
    const e1 = route(g, a, b, [
      [1000, 500],
      [1450, 500],
      [1450, 2400],
      [1000, 2400],
    ]);
    const c = placed(g, 0, 1000, 1000, 2000, 0);
    const d = placed(g, 0, 1000, 1000, 2000, 2000);
    const e2 = route(g, c, d, [
      [2000, 500],
      [1500, 500],
      [1500, 2500],
      [2000, 2500],
    ]);
    routingBalanceEdgeSegments(g);
    expect(e1.points.map(xy)).toEqual([
      [1000, 500],
      [1333, 500],
      [1333, 2500],
      [1000, 2500],
    ]);
    expect(e2.points.map(xy)).toEqual([
      [2000, 500],
      [1666, 500],
      [1666, 2500],
      [2000, 2500],
    ]);
  });

  it('balances the narrowest range first (TestBalanceEdgeSegmentsMultipleRanges)', () => {
    const g = newGraph();
    const a = placed(g, 0, 1000, 1000, 0, 0);
    const b = placed(g, 0, 1000, 1000, 0, 6000);
    const e1 = route(g, a, b, [
      [1000, 500],
      [1600, 500],
      [1600, 6200],
      [1000, 6200],
    ]);
    const c = placed(g, 0, 1000, 1000, 0, 3000);
    const d = placed(g, 0, 1000, 1000, 0, 10000);
    const e2 = route(g, c, d, [
      [1000, 3500],
      [2640, 3500],
      [2640, 10500],
      [1000, 10500],
    ]);
    placed(g, 0, 1000, 1000, 1000, 7500);
    placed(g, 0, 1000, 10000, 5000, 0);
    routingBalanceEdgeSegments(g);
    const mid2 = Math.floor((1000 + 1000 + 5000) / 2);
    expect(e2.points.map(xy)).toEqual([
      [1000, 3500],
      [mid2, 3500],
      [mid2, 10500],
      [1000, 10500],
    ]);
    const mid1 = Math.floor((0 + 1000 + mid2) / 2);
    expect(e1.points.map(xy)).toEqual([
      [1000, 500],
      [mid1, 500],
      [mid1, 6500],
      [1000, 6500],
    ]);
  });

  it('keeps shared routes shared (TestBalanceEdgeSegmentsSharedRoutes)', () => {
    const { g, a, b } = stacked();
    const e1 = route(g, a, b, [
      [1, 1000],
      [1, 2000],
    ]);
    const e2 = route(g, a, b, [
      [1, 1000],
      [1, 2000],
    ]);
    const e3 = route(g, b, a, [
      [3, 2000],
      [3, 1000],
    ]);
    routingBalanceEdgeSegments(g);
    expect([...e1.points, ...e2.points].map((p) => p.x)).toEqual([333, 333, 333, 333]);
    expect(e3.points.map((p) => p.x)).toEqual([666, 666]);
  });

  it('moves a shared route with the narrower range (TestBalanceEdgeSegmentsSharedRoutesDifferentRanges)', () => {
    const g = newGraph();
    const a = placed(g, 0, 3000, 1000, 4000, 0);
    const b = placed(g, 0, 1000, 1000, 4500, 4000);
    const c = placed(g, 0, 1000, 1000, 0, 2000);
    const ab = route(g, a, b, [
      [4510, 1000],
      [4510, 4000],
    ]);
    const ac = route(g, a, c, [
      [4510, 1000],
      [4510, 2500],
      [1000, 2500],
    ]);
    routingBalanceEdgeSegments(g);
    const x = 4500 + round(1000 / 2);
    expect(ab.points.map(xy)).toEqual([
      [x, 1000],
      [x, 4000],
    ]);
    expect(ac.points.map(xy)).toEqual([
      [x, 1000],
      [x, 2500],
      [1000, 2500],
    ]);
  });

  it('balances a cluster mid-segment in the combined range (TestClusterBalancing)', () => {
    const g = newGraph();
    const nodes = (
      [
        [1, 215, 126, 1349, 1232],
        [2, 162, 126, 1376, 1421],
        [3, 139, 126, 1387, 1610],
        [4, 160, 126, 1000, 1275],
        [5, 160, 126, 1000, 1421],
        [6, 160, 126, 1000, 1567],
      ] as const
    ).map(([id, w, h, x, y]) => {
      const node = newNode(id, w, h);
      node.topLeft = newPoint(x, y);
      addNewNodeToContainer(g, undefined, node);
      return node;
    });
    const [a, b, c, d, e, f] = nodes as [Node, Node, Node, Node, Node, Node];
    const ab = route(g, a, b, [
      [1457, 1358],
      [1457, 1421],
    ]);
    ab.targetArrowhead = TRIANGLE_ARROWHEAD;
    const cb = route(g, c, b, [
      [1457, 1610],
      [1457, 1547],
    ]);
    cb.sourceArrowhead = TRIANGLE_ARROWHEAD;
    const both = (edge: Edge) => {
      edge.sourceArrowhead = TRIANGLE_ARROWHEAD;
      edge.targetArrowhead = TRIANGLE_ARROWHEAD;
      return edge;
    };
    const bd = both(
      route(g, b, d, [
        [1376, 1484],
        [1268, 1484],
        [1268, 1338],
        [1160, 1338],
      ])
    );
    const be = both(
      route(g, b, e, [
        [1376, 1484],
        [1160, 1484],
      ])
    );
    const bf = both(
      route(g, b, f, [
        [1376, 1484],
        [1268, 1484],
        [1268, 1630],
        [1160, 1630],
      ])
    );
    g.cellSize = 215;
    const vessel = newNode(8, 160, 418);
    vessel.topLeft = newPoint(0, 275);
    const cluster: Cluster = {
      vessel,
      nodes: [d, e, f],
      arrangement: COLUMN,
      desiredArrangement: COLUMN,
      graph: undefined,
      edgeAbductions: [bd, be, bf].map((edge, i) => ({
        edge,
        originallyFrom: undefined,
        originallyTo: [d, e, f][i],
        currentFrom: b,
        currentTo: vessel,
      })),
      padding: 20,
      fixedSize: false,
      container: undefined,
    };
    g.clusters = new Map([[vessel, cluster]]);
    for (const n of cluster.nodes) n.cluster = cluster;
    routingBalanceEdgeSegments(g);
    const vals = evenlyDistribute(1000 + 160, 1349, 1);
    expect(vals).toHaveLength(1);
    expect((bf.points[1] as Point).x).toBe(vals[0]);
    expect((bf.points[2] as Point).x).toBe(vals[0]);
  });

  it('throws on an incomplete route and restores the graph', () => {
    const { g, a, b } = stacked();
    const e1 = route(g, a, b, [
      [1, 1000],
      [1, 2000],
    ]);
    const e2 = route(g, a, b, [[1, 1000]]);
    expect(() => routingBalanceEdgeSegments(g)).toThrow(/layout invariant violated: edge 0 has/);
    expect(e1.points.map(xy)).toEqual([
      [1, 1000],
      [1, 2000],
    ]);
    expect(e2.points).toHaveLength(1);
  });

  it('rolls back every move when the work limit is passed', () => {
    const { g, a, b } = stacked();
    const e1 = route(g, a, b, [
      [1, 1000],
      [1, 2000],
    ]);
    const e2 = route(g, a, b, [
      [3, 1000],
      [3, 2000],
    ]);
    expect(() => balanceEdgeSegmentsWithLimit(g, 60)).toThrow(RouteStageWorkLimitError);
    expect(e1.points.map(xy)).toEqual([
      [1, 1000],
      [1, 2000],
    ]);
    expect(e2.points.map(xy)).toEqual([
      [3, 1000],
      [3, 2000],
    ]);
  });

  it('leaves special routes and those of unit nodes where they are', () => {
    const { g, a, b } = stacked();
    setShape(b, 'Diamond');
    const toDiamond = route(g, a, b, [
      [1, 1000],
      [1, 2000],
    ]);
    expect(isSpecialEdgeForBalancing(g, toDiamond)).toBe(true);
    expect(hasFixedBalancingPorts(toDiamond)).toBe(true);
    const c = placed(g, 9, 1, 1, 3000, 999);
    const toUnit = route(g, c, a, [
      [3000, 1000],
      [3000, 1500],
      [500, 1500],
    ]);
    routingBalanceEdgeSegments(g);
    expect(toDiamond.points.map(xy)).toEqual([
      [1, 1000],
      [1, 2000],
    ]);
    expect(toUnit.points.map(xy)).toEqual([
      [3000, 1000],
      [3000, 1500],
      [500, 1500],
    ]);
  });

  it('treats ends one unit apart, loops and table columns as special', () => {
    const { g, a, b } = stacked();
    const offByOne = route(g, a, b, [
      [1, 1000],
      [1, 1500],
      [2, 1500],
      [2, 2000],
    ]);
    expect(isSpecialEdgeForBalancing(g, offByOne)).toBe(true);
    const loop = route(g, a, a, [
      [1, 1000],
      [1, 1100],
      [50, 1100],
      [50, 1000],
    ]);
    expect(isSpecialEdgeForBalancing(g, loop)).toBe(true);
    const column = route(g, a, b, [
      [5, 1000],
      [5, 2000],
    ]);
    column.fromTableColumnIndex = 0;
    expect(isSpecialEdgeForBalancing(g, column)).toBe(true);
  });
});

describe('balance helpers', () => {
  it('removes repeated points, keeping two', () => {
    const p = newPoint(1, 1);
    expect(
      removeDuplicatePointsGuarded([p, newPoint(1, 1), newPoint(2, 1)], guard()).map(xy)
    ).toEqual([
      [1, 1],
      [2, 1],
    ]);
    const single = removeDuplicatePointsGuarded([p, newPoint(1, 1)], guard());
    expect(single.map(xy)).toEqual([
      [1, 1],
      [2, 1],
    ]);
    expect(single[0]).toBe(p);
    const one = [p];
    expect(removeDuplicatePointsGuarded(one, guard())).toBe(one);
  });

  it('checks the order of a batch against other routes', () => {
    const g = newGraph();
    const a = placed(g, 1, 10, 10, 0, 0);
    const b = placed(g, 2, 10, 10, 0, 100);
    const e1 = route(g, a, b, [
      [0, 10],
      [0, 100],
    ]);
    const e2 = route(g, a, b, [
      [20, 10],
      [20, 100],
    ]);
    const s1 = newEdgeSegment(e1.points[0] as Point, e1.points[1] as Point, e1);
    const s2 = newEdgeSegment(e2.points[0] as Point, e2.points[1] as Point, e2);
    const check = (proposal: number) =>
      checkBalanceOrder([s1], new Set([s1]), [s1, s2], [proposal], true, guard());
    expect(check(0)).toBe(BALANCE_ORDER_PRESERVED);
    expect(check(10)).toBe(BALANCE_ORDER_PRESERVED);
    expect(check(20)).toBe(BALANCE_ORDER_CONTACT_CHANGED);
    expect(check(30)).toBe(BALANCE_ORDER_REVERSED);
    // Segments of one route keep no order between them.
    const s3 = newEdgeSegment(newPoint(20, 10), newPoint(20, 100), e1);
    expect(checkBalanceOrder([s1], new Set([s1]), [s3], [30], true, guard())).toBe(
      BALANCE_ORDER_PRESERVED
    );
  });

  it('allows a reversal only when it removes a crossing', () => {
    const g = newGraph();
    const a = placed(g, 1, 10, 10, 0, 0);
    const b = placed(g, 2, 10, 10, 100, 100);
    // e1 crosses e2's horizontal leg; moving e1's vertical segment left of x=40 removes it.
    const e1 = route(g, a, b, [
      [50, 0],
      [50, 100],
    ]);
    route(g, a, b, [
      [40, 50],
      [60, 50],
    ]);
    const s1 = newEdgeSegment(e1.points[0] as Point, e1.points[1] as Point, e1);
    expect(balanceReversalRemovesCrossings(g, [s1], [30], true, guard())).toBe(true);
    expect(balanceReversalRemovesCrossings(g, [s1], [55], true, guard())).toBe(false);
    e1.isCurve = true;
    expect(balanceReversalRemovesCrossings(g, [s1], [30], true, guard())).toBe(false);
    expect((e1.points[0] as Point).x).toBe(50);
  });

  it('measures collinear overlap', () => {
    const p = (x: number, y: number) => newPoint(x, y);
    expect(balanceCollinearOverlap(p(0, 0), p(0, 10), p(0, 5), p(0, 20))).toBe(5);
    expect(balanceCollinearOverlap(p(0, 0), p(10, 0), p(5, 0), p(20, 0))).toBe(5);
    expect(balanceCollinearOverlap(p(0, 0), p(0, 10), p(1, 5), p(1, 20))).toBe(0);
  });

  it('accepts a changed route only when its new segments are clear', () => {
    const g = newGraph();
    const a = placed(g, 1, 10, 10, 0, 0);
    const b = placed(g, 2, 10, 10, 100, 0);
    placed(g, 3, 10, 10, 50, 40);
    const e = route(g, a, b, [
      [10, 5],
      [30, 5],
      [30, 20],
      [100, 20],
    ]);
    const before = e.points.map((p) => ({ x: p.x, y: p.y }));
    expect(changedRouteIsClear(g, e, before, true, guard())).toBe(true);
    (e.points[2] as Point).y = 45;
    (e.points[3] as Point).y = 45;
    expect(changedRouteIsClear(g, e, before, false, guard())).toBe(false);
    expect(changedRouteIsClear(g, e, before, true, guard())).toBe(false);
    expect(changedRouteIsClear(g, e, before.slice(0, 1), false, guard())).toBe(false);
  });
});

describe('FixClusterEdgeBranching', () => {
  function branching(): { g: Graph; leftEdge: Edge; rightEdge: Edge; cluster: Cluster } {
    const g = newGraph();
    const external = newNode(1, 10, 10);
    const left = newNode(2, 10, 10);
    const right = newNode(3, 10, 10);
    external.topLeft = newPoint(10_000, 10_000);
    left.topLeft = newPoint(11_000, 11_000);
    right.topLeft = newPoint(12_000, 12_000);
    for (const n of [external, left, right]) addNewNodeToContainer(g, undefined, n);
    const cluster: Cluster = {
      vessel: newNode(4, 10, 10),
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
    const leftEdge = route(g, external, left, [
      [0, 0],
      [0, -10],
      [-100, -10],
      [-100, 100],
    ]);
    const rightEdge = route(g, external, right, [
      [0, 0],
      [0, 10],
      [100, 10],
      [100, -5],
    ]);
    return { g, leftEdge, rightEdge, cluster };
  }

  it('chooses the lowest-cost branch point (TestFixClusterEdgeBranchingChoosesLowestCostPoint)', () => {
    const { g, leftEdge, rightEdge } = branching();
    routingFixClusterEdgeBranching(g);
    expect((leftEdge.points[1] as Point).y).toBe(10);
    expect((rightEdge.points[1] as Point).y).toBe(10);
    expect((leftEdge.points[2] as Point).y).toBe(10);
  });

  it('leaves the routes when the cluster is not in its desired arrangement', () => {
    const { g, leftEdge, cluster } = branching();
    cluster.arrangement = COLUMN;
    routingFixClusterEdgeBranching(g);
    expect((leftEdge.points[1] as Point).y).toBe(-10);
  });

  it('branches routes into a cluster at the target end too', () => {
    const g = newGraph();
    const external = newNode(1, 10, 10);
    const top = newNode(2, 10, 10);
    const bottom = newNode(3, 10, 10);
    external.topLeft = newPoint(10_000, 10_000);
    top.topLeft = newPoint(11_000, 11_000);
    bottom.topLeft = newPoint(12_000, 12_000);
    for (const n of [external, top, bottom]) addNewNodeToContainer(g, undefined, n);
    const cluster: Cluster = {
      vessel: newNode(4, 10, 10),
      nodes: [top, bottom],
      arrangement: COLUMN,
      desiredArrangement: COLUMN,
      graph: g,
      edgeAbductions: [],
      padding: 0,
      fixedSize: false,
      container: undefined,
    };
    top.cluster = cluster;
    bottom.cluster = cluster;
    const up = route(g, top, external, [
      [100, -100],
      [-10, -100],
      [-10, 0],
      [0, 0],
    ]);
    const down = route(g, bottom, external, [
      [-5, 100],
      [10, 100],
      [10, 0],
      [0, 0],
    ]);
    routingFixClusterEdgeBranching(g);
    expect((up.points[2] as Point).x).toBe((down.points[2] as Point).x);
    expect((up.points[1] as Point).x).toBe((up.points[2] as Point).x);
  });

  it('rolls back the routes past the work limit', () => {
    const { g, leftEdge, rightEdge } = branching();
    const before = [leftEdge, rightEdge].map((e) => e.points.map(xy));
    expect(() => fixClusterEdgeBranchingWithLimit(g, 40)).toThrow(RouteStageWorkLimitError);
    expect([leftEdge, rightEdge].map((e) => e.points.map(xy))).toEqual(before);
  });
});

// From post_route_atomicity_test.go: the balance and cluster branching cases of
// `TestPostRouteStagesEnforceInjectedWorkLimits` and
// `TestPostRouteStageWorkLimitsRollBackAfterMutation`. Go's `observeRouteMutation` watches
// the route at each poll of its context, which Go's guard does on every charge; here the guard
// watches it on every charge. Go's `routeWithSpareCapacity` has no counterpart: an array has
// no spare capacity.

/** A stage guard that notes whether the route had changed at any charge. */
class ObservingGuard extends RouteWorkGuard {
  observed = false;

  constructor(
    limit: number,
    private readonly snapshot: ExactRouteSnapshot
  ) {
    super('post route', limit);
  }

  override add(units: number): void {
    if (routeChanged(this.snapshot)) this.observed = true;
    super.add(units);
  }
}

function balanceMutationGraph(): { graph: Graph; edge: Edge } {
  const graph = newGraph();
  const top = newNode(1, 1_000, 1_000);
  const bottom = newNode(2, 1_000, 1_000);
  top.topLeft = newPoint(0, 0);
  bottom.topLeft = newPoint(0, 2_000);
  addNewNodeToContainer(graph, undefined, top);
  addNewNodeToContainer(graph, undefined, bottom);
  return {
    graph,
    edge: route(graph, top, bottom, [
      [1, 1_000],
      [1, 2_000],
    ]),
  };
}

function branchingMutationGraph(): { graph: Graph; edge: Edge } {
  const graph = newGraph();
  const external = newNode(1, 10, 10);
  const left = newNode(2, 10, 10);
  const right = newNode(3, 10, 10);
  external.topLeft = newPoint(10_000, 10_000);
  left.topLeft = newPoint(11_000, 11_000);
  right.topLeft = newPoint(12_000, 12_000);
  for (const node of [external, left, right]) addNewNodeToContainer(graph, undefined, node);
  const vessel = newNode(4, 10, 10);
  vessel.topLeft = newPoint(11_000, 11_000);
  vessel.graph = graph;
  const cluster: Cluster = {
    vessel,
    nodes: [left, right],
    arrangement: ROW,
    desiredArrangement: ROW,
    graph,
    edgeAbductions: [],
    padding: 0,
    fixedSize: false,
    container: undefined,
  };
  left.cluster = cluster;
  right.cluster = cluster;
  graph.clusters.set(vessel, cluster);
  const edge = route(graph, external, left, [
    [0, 0],
    [0, -10],
    [-100, -10],
    [-100, 100],
  ]);
  route(graph, external, right, [
    [0, 0],
    [0, 10],
    [100, 10],
    [100, -5],
  ]);
  return { graph, edge };
}

function hostileSegmentGraph(vertical: boolean): Graph {
  const graph = newGraph();
  const from = newNode(1, 10, 10);
  const to = newNode(2, 10, 10);
  from.topLeft = newPoint(10_000, 10_000);
  to.topLeft = newPoint(20_000, 20_000);
  addNewNodeToContainer(graph, undefined, from);
  addNewNodeToContainer(graph, undefined, to);
  const edge = connect(graph, from, to);
  edge.points = Array.from({ length: 129 }, (_, i) => (vertical ? newPoint(0, i) : newPoint(i, 0)));
  return graph;
}

describe('the balance and branching work limits', () => {
  it('stop the kernels at an injected limit (balance hostile segments, cluster hostile candidates)', () => {
    expect(() =>
      balanceEdgeSegmentsGuarded(hostileSegmentGraph(true), new RouteWorkGuard('balance', 64))
    ).toThrow(/work exceeds limit/);
    expect(() =>
      fixClusterEdgeBranchingGuarded(
        branchingMutationGraph().graph,
        new RouteWorkGuard('cluster', 64)
      )
    ).toThrow(/work exceeds limit/);
  });

  const stages: [
    string,
    () => { graph: Graph; edge: Edge },
    (g: Graph, guard: RouteWorkGuard) => void,
  ][] = [
    ['balance', balanceMutationGraph, balanceEdgeSegmentsGuarded],
    ['cluster branching', branchingMutationGraph, fixClusterEdgeBranchingGuarded],
  ];
  for (const [name, make, run] of stages) {
    it(`roll a tentative mutation back exactly (${name})`, () => {
      for (let limit = 1; limit <= 10_000; limit++) {
        const { graph, edge } = make();
        const snapshot = captureExactRoute(edge);
        const observing = new ObservingGuard(limit, snapshot);
        try {
          runAtomicRouteStageWithGuard(graph, [], observing, (g) => {
            run(graph, g);
          });
          break;
        } catch (error) {
          expect(error).toBeInstanceOf(RouteStageWorkLimitError);
          if (!observing.observed) continue;
          expect(routeChanged(snapshot)).toBe(false);
          return;
        }
      }
      throw new Error('no injected work limit was observed after a tentative route mutation');
    });
  }
});

// Go's `TestPostRouteStagePanicRestoresExactRoute` tests SimplifyEdgeRoutes only (its port is
// in edge-simplify.spec.ts); these are its counterparts for balance and cluster branching. Go
// panics from the context poll once the route has changed (`panicWhenRouteMutates`); here a
// `ProbeGuard` throws a `ProbeError`, which is no routing error, after the first charge that
// sees the route changed. The stage must rethrow it unchanged and restore the route exactly.
describe('a panic in the balance and branching stages', () => {
  const stages: [
    string,
    () => { graph: Graph; edge: Edge },
    (g: Graph, guard: RouteWorkGuard) => void,
  ][] = [
    ['balance', balanceMutationGraph, balanceEdgeSegmentsGuarded],
    ['cluster branching', branchingMutationGraph, fixClusterEdgeBranchingGuarded],
  ];
  it.each(stages)('restores the exact route (%s)', (_name, make, run) => {
    const { graph, edge } = make();
    const snapshot = captureExactRoute(edge);
    const probe = new ProbeGuard('post route', () => {
      if (routeChanged(snapshot)) throw new ProbeError('post-route mutation probe');
    });
    expect(() => {
      runAtomicRouteStageWithGuard(graph, [], probe, (g) => {
        run(graph, g);
      });
    }).toThrow(ProbeError);
    expect(routeChanged(snapshot)).toBe(false);
  });
});
