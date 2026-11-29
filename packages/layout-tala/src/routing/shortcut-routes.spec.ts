// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/shortcut_routes_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/shortcut_routes_test.go (d2 411e9ce52),
// with direct specs of branches the Go tests do not reach. Go's cancellation tests have no
// counterpart (the port has no context), nor do its allocation count and benchmark.
import { describe, expect, it } from 'vitest';
import type { Box } from '../geo/box.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { positionFromString } from '../label/position.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { newEdge } from '../layoutgraph/edge.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Label } from '../layoutgraph/label.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { captureExactRoute, routeChanged } from './coordinator-spec-helpers.ts';
import { sameRouteDirection, simplifyPoints } from './edge-simplify.ts';
import {
  MAX_ROUTE_STAGE_WORK_UNITS,
  RouteStageWorkLimitError,
  RouteWorkGuard,
  runAtomicRouteStage,
} from './route-stage-guard.ts';
import {
  shortcutCandidateSafe,
  routingShortcutEdgeRoutes,
  shortcutInputTooLarge,
  shortcutRoutesGuarded,
  shortcutRoutesWithLimit,
} from './shortcut-routes.ts';
import { shortcutLabelBoxes, shortcutParallelClearance } from './shortcut-routes-clearance.ts';
import {
  MAX_SHORTCUT_INPUT,
  MAX_SHORTCUT_ROUTE,
  shortcutBends,
  shortcutCandidate,
  shortcutLength,
  shortcutOrthogonal,
  shortcutSegmentsMeet,
} from './shortcut-routes-geometry.ts';
import { shortcutContactsPreserved, shortcutThroughRays } from './shortcut-routes-safety.ts';

/** Go's `shortcutTestPoints`. */
function pts(...xy: number[]): Point[] {
  const points: Point[] = [];
  for (let i = 0; i < xy.length; i += 2)
    points.push(newPoint(xy[i] as number, xy[i + 1] as number));
  return points;
}

function addNode(g: Graph, id: number, w: number, h: number, x: number, y: number): Node {
  const node = newNode(id, w, h);
  node.topLeft = newPoint(x, y);
  addNewNodeToContainer(g, undefined, node);
  return node;
}

/** Go's `shortcutTestGraph`: a four-bend monotone staircase between two nodes. */
function shortcutTestGraph(): { g: Graph; e: Edge } {
  const g = newGraph();
  const from = addNode(g, 1, 100, 100, 0, 200);
  const to = addNode(g, 2, 100, 100, 500, 0);
  const e = connect(g, from, to);
  e.points = pts(100, 250, 200, 250, 200, 150, 400, 150, 400, 50, 500, 50);
  return { g, e };
}

const guardFor = (location: string, limit = MAX_ROUTE_STAGE_WORK_UNITS) =>
  new RouteWorkGuard(location, limit);

