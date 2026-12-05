// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/balance_order_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/balance_order_test.go (d2 411e9ce52),
// all of it: `TestBalanceEdgeSegmentsPreservesContainerRouteOrder` (its eight variants),
// `TestBalanceOrderChecksClosedIntervalsAndEverySharedMember`,
// `TestBalanceEdgeSegmentsStillUncrossesDifferentRanges`,
// `TestBalanceOrderReversalDoesNotHideLaterContact` and
// `TestBalanceReversalDoesNotTradeCrossingsOrAddSharedRuns`, with the file's helpers
// `containerBalanceOrderGraph` and `balanceOrderCrossings`. Go's `errors.Is(err,
// errRouteStageWorkLimit)` is a `RouteStageWorkLimitError` thrown.

import { describe, expect, it } from 'vitest';
import { copyPoint, newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { newEdge } from '../layoutgraph/edge.ts';
import { newEdgeSegment } from '../layoutgraph/edge-segment.ts';
import type { EdgeSegment } from '../layoutgraph/edge-segment.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { containsPointOnBox } from '../layoutgraph/node-routing.ts';
import { balanceReversalRemovesCrossings } from './balance-crossings.ts';
import {
  BALANCE_ORDER_CONTACT_CHANGED,
  BALANCE_ORDER_PRESERVED,
  checkBalanceOrder,
} from './balance-route-guard.ts';
import { captureExactRoute, routeChanged } from './coordinator-spec-helpers.ts';
import { routingBalanceEdgeSegments } from './postprocess.ts';
import { RouteStageWorkLimitError, RouteWorkGuard } from './route-stage-guard.ts';

/** Go's `containerBalanceOrderGraph`: the geometry entering balancing in `one_container_loop`. */
function containerBalanceOrderGraph(): { g: Graph; ae: Edge; hg: Edge } {
  const g = newGraph();
  const nodes = new Map<string, Node>();
  const specs: [string, number, number, number, number][] = [
    ['a', 47, 0, 393, 186],
    ['b', 327, 60, 53, 66],
    ['c', 194, 744, 53, 66],
    ['d', 193, 588, 54, 66],
    ['e', 0, 276, 53, 66],
    ['f', 195, 432, 51, 66],
    ['g', 193, 276, 54, 66],
    ['h', 107, 60, 53, 66],
  ];
  specs.forEach(([name, x, y, w, h], i) => {
    const n = newNode(i + 1, w, h);
    n.topLeft = newPoint(x, y);
    nodes.set(name, n);
    const container = name === 'b' || name === 'h' ? nodes.get('a') : undefined;
    addNewNodeToContainer(g, container, n);
  });
  const route = (from: string, to: string, ...coordinates: number[]): Edge => {
    const e = connect(g, nodes.get(from) as Node, nodes.get(to) as Node);
    for (let i = 0; i < coordinates.length; i += 2) {
      e.points.push(newPoint(coordinates[i] as number, coordinates[i + 1] as number));
    }
    return e;
  };
  route('b', 'c', 340, 126, 340, 761, 247, 761);
  route('d', 'c', 221, 654, 221, 744);
  route('e', 'c', 40, 342, 40, 761, 194, 761);
  route('f', 'd', 221, 498, 221, 588);
  const ae = route('a', 'e', 145, 186, 145, 309, 53, 309);
  route('g', 'f', 221, 342, 221, 432);
  const hg = route('h', 'g', 147, 126, 147, 293, 193, 293);
  return { g, ae, hg };
}

function strictCrossing(p: Point, q: Point, r: Point, s: Point): boolean {
  return (
    p.x === q.x &&
    r.y === s.y &&
    p.x > Math.min(r.x, s.x) &&
    p.x < Math.max(r.x, s.x) &&
    r.y > Math.min(p.y, q.y) &&
    r.y < Math.max(p.y, q.y)
  );
}

/** Go's `balanceOrderCrossings`: strict through-crossings of orthogonal segments. */
function balanceOrderCrossings(g: Graph): number {
  let count = 0;
  g.edges.forEach((edge, i) => {
    for (const other of g.edges.slice(i + 1)) {
      for (let a = 0; a + 1 < edge.points.length; a++) {
        for (let b = 0; b + 1 < other.points.length; b++) {
          let [p, q] = [edge.points[a] as Point, edge.points[a + 1] as Point];
          let [r, s] = [other.points[b] as Point, other.points[b + 1] as Point];
          if (p.y === q.y && r.x === s.x) [p, q, r, s] = [r, s, p, q];
          if (strictCrossing(p, q, r, s)) count++;
        }
      }
    }
  });
  return count;
}

type Orientation = 'down' | 'up' | 'right' | 'left';

function transform(orientation: Orientation, p: Point): void {
  if (orientation === 'up') p.y = 810 - p.y;
  else if (orientation === 'right') [p.x, p.y] = [p.y, p.x];
  else if (orientation === 'left') [p.x, p.y] = [810 - p.y, p.x];
}

/** The fixture turned to `orientation`, its routes reversed when asked. */
function orientedGraph(orientation: Orientation, reverse: boolean) {
  const { g, ae } = containerBalanceOrderGraph();
  const boxes = new Map<Node, { topLeft: Point; width: number; height: number }>();
  for (const n of g.nodes) {
    const topLeft = n.topLeft as Point;
    const br = newPoint(topLeft.x + n.width, topLeft.y + n.height);
    transform(orientation, topLeft);
    transform(orientation, br);
    n.width = Math.abs(br.x - topLeft.x);
    n.height = Math.abs(br.y - topLeft.y);
    topLeft.x = Math.min(topLeft.x, br.x);
    topLeft.y = Math.min(topLeft.y, br.y);
    boxes.set(n, { topLeft: copyPoint(topLeft), width: n.width, height: n.height });
  }
  for (const e of g.edges) {
    for (const p of e.points) transform(orientation, p);
    if (reverse) {
      [e.from, e.to] = [e.to, e.from];
      e.points.reverse();
    }
  }
  return { g, ae, boxes };
}

function manhattanLength(points: readonly Point[]): number {
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    length += Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
  }
  return length;
}

