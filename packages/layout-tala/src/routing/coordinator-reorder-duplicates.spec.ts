// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/reorder_duplicates_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/reorder_duplicates_test.go
// (d2 411e9ce52), with direct specs of the branches its tests do not reach. No oracle case
// changes anything at `ReorderDuplicates` (harness/unchanging-stages.ts), so these are its
// proof. Go watches the stage through its context; the specs watch it through a
// `ProbeGuard`. Not ported: the two cancellation tests (the port has no context), and the
// unreversed half of `TestReorderDuplicatesRollsBackPanicAfterSwap`, which fires on Go's last
// poll, `guard.finish()`, which polls only the context; its reversed half is ported.

import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import type { Label } from '../layoutgraph/label.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { UNSET } from '../label/position.ts';
import {
  captureExactRoute,
  ProbeError,
  ProbeGuard,
  routeChanged,
} from './coordinator-spec-helpers.ts';
import { unboundedRouteWork } from './coordinator-route-line.ts';
import { routingReorderDuplicates } from './coordinator-reorder-duplicates.ts';
import {
  edgeHasOverlappingEndGuarded,
  edgeIsStraightGuarded,
  reverseEdgeRouteGuarded,
} from './standalone-route-guard-reorder.ts';

function label(text: string): Label {
  return { text, position: UNSET, width: 0, height: 0, positionFixed: false };
}

function twoNodes(): { g: Graph; from: Node; to: Node } {
  const g = newGraph();
  const from = newNode(1, 40, 40);
  from.topLeft = newPoint(0, 0);
  const to = newNode(2, 40, 40);
  to.topLeft = newPoint(0, 200);
  addNode(g, from);
  addNode(g, to);
  return { g, from, to };
}

/** Go's `newDuplicateEdgeTestGraph`: three vertical duplicates, the middle one labeled. */
function newDuplicateEdgeTestGraph(): { g: Graph; edges: Edge[] } {
  const { g, from, to } = twoNodes();
  const edges = [0, 1, 2].map((i) => {
    const edge = connect(g, from, to);
    const x = 10 * (i + 1);
    edge.points = [newPoint(x, 40), newPoint(x, 200)];
    return edge;
  });
  (edges[1] as Edge).label = label('labeled');
  return { g, edges };
}

/** Go's `newFinalDuplicateEdgeTestGraph`: the labeled middle route is the last edge. */
function newFinalDuplicateEdgeTestGraph(reverseUnlabeled: boolean): { g: Graph; edges: Edge[] } {
  const { g, from, to } = twoNodes();
  const first = connect(g, from, to);
  first.points = [newPoint(10, 40), newPoint(10, 200)];
  const last = reverseUnlabeled ? connect(g, to, from) : connect(g, from, to);
  last.points = reverseUnlabeled
    ? [newPoint(30, 200), newPoint(30, 40)]
    : [newPoint(30, 40), newPoint(30, 200)];
  const labeled = connect(g, from, to);
  labeled.points = [newPoint(20, 40), newPoint(20, 200)];
  labeled.label = label('labeled');
  return { g, edges: [first, last, labeled] };
}

/** Go's `requireSameEdgePointSlices`: the same point objects in the same order. */
function expectSamePoints(edges: readonly Edge[], want: readonly Point[][]): void {
  edges.forEach((edge, i) => {
    expect(edge.points).toHaveLength(want[i]?.length ?? 0);
    edge.points.forEach((point, j) => expect(point).toBe(want[i]?.[j]));
  });
}