describe('shortcutEdgeRoutes', () => {
  it.each([false, true])('removes the bends of a monotone staircase (transposed %s)', (t) => {
    const { g, e } = shortcutTestGraph();
    if (t) {
      for (const n of g.nodes) {
        const p = n.topLeft as Point;
        [p.x, p.y] = [p.y, p.x];
      }
      for (const p of e.points) [p.x, p.y] = [p.y, p.x];
    }
    const before = [...e.points];
    expect(simplifyPoints(g, e, guardFor('old simplify'))).toHaveLength(before.length);
    routingShortcutEdgeRoutes(g);
    expect(shortcutBends(e.points)).toBe(2);
    expect(shortcutLength(e.points)).toBe(shortcutLength(before));
    expect(e.points[0]).toBe(before[0]);
    expect(e.points[e.points.length - 1]).toBe(before[before.length - 1]);
    expect(sameRouteDirection(before[0]!, before[1]!, e.points[0]!, e.points[1]!)).toBe(true);
    expect(sameRouteDirection(before[4]!, before[5]!, e.points[2]!, e.points[3]!)).toBe(true);
    const after = captureExactRoute(e);
    routingShortcutEdgeRoutes(g);
    expect(routeChanged(after)).toBe(false);
  });

  it.each(['node', 'label', 'node wall', 'reversed port', 'short port'])(
    'rejects an unsafe candidate: %s',
    (kind) => {
      const { g, e } = shortcutTestGraph();
      let candidate = pts(100, 250, 400, 250, 400, 50, 500, 50);
      const boxes: Box[] = [];
      if (kind === 'node') addNode(g, 3, 40, 40, 280, 230);
      if (kind === 'label') boxes.push({ topLeft: newPoint(280, 230), width: 40, height: 40 });
      if (kind === 'node wall') addNode(g, 3, 40, 40, 280, 280); // a 30 gap where it was 130
      if (kind === 'reversed port') candidate = pts(100, 250, 60, 250, 60, 50, 500, 50);
      if (kind === 'short port') candidate = pts(100, 250, 120, 250, 120, 50, 500, 50);
      expect(shortcutCandidateSafe(g, e, candidate, boxes, guardFor(kind))).toBe(false);
    }
  );

  it.each([400, 350])('keeps short unchanged legs but rejects new tiny jogs (x %d)', (x) => {
    const { g, e } = shortcutTestGraph();
    e.points = pts(100, 250, 200, 250, 200, 150, 300, 150, 300, 60, 400, 60, 400, 50, 500, 50);
    const candidate = pts(100, 250, 300, 250, 300, 60, x, 60, x, 50, 500, 50);
    expect(shortcutCandidateSafe(g, e, candidate, [], guardFor('short leg'))).toBe(x === 400);
  });

  it.each([
    ['new crossing', pts(300, 220, 300, 280), false],
    ['new point contact', pts(300, 250, 300, 300), false],
    ['new shared run', pts(300, 250, 350, 250), false],
    ['extended shared run', pts(150, 250, 350, 250), false],
    ['existing shared run', pts(150, 250, 180, 250), true],
    ['existing crossing in longer segment', pts(150, 220, 150, 280), true],
    ['disjoint', pts(250, 300, 350, 300), true],
  ] as const)('compares contacts geometrically: %s', (name, other, want) => {
    const before = pts(100, 250, 200, 250, 200, 150, 400, 150, 400, 50, 500, 50);
    const after = pts(100, 250, 400, 250, 400, 50, 500, 50);
    expect(shortcutContactsPreserved(before, after, other, guardFor(name))).toBe(want);
  });

  it('does not turn a shared corner into a through-crossing', () => {
    const before = pts(0, 0, 100, 0, 100, 100, 200, 100, 200, 200, 300, 200, 300, 300);
    const after = pts(0, 0, 300, 0, 300, 300);
    for (const other of [pts(100, -100, 100, 300), pts(100, -100, 100, 0, 100, 300)]) {
      expect(shortcutContactsPreserved(before, after, other, guardFor('crossing kind'))).toBe(
        false
      );
    }
  });

  it.each([401, 440])('keeps the clearance to a parallel route (x %d)', (x) => {
    const { g, e } = shortcutTestGraph();
    const from = addNode(g, 3, 20, 20, 600, 170);
    const to = addNode(g, 4, 20, 20, 600, 220);
    connect(g, from, to).points = pts(600, 180, x, 180, x, 230, 600, 230);
    const candidate = pts(100, 250, 400, 250, 400, 50, 500, 50);
    expect(shortcutCandidateSafe(g, e, candidate, [], guardFor('parallel'))).toBe(x === 440);
  });

  it('keeps existing shared port geometry in the parallel clearance', () => {
    const { g, e } = shortcutTestGraph();
    connect(g, e.from, e.to).points = pts(100, 250, 200, 250, 200, 350, 500, 350, 500, 50);
    // The kept shared source leg may become part of a longer segment.
    expect(
      shortcutParallelClearance(g, e, newPoint(100, 250), newPoint(400, 250), guardFor('port'))
    ).toBe(true);
    expect(
      shortcutParallelClearance(g, e, newPoint(100, 251), newPoint(400, 251), guardFor('peel'))
    ).toBe(false);
  });

  it.each(['main label', 'source label', 'target label', 'external edge'])(
    'skips labeled routes and open inventories: %s',
    (kind) => {
      const { g, e } = shortcutTestGraph();
      const l: Label = {
        text: 'keep position',
        position: positionFromString('INSIDE_MIDDLE_CENTER'),
        width: 40,
        height: 20,
        positionFixed: false,
      };
      if (kind === 'main label') e.label = l;
      if (kind === 'source label') e.sourceArrowheadLabel = l;
      if (kind === 'target label') e.targetArrowheadLabel = l;
      if (kind === 'external edge') {
        const other = newEdge(e.from, e.to);
        other.points = pts(100, 250, 100, 400, 500, 400, 500, 50);
        e.from.edges.push(other);
      }
      const before = captureExactRoute(e);
      routingShortcutEdgeRoutes(g);
      expect(routeChanged(before)).toBe(false);
    }
  );

  it('rolls back atomically after a useful mutation', () => {
    const { g, e } = shortcutTestGraph();
    const before = captureExactRoute(e);
    expect(() =>
      runAtomicRouteStage(
        'shortcut injected failure',
        g,
        [],
        MAX_ROUTE_STAGE_WORK_UNITS,
        (guard) => {
          shortcutRoutesGuarded(g, guard);
          expect(shortcutBends(e.points)).toBe(2);
          guard.add(guard.limit);
        }
      )
    ).toThrow(RouteStageWorkLimitError);
    expect(routeChanged(before)).toBe(false);
  });

  it('admits by size and honors a tiny budget', () => {
    const big = newGraph();
    for (let i = 0; i <= MAX_SHORTCUT_INPUT; i++) big.nodes.push(newNode(i + 1, 1, 1));
    expect(shortcutInputTooLarge(big)).toBe(true);
    expect(() => routingShortcutEdgeRoutes(big)).not.toThrow();
    expect(shortcutInputTooLarge(undefined)).toBe(false);
    const { g, e } = shortcutTestGraph();
    const before = captureExactRoute(e);
    expect(() => shortcutRoutesWithLimit(g, 1)).toThrow(RouteStageWorkLimitError);
    expect(routeChanged(before)).toBe(false);
    // That the stage swallows its own work limit is checked in stage-work-limits.spec.ts,
    // with a small stage budget: this graph never reaches the real one.
  });

  it('honors the budget on the admitted envelope', () => {
    // Eight 31-leg staircases reach the admitted 256-point envelope, in disjoint spaces.
    const g = newGraph();
    for (let i = 0; i < 8; i++) {
      let y = i * 2000;
      const from = addNode(g, 2 * i + 1, 100, 100, 0, y);
      const to = addNode(g, 2 * i + 2, 100, 100, 1700, y + 1500);
      const e = connect(g, from, to);
      let x = 100;
      y += 50;
      e.points = [newPoint(x, y)];
      for (let j = 0; j < 31; j++) {
        if (j % 2 === 0) x += 100;
        else y += 100;
        e.points.push(newPoint(x, y));
      }
    }
    expect(shortcutInputTooLarge(g)).toBe(false);
    const before = g.edges.map(captureExactRoute);
    expect(() => shortcutRoutesWithLimit(g, 10_000)).toThrow(RouteStageWorkLimitError);
    for (const snapshot of before) expect(routeChanged(snapshot)).toBe(false);
  });
});

