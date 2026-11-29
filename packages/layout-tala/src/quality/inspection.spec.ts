// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/quality/inspection_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/quality/inspection_test.go (d2 411e9ce52).
// `TestScoreRetainsOriginalExactPenaltyAreaOrdering` tests the scoring (#1479), and
// `TestInspectRejectsCancellationBeforeWork` a context, which the port does not have; the
// first test compares the graph before and after where Go compares `Evaluate`'s score, which
// is #1479's.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { positionFromString } from '../label/position.ts';
import { connect, newGraph, addNodeUnchecked } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { WorkLimitError } from '../limits/work.ts';
import { classifyCrossing } from './crossings.ts';
import { QualityError } from './errors.ts';
import { inspect, inspectWithLimit } from './inspection.ts';
import { segmentEntersBox } from './inspection-geometry.ts';

const P = newPoint;

function placed(g: Graph, id: number, x: number, y: number, w = 20, h = 20): Node {
  const node = newNode(id, w, h);
  addNodeUnchecked(g, node);
  node.topLeft = P(x, y);
  return node;
}

function obstructedGraph(): Graph {
  const g = newGraph();
  const a = placed(g, 1, 0, 0);
  const b = placed(g, 2, 100, 0);
  placed(g, 3, 50, 30);
  for (let i = 0; i < 2; i++) {
    const edge = connect(g, a, b);
    edge.points = [P(10, 20), P(10, 40), P(110, 40), P(110, 20)];
    edge.label = {
      text: 'relationship',
      position: positionFromString('UNLOCKED_MIDDLE'),
      width: 40,
      height: 10,
      positionFixed: false,
    };
    edge.labelPercentage = 0.5;
  }
  return g;
}

function routes(g: Graph): Point[][] {
  return g.edges.map((edge) => edge.points.map((p) => ({ ...p })));
}

describe('inspect', () => {
  it('finds repair triggers without changing the graph (TestInspectFindsRepairTriggersWithoutChangingLegacyScore)', () => {
    const g = obstructedGraph();
    const before = routes(g);
    const metrics = inspect(g);
    expect(metrics.routeObstructions).toBeGreaterThan(0);
    expect(metrics.textOcclusions).toBeGreaterThan(0);
    expect(metrics.detour).toBeGreaterThan(0);
    expect(metrics.routeLength).toBeGreaterThan(0);
    expect(routes(g)).toStrictEqual(before);
    expect(inspect(g)).toStrictEqual(metrics);
  });

  it('counts exactly on a small drawing', () => {
    const [metrics, used] = inspectWithLimit(obstructedGraph(), 1_000_000);
    // The two routes share every segment and both pass through node 3; both labels sit on the
    // shared segment over node 3, so each occludes the other, the node and the other route.
    expect(metrics).toStrictEqual({
      nodeOverlaps: 0,
      routeObstructions: 2,
      textOcclusions: 5,
      interiorCrossings: 0,
      crossings: 0,
      detour: 0.8,
      routeLength: 14,
    });
    expect(used).toBeGreaterThan(0);
    expect(() => inspectWithLimit(obstructedGraph(), used - 1)).toThrow(WorkLimitError);
    expect(inspectWithLimit(obstructedGraph(), used)[1]).toBe(used);
  });

  it('rejects a missing or unplaced graph', () => {
    expect(() => inspect(undefined)).toThrow(QualityError);
    const g = newGraph();
    addNodeUnchecked(g, newNode(1, 10, 10));
    expect(() => inspect(g)).toThrow(/has no position/);
  });

  it('counts overlapping unrelated rectangles once and skips containment', () => {
    const g = newGraph();
    placed(g, 1, 0, 0);
    placed(g, 2, 10, 10);
    const container = placed(g, 3, -50, -50, 200, 200);
    container.isContainer = true;
    (g.nodes[0] as Node).container = container;
    (g.nodes[1] as Node).container = container;
    expect(inspect(g).nodeOverlaps).toBe(1);
  });
});

describe('classifyCrossing (TestInteriorCrossingsDistinguishForksFromThroughCrossings)', () => {
  const a = P(0, 0);
  const b = P(10, 0);
  it.each([
    ['crossing', P(5, -10), P(5, 10), true],
    ['diagonal crossing', P(1, -3), P(9, 3), true],
    ['fork', P(0, -10), P(0, 10), false],
    ['shared end', P(10, 0), P(10, 10), false],
    ['collinear overlap', P(5, 0), P(15, 0), false],
    ['disjoint', P(25, -10), P(25, 10), false],
  ] as const)('%s', (_name, c, d, interior) => {
    expect(classifyCrossing(a, b, c, d)[1]).toBe(interior);
    expect(classifyCrossing(d, c, b, a)[1]).toBe(interior);
  });

  it('scores a T junction off a segment end but not a bend at a contact', () => {
    expect(classifyCrossing(P(5, 0), P(5, 10), P(0, 0), P(10, 0))).toStrictEqual([true, false]);
    expect(classifyCrossing(P(0, 0), P(0, 10), P(0, 5), P(10, 5))).toStrictEqual([false, false]);
  });
});

describe('segmentEntersBox', () => {
  const box = { topLeft: P(0, 0), width: 10, height: 10 };
  it.each([
    ['through', P(-5, 5), P(15, 5), true],
    ['along the border', P(-5, 0), P(15, 0), false],
    ['touching a corner', P(-5, 5), P(0, 0), false],
    ['diagonal', P(-5, -5), P(5, 5), true],
    ['outside', P(20, 0), P(20, 10), false],
    ['a point', P(5, 5), P(5, 5), false],
  ] as const)('%s', (_name, a, b, enters) => {
    expect(segmentEntersBox(box, a, b)).toBe(enters);
  });

  it('is false for an empty box', () => {
    expect(segmentEntersBox({ topLeft: P(0, 0), width: 0, height: 10 }, P(-1, 5), P(1, 5))).toBe(
      false
    );
  });
});