describe('TestBalanceEdgeSegmentsPreservesContainerRouteOrder', () => {
  const variants = (['down', 'up', 'right', 'left'] as const).flatMap((o) =>
    [false, true].map((reverse) => [o + (reverse ? '/reversed_routes' : ''), o, reverse] as const)
  );
  it.each(variants)('%s', (_name, orientation, reverse) => {
    const { g, ae, boxes } = orientedGraph(orientation, reverse);
    expect(balanceOrderCrossings(g)).toBe(0);
    routingBalanceEdgeSegments(g);
    expect(balanceOrderCrossings(g)).toBe(0);
    for (const e of g.edges) {
      expect(containsPointOnBox(e.from, e.points[0] as Point)).toBe(true);
      expect(containsPointOnBox(e.to, e.points.at(-1) as Point)).toBe(true);
    }
    for (const [n, before] of boxes) {
      expect(n.topLeft).toEqual(before.topLeft);
      expect([n.width, n.height]).toEqual([before.width, before.height]);
    }
    // Useful balancing is kept: a→e was 215 long.
    expect(manhattanLength(ae.points)).toBeLessThan(215);
  });
});

function segmentAt(x: number, start: number, end: number): EdgeSegment {
  const e = newEdge(newNode(1, 10, 10), newNode(2, 10, 10));
  return newEdgeSegment(newPoint(x, start), newPoint(x, end), e);
}

describe('TestBalanceOrderChecksClosedIntervalsAndEverySharedMember', () => {
  it.each([
    ['overtakes overlapping route', 5, 15, 30, false],
    ['touches at dragged elbow', 10, 20, 30, false],
    ['disjoint routes may reorder', 11, 20, 30, true],
    ['safe movement remains available', 5, 15, 19, true],
    ['new route contact is rejected', 5, 15, 20, false],
  ] as const)('%s', (_name, start, end, target, want) => {
    const moving = segmentAt(10, 0, 10);
    const outside = segmentAt(20, start, end);
    const got = checkBalanceOrder(
      [moving],
      new Set([moving]),
      [moving, outside],
      [target],
      true,
      new RouteWorkGuard('order test', 100)
    );
    expect(got === BALANCE_ORDER_PRESERVED).toBe(want);
  });

  it('checks the second member of a shared trunk, and stops at the limit unchanged', () => {
    // Only the second member of a shared trunk reaches the foreign route.
    const first = segmentAt(10, 0, 10);
    const second = segmentAt(10, 5, 30);
    const outside = segmentAt(20, 20, 40);
    const batch = [first, second];
    const set = new Set(batch);
    const ok = checkBalanceOrder(
      batch,
      set,
      [first, second, outside],
      [30, 30],
      true,
      new RouteWorkGuard('shared order test', 100)
    );
    expect(ok).not.toBe(BALANCE_ORDER_PRESERVED);
    expect([first.start.x, second.start.x]).toEqual([10, 10]);
    expect(() =>
      checkBalanceOrder(
        batch,
        set,
        [outside],
        [30, 30],
        true,
        new RouteWorkGuard('limited order test', 1)
      )
    ).toThrow(RouteStageWorkLimitError);
    expect([first.start.x, second.start.x]).toEqual([10, 10]);
  });
});

