// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_crossing_index_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_crossing_index_test.go and
// `TestSharedCrossingIndexMatchesOwnIndex` of ovg_crossing_index_shared_test.go (d2 411e9ce52).
// `searchBudget` charges as the route search guard's `reserveSort` does. Go's
// `TestRouteLabelBoxesHitsMatchScan` is in route-label-boxes.spec.ts.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { bitsLen } from '../go-math/math-bits.ts';
import { connectOVG, newOVG } from './ovg.ts';
import type { OVG } from './ovg.ts';
import { newOVGCrossingIndex, newSharedOVGCrossingIndex } from './ovg-crossing-index.ts';
import type { OVGCrossingIndex, OVGRouterShared, RouteSearchBudget } from './ovg-crossing-index.ts';
import { newOVGEdge } from './ovg-edge.ts';
import { OVGEdgeSet } from './ovg-edge-set.ts';
import { newOVGNode } from './ovg-node.ts';
import { MAX_ROUTE_SEARCH_WORK_UNITS } from './route-search-guard.ts';
import { TestBudget } from './spec-helpers.ts';

const node = (x: number, y: number) => newOVGNode(newPoint(x, y));

function searchBudget(limit = MAX_ROUTE_SEARCH_WORK_UNITS): RouteSearchBudget & {
  readonly used: number;
} {
  const guard = new TestBudget(limit, 'route search');
  return {
    step: () => guard.step(),
    add: (units) => guard.add(units),
    remaining: () => guard.remaining(),
    reserveSort: (length) => {
      if (length < 2) guard.step();
      else guard.add(length * bitsLen(length - 1));
    },
    get used() {
      return guard.used;
    },
  };
}

function crossedCount(index: OVGCrossingIndex): number {
  return (index.crossedOther?.size ?? 0) + index.crossedSlots.filter(Boolean).length;
}

describe('OVG crossing index', () => {
  it('marks what an edge set of the route segments reports', () => {
    const ovg = newOVG([]);
    for (let i = 0; i < 12; i++) {
      const axis = i + 0.5;
      connectOVG(ovg, node(0, axis), node(12, axis));
      connectOVG(ovg, node(axis, 12), node(axis, 0));
      connectOVG(ovg, node(axis, axis), node(axis, axis + 3));
    }
    const guard = searchBudget();
    const index = newOVGCrossingIndex(ovg, guard);
    const set = new OVGEdgeSet();
    for (const segment of [
      newOVGEdge(node(2.5, 6.5), node(8.5, 6.5)),
      newOVGEdge(node(5.5, 12), node(5.5, 4.5)),
      newOVGEdge(node(2.5, 3.5), node(2.5, 5.5)),
      newOVGEdge(node(12, 8.5), node(6.5, 8.5)),
      newOVGEdge(node(0, 0), node(12, 12)),
    ]) {
      set.add(segment);
      index.add(segment, guard);
      for (const edge of ovg.edges) {
        expect(index.isCrossed(edge)).toBe(set.intersectsWithChecked(edge, undefined));
      }
    }
  });

  it.each([0, 1, 2, 5, 12])(
    'shares grid lines between routers at the cost of building them (size %i)',
    (size) => {
      const ovg: OVG = newOVG([]);
      for (let i = 0; i < size; i++) {
        const axis = i + 0.5;
        connectOVG(ovg, node(0, axis), node(12, axis));
        connectOVG(ovg, node(axis, 12), node(axis, 0));
        connectOVG(ovg, node(axis, axis), node(axis, axis + 3));
        connectOVG(ovg, node(axis + 1, axis), node(axis + 2, axis));
      }
      const ownGuard = searchBudget();
      const own = newOVGCrossingIndex(ovg, ownGuard);
      const shared: OVGRouterShared = {
        ovg: undefined,
        edgeCount: 0,
        horizontal: [],
        vertical: [],
        units: 0,
      };
      for (let router = 0; router < 3; router++) {
        const guard = searchBudget();
        const index = newSharedOVGCrossingIndex(ovg, shared, guard);
        expect(guard.used).toBe(ownGuard.used);
        expect(index.horizontal).toEqual(own.horizontal);
        expect(index.vertical).toEqual(own.vertical);
        expect(crossedCount(index)).toBe(0);
      }
    }
  );
});
