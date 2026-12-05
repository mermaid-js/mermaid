// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_fastpath_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_fastpath_test.go (d2 411e9ce52):
// `TestOVGBuildGuardStepNMatchesSteps`, `TestOVGNearScanMatchesPointNearGraphNode` and
// `TestOVGSegmentBoxMatchesPassesThrough`. Go's other tests here compare the counted loops
// with the stepped loops of ovg_stepped_test.go, Go's own reference for a refactoring; the
// OVG snapshots of the conformance suite check what the loops build.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { GoRand } from '../go-rand/rand.ts';
import { addNewNodeToContainer, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import { passesThrough } from '../layoutgraph/node-geometry.ts';
import { boxPassesThrough, nearCounted, newOVGNearScan, newOVGSegmentBox } from './ovg-fastpath.ts';
import { defaultOVGBuildLimits, OVGBuildGuard } from './ovg-resource.ts';
import { TestBudget } from './spec-helpers.ts';

/** Go's `fastPathTestGraph`, without sequences: shapes, containers with children, a grid. */
function fastPathTestGraph(random: GoRand, count: number): Graph {
  const graph = newGraph();
  let id = 1;
  const grid = random.intn(2) === 0 ? 40 : 1;
  const coordinate = (limit: number) => {
    let value = random.intn(Math.trunc(limit / grid)) * grid;
    if (random.intn(4) === 0) value += 0.5;
    return value;
  };
  for (let i = 0; i < count; i++) {
    const width = 10 + random.intn(60);
    const height = 10 + random.intn(60);
    if (random.intn(6) === 0 && i + 2 < count) {
      const container = newNode(id++, width + 120, height + 120);
      container.topLeft = newPoint(coordinate(600), coordinate(600));
      addNewNodeToContainer(graph, undefined, container);
      const children = 1 + random.intn(2);
      for (let k = 0; k < children; k++) {
        const child = newNode(id++, width, height);
        child.topLeft = newPoint(
          container.topLeft.x + coordinate(100),
          container.topLeft.y + coordinate(100)
        );
        addNewNodeToContainer(graph, container, child);
        i++;
      }
      continue;
    }
    const node = newNode(id++, width, height);
    node.topLeft = newPoint(coordinate(600), coordinate(600));
    node.isInvisible = random.intn(8) === 0;
    addNewNodeToContainer(graph, undefined, node);
  }
  return graph;
}

/** The error a call throws, as text, or '' when it does not throw. */
function attempt(run: () => void): string {
  try {
    run();
  } catch (error) {
    return String(error);
  }
  return '';
}

describe('OVG fast path', () => {
  it('charges stepN exactly as that many steps', () => {
    const random = new GoRand(11n);
    for (let trial = 0; trial < 400; trial++) {
      const stageLimit = random.intn(5000);
      const ownLimit = random.intn(5000);
      const stageUsed = random.intn(stageLimit + 1);
      const withStage = random.intn(4) !== 0;
      const startWork = random.intn(ownLimit + 1);
      const make = () => {
        const stage = withStage ? new TestBudget(stageLimit) : undefined;
        if (stage !== undefined) stage.used = stageUsed;
        const guard = new OVGBuildGuard({ ...defaultOVGBuildLimits(), work: ownLimit }, stage);
        guard.work = startWork;
        return { guard, stage };
      };
      const batched = make();
      const reference = make();
      for (let op = 0; op < 60; op++) {
        const n = random.intn(3) === 0 ? random.intn(5) : random.intn(3000);
        const got = attempt(() => batched.guard.stepN(n));
        const want = attempt(() => {
          for (let i = 0; i < n; i++) reference.guard.step();
        });
        expect(got).toBe(want);
        expect(batched.guard.work).toBe(reference.guard.work);
        expect(batched.stage?.used).toBe(reference.stage?.used);
        if (got !== '') break;
      }
    }
  });

  it('answers near tests as the guarded scan does, with its steps', () => {
    const random = new GoRand(9n);
    for (let trial = 0; trial < 200; trial++) {
      const graph = fastPathTestGraph(random, 1 + random.intn(12));
      const scan = newOVGNearScan(graph.nodes);
      const guard = new OVGBuildGuard(defaultOVGBuildLimits());
      for (let k = 0; k < 50; k++) {
        const point = newPoint(random.intn(900) - 100, random.intn(900) - 100);
        const before = guard.work;
        const want = guard.pointNearGraphNode(graph, point);
        expect(nearCounted(scan, point)).toEqual([want, guard.work - before]);
      }
    }
  });

  it('rejects segments by box exactly as passesThrough does', () => {
    const random = new GoRand(29n);
    const value = () => {
      switch (random.intn(12)) {
        case 0:
          return NaN;
        case 1:
          return -0;
        default:
          return random.intn(9) * 5 - 10;
      }
    };
    for (let i = 0; i < 20000; i++) {
      const node = newNode(1, value(), value());
      if (random.intn(10) !== 0) node.topLeft = newPoint(value(), value());
      const box = newOVGSegmentBox(node);
      const p1 = newPoint(value(), value());
      const p2 = newPoint(value(), value());
      if (random.intn(2) === 0) p2.x = p1.x;
      expect(boxPassesThrough(box, node, p1, p2)).toBe(passesThrough(node, p1, p2));
    }
  });
});
