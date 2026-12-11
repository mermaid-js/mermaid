// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout), Copyright 2022 Terrastruct Inc.

// Specs of routing's trace to the shape border (#1477): trace.go, the stage and
// `traceToShapeBorderGuarded`. Go's one test of them, `TestTraceEdgesCancellationAfterMutationRollsBack`
// (stage_context_atomicity_test.go), cancels a context after the trace has moved a point; the
// port has no context, so the same graph is rolled back by a work limit that ends the stage
// after the move. Go has no unit test of the modifier offsets or of `routeTouchingPins`; the
// specs below run each branch, and the stage snapshots (`layout/self_edges_large`) run the rest.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode, setShape } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { RouteStageWorkLimitError, RouteWorkGuard } from './route-stage-guard.ts';
import { traceToShapeBorderGuarded } from './standalone-route-guard-trace.ts';
import { routeTouchingPins, routingTraceToShapeBorder } from './trace.ts';
import {
  routingTraceEdgesToShapeBorder,
  traceEdgesToShapeBorderWithWorkLimit,
} from './trace-stage.ts';

function node(g: Graph, id: number, at: [number, number], type: string, size = 100): Node {
  const n = newNode(id, size, size);
  n.topLeft = newPoint(at[0], at[1]);
  setShape(n, type);
  addNewNodeToContainer(g, undefined, n);
  return n;
}

/** Go's `traceMutationGraph`: two circles and a route between their boxes. */
function traceMutationGraph(): { g: Graph; edge: Edge } {
  const g = newGraph();
  const from = node(g, 1, [0, 0], 'Circle');
  const to = node(g, 2, [300, 0], 'Circle');
  const edge = connect(g, from, to);
  edge.points = [newPoint(100, 0), newPoint(300, 100)];
  return { g, edge };
}

function succeeds(limit: number): boolean {
  const { g } = traceMutationGraph();
  try {
    traceEdgesToShapeBorderWithWorkLimit(g, limit);
    return true;
  } catch (error) {
    if (error instanceof RouteStageWorkLimitError) return false;
    throw error;
  }
}

describe('TraceEdgesToShapeBorder (trace.go)', () => {
  it('moves both ends of a route onto the circles', () => {
    const { g, edge } = traceMutationGraph();
    edge.points = [newPoint(100, 25), newPoint(300, 25)];
    routingTraceEdgesToShapeBorder(g);
    expect(edge.points).toStrictEqual([newPoint(93, 25), newPoint(307, 25)]);
  });

  it('gives each end a new point, also where the line misses the shape', () => {
    const { g, edge } = traceMutationGraph();
    const [start, end] = edge.points as [Point, Point];
    routingTraceEdgesToShapeBorder(g);
    expect(edge.points).toStrictEqual([newPoint(100, 0), newPoint(300, 100)]);
    expect(edge.points[0]).not.toBe(start);
    expect(edge.points[1]).not.toBe(end);
  });

  it('rolls back a moved route when the stage runs out of work', () => {
    let high = 1;
    while (!succeeds(high)) high++;
    expect(high).toBeGreaterThan(1);
    const { g, edge } = traceMutationGraph();
    const points = edge.points;
    const [start, end] = points as [Point, Point];
    expect(() => traceEdgesToShapeBorderWithWorkLimit(g, high - 1)).toThrow(
      RouteStageWorkLimitError
    );
    expect(edge.points).toBe(points);
    expect(edge.points[0]).toBe(start);
    expect(edge.points[1]).toBe(end);
    expect(points).toStrictEqual([newPoint(100, 0), newPoint(300, 100)]);
  });

  it('charges a step before and after each edge', () => {
    const { edge } = traceMutationGraph();
    const guard = new RouteWorkGuard('test', 100);
    traceToShapeBorderGuarded(edge, guard);
    expect(guard.used).toBe(2);
    traceToShapeBorderGuarded(undefined, guard);
    expect(guard.used).toBe(3);
  });

  it('puts both positions back when the trace throws', () => {
    const { edge } = traceMutationGraph();
    const from = edge.from.topLeft as Point;
    // A node without a position makes the trace throw after the source end moved.
    const to = edge.to;
    edge.from.is3D = true;
    edge.points = [newPoint(100, 50), newPoint(300, 50)];
    Object.defineProperty(to, 'shape', {
      get: () => {
        throw new Error('broken shape');
      },
    });
    expect(() => traceToShapeBorderGuarded(edge, new RouteWorkGuard('test', 100))).toThrow(
      'broken shape'
    );
    expect(edge.from.topLeft).toBe(from);
    expect(from).toStrictEqual(newPoint(0, 0));
  });
});