describe('ReorderDuplicates (coordinator.go)', () => {
  it('commits a swap (TestReorderDuplicatesCommitsSuccessfulSwap)', () => {
    for (const reverseUnlabeled of [false, true]) {
      const { g, edges } = newFinalDuplicateEdgeTestGraph(reverseUnlabeled);
      const want = edges.map((edge) => [...edge.points]);
      routingReorderDuplicates(g);
      if (reverseUnlabeled) {
        want[1]?.reverse();
        want[2]?.reverse();
      }
      [want[1], want[2]] = [want[2] as Point[], want[1] as Point[]];
      expectSamePoints(edges, want);
    }
  });

  it('swaps the labeled middle route outward on the three-edge graph', () => {
    const { g, edges } = newDuplicateEdgeTestGraph();
    const want = edges.map((edge) => [...edge.points]);
    routingReorderDuplicates(g);
    expectSamePoints(edges, [want[0]!, want[2]!, want[1]!]);
  });

  it('rolls back a failure after a swap (TestReorderDuplicatesRollsBackCancellationAfterSwap)', () => {
    const { g, edges } = newDuplicateEdgeTestGraph();
    const snapshots = edges.map(captureExactRoute);
    let observed = false;
    const guard = new ProbeGuard('ReorderDuplicates', () => {
      if (snapshots.some(routeChanged)) {
        observed = true;
        throw new ProbeError('route swapped');
      }
    });
    expect(() => routingReorderDuplicates(g, guard)).toThrow(ProbeError);
    expect(observed).toBe(true);
    for (const snapshot of snapshots) expect(routeChanged(snapshot)).toBe(false);
  });

  it('rolls back a failure during the reversals (TestReorderDuplicatesRollsBackPanicAfterSwap, reversed)', () => {
    const { g, edges } = newFinalDuplicateEdgeTestGraph(true);
    const snapshots = edges.map(captureExactRoute);
    let observed = false;
    const probe = new ProbeError('reorder duplicates mutation probe');
    const guard = new ProbeGuard('ReorderDuplicates', () => {
      if (snapshots.some(routeChanged)) {
        observed = true;
        throw probe;
      }
    });
    let thrown: unknown;
    try {
      routingReorderDuplicates(g, guard);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBe(probe);
    expect(observed).toBe(true);
    for (const snapshot of snapshots) expect(routeChanged(snapshot)).toBe(false);
  });

  it('leaves the routes when the order at the source is not the order at the target', () => {
    const { g, edges } = newDuplicateEdgeTestGraph();
    // The first route crosses the labeled one: x 10 at the source, 25 at the target.
    (edges[0] as Edge).points = [newPoint(10, 40), newPoint(25, 200)];
    const want = edges.map((edge) => [...edge.points]);
    routingReorderDuplicates(g);
    expectSamePoints(edges, want);
  });

  it('leaves the routes when both outer routes are labeled, or the labeled one is outermost', () => {
    const both = newDuplicateEdgeTestGraph();
    (both.edges[0] as Edge).label = label('a');
    (both.edges[2] as Edge).label = label('b');
    const bothWant = both.edges.map((edge) => [...edge.points]);
    routingReorderDuplicates(both.g);
    expectSamePoints(both.edges, bothWant);

    const outer = newDuplicateEdgeTestGraph();
    (outer.edges[1] as Edge).label = undefined;
    (outer.edges[0] as Edge).label = label('outer');
    const outerWant = outer.edges.map((edge) => [...edge.points]);
    routingReorderDuplicates(outer.g);
    expectSamePoints(outer.edges, outerWant);
  });

  it('swaps with the first route when only the last is labeled too', () => {
    const { g, edges } = newDuplicateEdgeTestGraph();
    (edges[2] as Edge).label = label('last');
    const want = edges.map((edge) => [...edge.points]);
    routingReorderDuplicates(g);
    expectSamePoints(edges, [want[1]!, want[0]!, want[2]!]);
  });

  it('orders horizontal bundles by y', () => {
    const g = newGraph();
    const from = newNode(1, 40, 40);
    from.topLeft = newPoint(0, 0);
    const to = newNode(2, 40, 40);
    to.topLeft = newPoint(200, 0);
    addNode(g, from);
    addNode(g, to);
    const edges = [0, 1, 2].map((i) => {
      const edge = connect(g, from, to);
      const y = 10 * (i + 1);
      edge.points = [newPoint(40, y), newPoint(200, y)];
      return edge;
    });
    (edges[1] as Edge).label = label('labeled');
    const want = edges.map((edge) => [...edge.points]);
    routingReorderDuplicates(g);
    expectSamePoints(edges, [want[0]!, want[2]!, want[1]!]);
  });

  it('skips bent routes, table columns, and duplicates whose arrowheads differ at a shared end', () => {
    const bent = newDuplicateEdgeTestGraph();
    (bent.edges[1] as Edge).points = [newPoint(20, 40), newPoint(20, 100), newPoint(25, 200)];
    const bentWant = bent.edges.map((edge) => [...edge.points]);
    routingReorderDuplicates(bent.g);
    expectSamePoints(bent.edges, bentWant);

    const table = newDuplicateEdgeTestGraph();
    (table.edges[1] as Edge).toTableColumnIndex = 0;
    const tableWant = table.edges.map((edge) => [...edge.points]);
    routingReorderDuplicates(table.g);
    expectSamePoints(table.edges, tableWant);

    // The last route shares the labeled one's source port, and its arrowheads differ: it is
    // not a duplicate, which leaves one, too few to reorder.
    const shared = newDuplicateEdgeTestGraph();
    (shared.edges[2] as Edge).points = [newPoint(20, 40), newPoint(20, 200)];
    (shared.edges[2] as Edge).targetArrowhead = 'arrow';
    const sharedWant = shared.edges.map((edge) => [...edge.points]);
    routingReorderDuplicates(shared.g);
    expectSamePoints(shared.edges, sharedWant);
  });
});

describe('the reorder helpers (standalone_route_guard.go)', () => {
  it('tells straight routes', () => {
    const { edges } = newDuplicateEdgeTestGraph();
    const edge = edges[0] as Edge;
    const guard = unboundedRouteWork('ReorderDuplicates');
    expect(edgeIsStraightGuarded(edge, guard)).toBe(true);
    edge.points = [newPoint(0, 0), newPoint(0, 10), newPoint(0, 30)];
    expect(edgeIsStraightGuarded(edge, guard)).toBe(true);
    edge.points = [newPoint(0, 0), newPoint(0, 10), newPoint(5, 30)];
    expect(edgeIsStraightGuarded(edge, guard)).toBe(false);
    edge.points = [newPoint(0, 0)];
    const used = guard.used;
    expect(edgeIsStraightGuarded(edge, guard)).toBe(false);
    expect(guard.used).toBe(used + 1);
  });

  it('finds an end shared with another edge, at either node', () => {
    const { edges } = newDuplicateEdgeTestGraph();
    const guard = unboundedRouteWork('ReorderDuplicates');
    expect(edgeHasOverlappingEndGuarded(edges[1] as Edge, guard)).toBe(false);
    (edges[0] as Edge).points = [newPoint(20, 40), newPoint(10, 200)];
    expect(edgeHasOverlappingEndGuarded(edges[1] as Edge, guard)).toBe(true);
    (edges[0] as Edge).points = [newPoint(10, 40), newPoint(20, 200)];
    expect(edgeHasOverlappingEndGuarded(edges[1] as Edge, guard)).toBe(true);
  });

  it('reverses a route in place', () => {
    const { edges } = newDuplicateEdgeTestGraph();
    const edge = edges[0] as Edge;
    const points = [newPoint(0, 0), newPoint(1, 1), newPoint(2, 2)];
    edge.points = [...points];
    const array = edge.points;
    reverseEdgeRouteGuarded(edge, unboundedRouteWork('ReorderDuplicates'));
    expect(edge.points).toBe(array);
    expect(edge.points).toStrictEqual([...points].reverse());
    expect(edge.points[0]).toBe(points[2]);
  });
});
