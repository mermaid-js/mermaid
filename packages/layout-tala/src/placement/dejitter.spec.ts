// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/dejitter_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/dejitter_test.go and
// dejitter_atomicity_test.go (d2 411e9ce52): TestBasicDejitter, TestDejitterProhibitOne,
// TestNoDejitter1, TestDejitterWithTangentConnections, TestDejitterPanicRestoresAcceptedMutation
// and TestDejitterSuccessCommitsAcceptedMutation.
//
// Not ported: TestDejitterCancellationRestoresAcceptedMutation and
// TestDejitterFinalCancellationRestoresAcceptedMutation, which cancel from a context's `Err`
// (the port has no cancellation, README "Context"; Go's final `guard.Finish` only polls it). The
// panic test throws from a probe edge where Go's probe panics from `Err`. Go's checks of the
// route's spare capacity have nothing to check: an array has none (D777).
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { newEdge } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import {
  edgeLengthCacheEntries,
  lookupEdgeLengthCost,
  restoreRoutingCosts,
  routingCosts,
  storeEdgeLengthCost,
} from '../layoutgraph/graph-costs.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { placementDejitter } from './dejitter.ts';

const ctx = () => newRunContext('DejitterTest');

function placed(id: number, x: number, y: number): Node {
  const node = newNode(id, 8, 8);
  node.topLeft = newPoint(x, y);
  return node;
}

function route(...points: [number, number][]): Point[] {
  return points.map(([x, y]) => newPoint(x, y));
}

function values(edge: Edge): [number, number][] {
  return edge.points.map((p) => [p.x, p.y]);
}

describe('placementDejitter', () => {
  it('straightens a jog by moving the source (TestBasicDejitter)', () => {
    // .               +--------> b
    // . a +-----------+
    const graph = newGraph();
    const a = placed(1, 4, 4);
    const b = placed(2, 20, 3);
    addNode(graph, a);
    addNode(graph, b);
    const edge = connect(graph, a, b);
    // a's right port, the two bends, b's left port.
    edge.points = route([12, 4], [16, 4], [16, 3], [20, 3]);
    placementDejitter(ctx(), graph);
    expect(values(edge)).toEqual([
      [12, 3],
      [20, 3],
    ]);
  });

  it('moves the target where moving the source would jog another edge (TestDejitterProhibitOne)', () => {
    // .                        +--------> b
    // . d +----> a +-----------+
    const graph = newGraph();
    const d = placed(1, 4, 4);
    const a = placed(2, 20, 4);
    const b = placed(3, 40, 3);
    addNode(graph, a);
    addNode(graph, b);
    addNode(graph, d);
    const ab = connect(graph, a, b);
    ab.points = route([28, 4], [34, 4], [34, 3], [40, 3]);
    const da = connect(graph, d, a);
    da.points = route([12, 4], [20, 4]);
    placementDejitter(ctx(), graph);
    // b moves down to a.
    expect(values(ab)).toEqual([
      [28, 4],
      [40, 4],
    ]);
  });

  it('leaves a jog that either move would push to another edge (TestNoDejitter1)', () => {
    // .                        +--------> b  +----> c
    // . d +----> a +-----------+
    const graph = newGraph();
    const d = placed(1, 4, 4);
    const a = placed(2, 20, 4);
    const b = placed(3, 40, 3);
    const c = placed(4, 60, 3);
    for (const n of [a, b, c, d]) addNode(graph, n);
    const ab = connect(graph, a, b);
    ab.points = route([28, 4], [34, 4], [34, 3], [40, 3]);
    connect(graph, d, a).points = route([12, 4], [20, 4]);
    connect(graph, b, c).points = route([48, 3], [60, 3]);
    placementDejitter(ctx(), graph);
    expect(values(ab)).toEqual([
      [28, 4],
      [34, 4],
      [34, 3],
      [40, 3],
    ]);
  });

  it('straightens a jog when the other edges leave across it (TestDejitterWithTangentConnections)', () => {
    const graph = newGraph();
    const d = placed(1, 4, 40);
    const a = placed(2, 4, 20);
    const b = placed(3, 20, 18);
    const c = placed(4, 20, 4);
    for (const n of [a, b, c, d]) addNode(graph, n);
    const ab = connect(graph, a, b);
    ab.points = route([12, 24], [16, 24], [16, 22], [20, 22]);
    // a's bottom port to d's top port; b's top port to c's bottom port.
    connect(graph, a, d).points = route([8, 28], [8, 40]);
    connect(graph, b, c).points = route([24, 18], [24, 12]);
    placementDejitter(ctx(), graph);
    expect(values(ab)).toEqual([
      [12, 22],
      [20, 22],
    ]);
  });
});