describe('shortcut geometry', () => {
  it('orthogonal routes: finite, axis legs, no repeat, no U-turn', () => {
    expect(shortcutOrthogonal(pts(0, 0, 10, 0, 10, 10))).toBe(true);
    expect(shortcutOrthogonal(pts(0, 0))).toBe(false);
    expect(shortcutOrthogonal(pts(0, 0, 0, 0))).toBe(false);
    expect(shortcutOrthogonal(pts(0, 0, 10, 10))).toBe(false);
    expect(shortcutOrthogonal(pts(0, 0, 10, 0, 5, 0))).toBe(false);
    expect(shortcutOrthogonal(pts(0, 0, Number.NaN, 0))).toBe(false);
    expect(shortcutOrthogonal([newPoint(0, 0), undefined])).toBe(false);
    // A collinear vertex is harmless.
    expect(shortcutOrthogonal(pts(0, 0, 5, 0, 10, 0))).toBe(true);
  });

  it('a candidate joins collinear legs and drops repeated points', () => {
    const points = pts(0, 0, 10, 0, 10, 10, 20, 10, 20, 20, 30, 20);
    const candidate = shortcutCandidate(points, 1, 4, true);
    expect(candidate).toStrictEqual(pts(0, 0, 20, 0, 20, 20, 30, 20));
    expect(candidate[0]).toBe(points[0]);
    expect(shortcutCandidate(points, 0, 3, false)).toStrictEqual(
      pts(0, 0, 0, 10, 20, 10, 20, 20, 30, 20)
    );
  });

  it('segments meet on closed boxes, collinear overlaps included', () => {
    const [a, b, c, d] = pts(0, 0, 10, 0, 10, 0, 10, 5);
    expect(shortcutSegmentsMeet(a!, b!, c!, d!)).toBe(true);
    expect(shortcutSegmentsMeet(a!, b!, newPoint(11, 0), newPoint(20, 0))).toBe(false);
  });

  it('through rays join collinear subdivisions', () => {
    const route = pts(0, 5, 5, 5, 10, 5);
    expect(shortcutThroughRays(route, newPoint(5, 5), guardFor('rays'))).toStrictEqual([
      true,
      false,
    ]);
    expect(
      shortcutThroughRays(pts(5, 0, 5, 5, 10, 5), newPoint(5, 5), guardFor('rays'))
    ).toStrictEqual([false, false]);
  });

  it('label boxes: node labels, icons, edge and arrowhead labels; invisible ones skipped', () => {
    const { g, e } = shortcutTestGraph();
    const at = positionFromString('OUTSIDE_TOP_CENTER');
    const node = g.nodes[0] as Node;
    node.label = { text: 'n', position: at, width: 20, height: 10, positionFixed: false };
    node.icon = { position: at, positionFixed: false };
    const hidden = g.nodes[1] as Node;
    hidden.isInvisible = true;
    hidden.label = { text: 'h', position: at, width: 20, height: 10, positionFixed: false };
    const edgeLabel = {
      text: 'e',
      position: positionFromString('INSIDE_MIDDLE_CENTER'),
      width: 8,
      height: 6,
      positionFixed: false,
    };
    e.label = edgeLabel;
    e.targetArrowheadLabel = { ...edgeLabel };
    const boxes = shortcutLabelBoxes(g, guardFor('labels'), false);
    expect(boxes).toHaveLength(4);
    expect(boxes.map((b) => [b.width, b.height])).toStrictEqual([
      [20, 10],
      [boxes[1]!.width, boxes[1]!.width],
      [8, 6],
      [8, 6],
    ]);
    e.style.fill = 'red';
    expect(shortcutLabelBoxes(g, guardFor('paint'), true)[2]).toMatchObject({
      width: 16,
      height: 12,
    });
  });

  it('declines the whole drawing when any route is curved', () => {
    const { g, e } = shortcutTestGraph();
    const from = addNode(g, 3, 10, 10, 900, 900);
    const curve = connect(g, from, e.to);
    curve.points = pts(900, 900, 950, 950);
    curve.isCurve = true;
    const before = captureExactRoute(e);
    routingShortcutEdgeRoutes(g);
    expect(routeChanged(before)).toBe(false);
  });
});