describe('TestBalanceEdgeSegmentsStillUncrossesDifferentRanges', () => {
  it('reverses two lanes when that removes both crossings', () => {
    const g = newGraph();
    const place = (id: number, w: number, h: number, x: number, y: number): Node => {
      const n = newNode(id, w, h);
      n.topLeft = newPoint(x, y);
      addNewNodeToContainer(g, undefined, n);
      return n;
    };
    const source = place(1, 80, 40, 80, 80);
    const sink = place(2, 60, 40, 0, 200);
    const remote = place(3, 80, 40, 180, 300);
    for (const x of [100, 140]) {
      const e = connect(g, source, sink);
      e.points = [newPoint(x, 80), newPoint(x, 40), newPoint(30, 40), newPoint(30, 200)];
    }
    const returnEdge = connect(g, remote, sink);
    returnEdge.points = [
      newPoint(260, 320),
      newPoint(300, 320),
      newPoint(300, 60),
      newPoint(30, 60),
      newPoint(30, 200),
    ];
    expect(balanceOrderCrossings(g)).toBe(2);
    routingBalanceEdgeSegments(g);
    expect(balanceOrderCrossings(g)).toBe(0);
  });
});

describe('TestBalanceOrderReversalDoesNotHideLaterContact', () => {
  it('lets a later contact forbid the fallback', () => {
    const moving = segmentAt(10, 0, 10);
    const reversed = segmentAt(20, 0, 10);
    const contact = segmentAt(30, 0, 10);
    const status = checkBalanceOrder(
      [moving],
      new Set([moving]),
      [reversed, contact],
      [30],
      true,
      new RouteWorkGuard('mixed order test', 100)
    );
    expect(status).toBe(BALANCE_ORDER_CONTACT_CHANGED);
  });
});

describe('TestBalanceReversalDoesNotTradeCrossingsOrAddSharedRuns', () => {
  function addRoute(g: Graph, ...coordinates: number[]): Edge {
    const n = newNode(g.nodes.length + 1, 10, 10);
    n.topLeft = newPoint(1000, g.nodes.length * 20);
    addNewNodeToContainer(g, undefined, n);
    const m = newNode(g.nodes.length + 1, 10, 10);
    m.topLeft = newPoint(1100, n.topLeft.y);
    addNewNodeToContainer(g, undefined, m);
    const e = connect(g, n, m);
    for (let i = 0; i < coordinates.length; i += 2) {
      e.points.push(newPoint(coordinates[i] as number, coordinates[i + 1] as number));
    }
    return e;
  }

  it.each([
    ['crossing trade', false],
    ['new shared run', true],
  ] as const)('%s', (_name, sharedRun) => {
    const g = newGraph();
    let moving: Edge;
    let segment: EdgeSegment;
    let target: number;
    if (sharedRun) {
      moving = addRoute(g, -20, 0, 10, 0, 10, -10);
      segment = newEdgeSegment(moving.points[1] as Point, moving.points[2] as Point, moving);
      target = 50;
      addRoute(g, -30, -5, 30, -5); // This pair loses one crossing.
      addRoute(g, 20, 30, 20, 0, 40, 0, 40, -30); // This pair would gain a shared run.
    } else {
      moving = addRoute(g, 10, 0, 10, 20);
      segment = newEdgeSegment(moving.points[0] as Point, moving.points[1] as Point, moving);
      target = 30;
      addRoute(g, 0, 5, 20, 5); // This pair loses one crossing.
      addRoute(g, 20, 15, 40, 15); // This pair would gain one crossing.
    }
    const snapshot = captureExactRoute(moving);
    const accepted = balanceReversalRemovesCrossings(
      g,
      [segment],
      [target],
      true,
      new RouteWorkGuard('fallback test', 10000)
    );
    expect(accepted).toBe(false);
    expect(routeChanged(snapshot)).toBe(false);
  });
});