const CACHE_KEY = 0xdecafbadn;

/** Go's `dejitterAtomicityGraph(false)`: one jog, routing costs and a cache entry to keep. */
function atomicityGraph(): { graph: Graph; node: Node; edge: Edge } {
  const graph = newGraph();
  const a = placed(1, 4, 4);
  const b = placed(2, 20, 3);
  addNode(graph, a);
  addNode(graph, b);
  const edge = connect(graph, a, b);
  edge.points = route([12, 4], [16, 4], [16, 3], [20, 3]);
  restoreRoutingCosts(graph, { crossing: 3, turn: 5, nonCenterPort: 7 });
  storeEdgeLengthCost(graph, CACHE_KEY, 11);
  return { graph, node: a, edge };
}

describe('placementDejitter atomicity', () => {
  it('puts the moved node and the shortened route back when it throws (TestDejitterPanicRestoresAcceptedMutation)', () => {
    const { graph, node, edge } = atomicityGraph();
    const topLeft = node.topLeft as Point;
    const points = edge.points;
    const pointObjects = [...points];
    const pointValues = points.map((p) => ({ ...p }));
    const costs = routingCosts(graph);
    // A later node whose edge throws once the jog is straightened, where Go's context panics.
    const probe = placed(3, 200, 200);
    addNode(graph, probe);
    const sentinel = new Error('dejitter panic');
    let observed = false;
    const probeEdge = newEdge(probe, placed(4, 300, 300));
    Object.defineProperty(probeEdge, 'points', {
      get: () => {
        if (edge.points.length !== 2) return route([204, 204], [304, 304]);
        observed = true;
        throw sentinel;
      },
      // The rollback writes every recorded route back.
      set: () => undefined,
    });
    probe.edges.push(probeEdge);

    expect(() => placementDejitter(ctx(), graph)).toThrow(sentinel);
    expect(observed).toBe(true);
    expect(node.topLeft).toBe(topLeft);
    expect(topLeft).toEqual({ x: 4, y: 4 });
    expect(edge.points).toBe(points);
    expect(points).toHaveLength(4);
    points.forEach((p, i) => expect(p).toBe(pointObjects[i]));
    pointObjects.forEach((p, i) => expect(p).toEqual(pointValues[i]));
    expect(routingCosts(graph)).toEqual(costs);
    expect(lookupEdgeLengthCost(graph, CACHE_KEY)).toBe(11);
    expect(edgeLengthCacheEntries(graph)).toBe(1);
  });

  it('keeps an accepted move (TestDejitterSuccessCommitsAcceptedMutation)', () => {
    const { graph, node, edge } = atomicityGraph();
    const topLeft = node.topLeft;
    expect(placementDejitter(ctx(), graph)).toBe(true);
    expect(node.topLeft).toBe(topLeft);
    expect(node.topLeft).toEqual({ x: 4, y: 3 });
    expect(values(edge)).toEqual([
      [12, 3],
      [20, 3],
    ]);
    expect(routingCosts(graph)).toEqual({ crossing: 3, turn: 5, nonCenterPort: 7 });
    expect(lookupEdgeLengthCost(graph, CACHE_KEY)).toBe(11);
    expect(edgeLengthCacheEntries(graph)).toBe(1);
  });

  it('moves only the port of a diagonal edge whose end the move makes level (review of #1498, checked with Go)', () => {
    const graph = newGraph();
    const a = placed(1, 4, 4);
    const b = placed(2, 20, 3);
    const c = placed(3, 60, 7);
    for (const n of [a, b, c]) addNode(graph, n);
    const ab = connect(graph, a, b);
    ab.points = route([12, 4], [16, 4], [16, 3], [20, 3]);
    const ac = connect(graph, a, c);
    ac.points = route([8, 12], [60, 11]);
    expect(placementDejitter(ctx(), graph)).toBe(true);
    // Go leaves the far end, the port of the node that did not move, where it was.
    expect(values(ac)).toEqual([
      [8, 11],
      [60, 11],
    ]);
  });

  it('does nothing on an empty graph', () => {
    expect(placementDejitter(ctx(), newGraph())).toBe(false);
  });
});
