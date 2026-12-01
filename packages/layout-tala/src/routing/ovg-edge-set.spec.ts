// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_edge_set_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_edge_set_test.go and
// ovg_edge_set_index_test.go (d2 411e9ce52). The random fixtures draw from Go's math/rand v1
// (the port's `GoRand`) where Go's test draws from math/rand/v2; the property is the same. Most
// work tests charge a `TestBudget`, which fails as Go's guards do (`used` stays at the limit);
// the aggregate test uses the route search and stage guards (#1475).
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { GoRand } from '../go-rand/rand.ts';
import { TestBudget } from './spec-helpers.ts';
import { RouteSearchWorkGuard } from './route-search-guard.ts';
import { RouteStageWorkLimitError, RouteWorkGuard } from './route-stage-guard.ts';
import { intersects } from './geometry.ts';
import { isHorizontalEdge, isVerticalEdge, newOVGEdge, sharePoints } from './ovg-edge.ts';
import type { OVGEdge } from './ovg-edge.ts';
import { OVGEdgeSet } from './ovg-edge-set.ts';
import { newOVGNode } from './ovg-node.ts';

const edge = (x1: number, y1: number, x2: number, y2: number): OVGEdge =>
  newOVGEdge(newOVGNode(newPoint(x1, y1)), newOVGNode(newPoint(x2, y2)));

/** Go's `(*OVGEdge).equals`: the same ends, in either direction. */
const sameEnds = (a: OVGEdge, b: OVGEdge): boolean => {
  const eq = (p: Point, q: Point) => p.x === q.x && p.y === q.y;
  return (
    (eq(a.from.point, b.from.point) && eq(a.to.point, b.to.point)) ||
    (eq(a.from.point, b.to.point) && eq(a.to.point, b.from.point))
  );
};

function sixEdges(): { set: OVGEdgeSet; v1: OVGEdge; v2: OVGEdge; h1: OVGEdge; h3: OVGEdge } {
  const set = new OVGEdgeSet();
  const v1 = edge(5, 5, 5, 15);
  const v2 = edge(5, 25, 5, 39);
  const h1 = edge(5, 5, 7, 5);
  const h3 = edge(0, 40, 50, 40);
  for (const e of [v1, v2, edge(7, 5, 7, 15), h1, edge(20, 25, 30, 25), h3]) set.add(e);
  return { set, v1, v2, h1, h3 };
}