/**
 * A staircase of `legs` legs from the bottom of a node to the side or top of another, in its
 * own space: 16 legs down and 16 across for 32 legs (33 points), ending on the target's left
 * side; one leg fewer ends on its top.
 */
function staircase(legs: number): { g: Graph; e: Edge } {
  const g = newGraph();
  const down = Math.ceil(legs / 2);
  const across = Math.floor(legs / 2);
  const from = addNode(g, 1, 100, 100, 0, 0);
  const endX = 50 + across * 100;
  const endY = 100 + down * 100;
  const to =
    legs % 2 === 0
      ? addNode(g, 2, 100, 100, endX, endY - 50)
      : addNode(g, 2, 100, 100, endX - 50, endY);
  const e = connect(g, from, to);
  let x = 50;
  let y = 100;
  e.points = [newPoint(x, y)];
  for (let j = 0; j < legs; j++) {
    if (j % 2 === 0) y += 100;
    else x += 100;
    e.points.push(newPoint(x, y));
  }
  return { g, e };
}

describe('the shortcut pass admission', () => {
  it('leaves a route of more than 32 points as it is', () => {
    const short = staircase(31);
    expect(short.e.points).toHaveLength(MAX_SHORTCUT_ROUTE);
    const before = captureExactRoute(short.e);
    routingShortcutEdgeRoutes(short.g);
    expect(routeChanged(before)).toBe(true);
    const long = staircase(32);
    expect(long.e.points).toHaveLength(MAX_SHORTCUT_ROUTE + 1);
    expect(shortcutOrthogonal(long.e.points)).toBe(true);
    const unchanged = captureExactRoute(long.e);
    routingShortcutEdgeRoutes(long.g);
    expect(routeChanged(unchanged)).toBe(false);
  });

  it('admits 256 edges and 256 route points, and no more', () => {
    const g = newGraph();
    const a = addNode(g, 1, 10, 10, 0, 0);
    const b = addNode(g, 2, 10, 10, 100, 0);
    for (let i = 0; i < MAX_SHORTCUT_INPUT; i++) connect(g, a, b);
    expect(shortcutInputTooLarge(g)).toBe(false);
    connect(g, a, b);
    expect(shortcutInputTooLarge(g)).toBe(true);
    const points = newGraph();
    const c = addNode(points, 1, 10, 10, 0, 0);
    const d = addNode(points, 2, 10, 10, 100, 0);
    const first = connect(points, c, d);
    const second = connect(points, c, d);
    first.points = Array.from({ length: MAX_SHORTCUT_INPUT - 1 }, (_, i) => newPoint(i, 0));
    second.points = [newPoint(0, 5)];
    expect(shortcutInputTooLarge(points)).toBe(false);
    second.points.push(newPoint(1, 5));
    expect(shortcutInputTooLarge(points)).toBe(true);
    // Too large an input is skipped before the validation and the snapshot: even a budget of
    // one unit passes it through unchanged, without an error.
    const snapshot = captureExactRoute(first);
    expect(() => shortcutRoutesWithLimit(points, 1)).not.toThrow();
    expect(routeChanged(snapshot)).toBe(false);
  });
});