describe('traceToShapeBorder (trace.go)', () => {
  it('moves the end at a 3D node onto its front face, and the node back', () => {
    const g = newGraph();
    const from = node(g, 1, [0, 0], 'Square');
    const to = node(g, 2, [300, 0], 'Square');
    from.is3D = true;
    const edge = connect(g, from, to);
    const start = newPoint(100, 50);
    edge.points = [start, newPoint(300, 50)];
    const topLeft = from.topLeft as Point;
    routingTraceToShapeBorder(edge);
    expect(edge.points).toStrictEqual([newPoint(115, 50), newPoint(300, 50)]);
    expect(edge.points[0]).toBe(start);
    expect(from.topLeft).toBe(topLeft);
    expect(topLeft).toStrictEqual(newPoint(0, 0));
  });

  it('moves the end on the top side of a multiple node onto its front face', () => {
    const g = newGraph();
    const from = node(g, 1, [0, 0], 'Square');
    const to = node(g, 2, [0, 300], 'Square');
    to.isMultiple = true;
    const edge = connect(g, from, to);
    edge.points = [newPoint(50, 100), newPoint(50, 300)];
    routingTraceToShapeBorder(edge);
    expect(edge.points).toStrictEqual([newPoint(50, 100), newPoint(50, 290)]);
    expect(to.topLeft).toStrictEqual(newPoint(0, 300));
  });

  it('leaves a 3D node alone where the route does not reach its offset box', () => {
    const g = newGraph();
    const from = node(g, 1, [0, 0], 'Square');
    const to = node(g, 2, [300, 0], 'Square');
    from.is3D = true;
    const edge = connect(g, from, to);
    edge.points = [newPoint(10, 100), newPoint(10, 300)];
    routingTraceToShapeBorder(edge);
    expect(edge.points).toStrictEqual([newPoint(10, 100), newPoint(10, 300)]);
  });

  it('ignores a route of fewer than two points', () => {
    const g = newGraph();
    const edge = connect(g, node(g, 1, [0, 0], 'Circle'), node(g, 2, [300, 0], 'Circle'));
    edge.points = [newPoint(100, 50)];
    routingTraceToShapeBorder(edge);
    routingTraceToShapeBorder(undefined);
    expect(edge.points).toStrictEqual([newPoint(100, 50)]);
  });
});

/** Two pinned 3D squares, one above the other and touching, and the edge between them. */
function touchingPins(type = 'Square'): { g: Graph; edge: Edge; from: Node; to: Node } {
  const g = newGraph();
  const from = node(g, 1, [0, 0], type);
  const to = node(g, 2, [0, 100], type);
  for (const n of [from, to]) {
    n.fixedTopLeft = newPoint((n.topLeft as Point).x, (n.topLeft as Point).y);
    n.is3D = true;
  }
  const edge = connect(g, from, to);
  edge.points = [newPoint(50, 100), newPoint(50, 100)];
  return { g, edge, from, to };
}

describe('routeTouchingPins (trace.go)', () => {
  it('routes a pinned pair above each other round their left sides', () => {
    const { g, edge } = touchingPins();
    routingTraceEdgesToShapeBorder(g);
    expect(edge.points).toStrictEqual([
      newPoint(0, 50),
      newPoint(-20, 50),
      newPoint(-20, 150),
      newPoint(0, 150),
    ]);
  });

  it('routes a pinned pair side by side under their bottoms', () => {
    const { edge, to } = touchingPins('Hexagon');
    to.topLeft = newPoint(100, 0);
    routeTouchingPins(edge);
    expect(edge.points.slice(1, 3)).toStrictEqual([newPoint(50, 120), newPoint(150, 120)]);
  });

  it('keeps the route of overlapping pins', () => {
    const { edge, to } = touchingPins();
    to.topLeft = newPoint(50, 50);
    routeTouchingPins(edge);
    expect(edge.points).toStrictEqual([newPoint(50, 100), newPoint(50, 100)]);
  });

  it.each([
    ['a circle', (p: ReturnType<typeof touchingPins>) => setShape(p.from, 'Circle')],
    [
      'an icon',
      (p: ReturnType<typeof touchingPins>) => {
        p.to.icon = { position: p.to.label?.position ?? 0, positionFixed: false };
      },
    ],
    [
      'no modifier',
      (p: ReturnType<typeof touchingPins>) => {
        p.from.is3D = false;
        p.to.is3D = false;
      },
    ],
    [
      'a node that is not pinned',
      (p: ReturnType<typeof touchingPins>) => (p.to.fixedTopLeft = undefined),
    ],
    [
      'a curve',
      (p: ReturnType<typeof touchingPins>) => {
        p.edge.isCurve = true;
      },
    ],
    [
      'a third node',
      (p: ReturnType<typeof touchingPins>) => {
        node(p.g, 3, [500, 500], 'Square');
      },
    ],
  ])('keeps the route with %s', (_, change) => {
    const pins = touchingPins();
    change(pins);
    routeTouchingPins(pins.edge);
    expect(pins.edge.points).toStrictEqual([newPoint(50, 100), newPoint(50, 100)]);
  });
});