describe('OVG edge set', () => {
  it('adds vertical and horizontal edges, and ignores diagonals', () => {
    const set = new OVGEdgeSet();
    const vertical = edge(5, 5, 5, 15);
    set.add(vertical);
    expect(set.verticalEdges.size).toBe(1);
    expect(set.horizontalEdges.size).toBe(0);
    expect(set.verticalEdges.get(5)?.[0]).toEqual(vertical);
    const horizontal = edge(5, 5, 15, 5);
    set.add(horizontal);
    expect(set.horizontalEdges.size).toBe(1);
    expect(set.horizontalEdges.get(5)?.[0]).toEqual(horizontal);
    set.add(edge(5, 10, 15, 5));
    expect(set.horizontalEdges.size).toBe(1);
    expect(set.verticalEdges.size).toBe(1);
  });

  it('finds crossings and overlaps, not edges that share an end', () => {
    const { set, v1, h1, h3 } = sixEdges();
    expect(set.intersectsWithChecked(v1, undefined)).toBe(false);
    expect(set.intersectsWithChecked(h3, undefined)).toBe(false);
    expect(set.intersectsWithChecked(h1, undefined)).toBe(false);
    expect(set.intersectsWithChecked(edge(50, 40, 0, 40), undefined)).toBe(false);
    expect(set.intersectsWithChecked(edge(6, 4, 6, 10), undefined)).toBe(true);
    expect(set.intersectsWithChecked(edge(5, 19, 5, 50), undefined)).toBe(true);
    expect(set.intersectsWithChecked(edge(1, 9, 19, 9), undefined)).toBe(true);
    expect(set.intersectsWithChecked(edge(6, 0, 6, 4), undefined)).toBe(false);
    expect(set.intersectsWithChecked(edge(6, 39, 30, 39), undefined)).toBe(false);
    // Diagonals are never OVG edges.
    expect(set.intersectsWithChecked(edge(0, 0, 50, 50), undefined)).toBe(false);
  });

  it('lists the edges a segment overlaps on its line', () => {
    const { set, v1, v2, h1 } = sixEdges();
    let overlapping = set.overlappingEdgesChecked(h1, undefined);
    expect(overlapping).toHaveLength(1);
    expect(sameEnds(h1, overlapping[0] as OVGEdge)).toBe(true);
    overlapping = set.overlappingEdgesChecked(v1, undefined);
    expect(overlapping).toHaveLength(1);
    expect(sameEnds(v1, overlapping[0] as OVGEdge)).toBe(true);
    overlapping = set.overlappingEdgesChecked(edge(5, 14, 5, 25), undefined);
    overlapping.sort((a, b) => a.from.point.y - b.from.point.y);
    expect(overlapping).toHaveLength(2);
    expect(sameEnds(v1, overlapping[0] as OVGEdge)).toBe(true);
    expect(sameEnds(v2, overlapping[1] as OVGEdge)).toBe(true);
    // A crossing is not an overlap, and a diagonal overlaps nothing.
    expect(set.overlappingEdgesChecked(edge(6, 0, 6, 80), undefined)).toHaveLength(0);
    expect(set.overlappingEdgesChecked(edge(0, 0, 50, 50), undefined)).toHaveLength(0);
  });

  it('answers crossing queries as a scan of every edge does', () => {
    const set = new OVGEdgeSet();
    const members: OVGEdge[] = [];
    const rng = new GoRand(143n);
    for (let i = 0; i < 200; i++) {
      const x = rng.intn(100) - 50.25;
      const y = rng.intn(100) - 50.25;
      const length = rng.intn(15) + 1;
      const e = rng.intn(2) === 0 ? edge(x, y, x + length, y) : edge(x, y, x, y + length);
      set.add(e);
      members.push(e);
    }
    const overlap = (a1: number, a2: number, b1: number, b2: number) =>
      Math.max(Math.min(a1, a2), Math.min(b1, b2)) < Math.min(Math.max(a1, a2), Math.max(b1, b2));
    for (let i = 0; i < 2000; i++) {
      const x = rng.intn(140) - 70.25;
      const y = rng.intn(140) - 70.25;
      let length = rng.intn(31) - 15;
      if (length === 0) length = 0.5;
      const query = rng.intn(2) === 0 ? edge(x, y, x, y + length) : edge(x, y, x + length, y);
      const want = members.some((e) => {
        if (sharePoints(query, e)) return false;
        const [q, f] = [query.from.point, e.from.point];
        if (isHorizontalEdge(query) && isHorizontalEdge(e)) {
          return q.y === f.y && overlap(q.x, query.to.point.x, f.x, e.to.point.x);
        }
        if (isVerticalEdge(query) && isVerticalEdge(e)) {
          return q.x === f.x && overlap(q.y, query.to.point.y, f.y, e.to.point.y);
        }
        return intersects(q, query.to.point, f, e.to.point);
      });
      expect(set.intersectsWithChecked(query, undefined), `query ${i}`).toBe(want);
    }
  });

  /** 512 vertical lines and a short horizontal query that crosses the second to last. */
  function sparseCrossingFixture(axisCount: number, transpose: boolean) {
    const set = new OVGEdgeSet();
    const maybe = (x1: number, y1: number, x2: number, y2: number) =>
      transpose ? edge(y1, x1, y2, x2) : edge(x1, y1, x2, y2);
    for (let i = 0; i < axisCount; i++) set.add(maybe(i, 10, i, 20));
    const x = axisCount - 2.75;
    return { set, query: maybe(x, 15, x + 1, 15) };
  }

  it.each([false, true])('charges the skipped axes as a scan would (transposed: %s)', (t) => {
    const { set, query } = sparseCrossingFixture(512, t);
    const guard = new TestBudget(1000, 'route search');
    expect(set.intersectsWithGuarded(query, guard)).toBe(true);
    // 510 axes before the crossing, its axis, and its edge.
    expect(guard.used).toBe(512);
    const limited = new TestBudget(100, 'route search');
    expect(() => set.intersectsWithGuarded(query, limited)).toThrow('work exceeds limit 100');
    expect(limited.used).toBe(100);
  });

  it('uses a budget fast path for the skipped axes when it has one', () => {
    const { set, query } = sparseCrossingFixture(512, false);
    const guard = new TestBudget(1000, 'route search');
    const charges: number[] = [];
    const budget = {
      step: () => guard.step(),
      add: (units: number) => guard.add(units),
      remaining: () => guard.remaining(),
      stepN: (units: number) => {
        charges.push(units);
        guard.add(units);
      },
    };
    expect(set.intersectsWithGuarded(query, budget)).toBe(true);
    expect(charges).toEqual([510]);
    expect(guard.used).toBe(512);
  });

  // Go's TestOVGEdgeSetIndexedCrossingAggregateWork: a route search guard whose aggregate (the
  // stage guard) is live steps one at a time, so the stage's limit stops it at its unit.
  it("stops at a live aggregate's limit", () => {
    const { set, query } = sparseCrossingFixture(512, false);
    const aggregate = new RouteWorkGuard('EdgeRouting', 100);
    const guard = new RouteSearchWorkGuard('ShortestToLongest', 1000, aggregate);
    expect(() => set.intersectsWithGuarded(query, guard)).toThrow(RouteStageWorkLimitError);
    expect(guard.used).toBe(101);
    expect(aggregate.used).toBe(100);
  });

  it('charges each lookup and shift before it adds', () => {
    const set = new OVGEdgeSet();
    const guard = new TestBudget(100, 'route search');
    const e = edge(0, 0, 0, 10);
    set.addGuarded(e, guard);
    expect(guard.used).toBe(3); // the lookup, the new line, the line's one shift
    set.addGuarded(e, guard);
    expect(guard.used).toBe(4); // an equal edge (by value): the lookup only
    expect(set.verticalEdges.get(0)).toHaveLength(1);
    // Equal ends on other OVG nodes are another value, as in Go.
    set.addGuarded(edge(0, 0, 0, 10), guard);
    expect(set.verticalEdges.get(0)).toHaveLength(2);
  });
});
