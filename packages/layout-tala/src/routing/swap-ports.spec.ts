// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/swap_ports_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/swap_ports_test.go (d2 411e9ce52),
// with the port swapping cases of post_route_atomicity_test.go: `swapMutationGraph`, the "swap
// hostile pairs" case of `TestPostRouteStagesEnforceInjectedWorkLimits` and the "swap ports"
// case of `TestPostRouteStageWorkLimitsRollBackAfterMutation`. Go's
// `TestSwapEdgePortsDoesNotReportRolledBackSwap` cancels the context while a swap is tentative;
// the port has no context, and a work limit there throws, so no swap is reported either way;
// the rollback after a tentative swap is checked at a work limit, and after a panic, as Go's
// `TestPostRouteStagePanicRestoresExactRoute` does for SimplifyEdgeRoutes.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { NO_ARROWHEAD, TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { addNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { center } from '../layoutgraph/node-geometry.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import {
  MAX_ROUTE_STAGE_WORK_UNITS,
  RouteStageWorkLimitError,
  RouteWorkGuard,
  runAtomicRouteStage,
  runAtomicRouteStageWithGuard,
} from './route-stage-guard.ts';
import {
  captureExactRoute,
  ProbeError,
  ProbeGuard,
  routeChanged,
} from './coordinator-spec-helpers.ts';
import { swapAllEdgePortsWithWorkLimit, swapEdgePortsGuarded } from './swap-ports.ts';
import {
  copyEdgePointsGuarded,
  insertEdgePointGuarded,
  isEdgeLShaped,
  isEdgeSShaped,
  isEdgeUShaped,
  pointsAt,
  removeEdgePointsGuarded,
} from './swap-ports-points.ts';

function placed(g: Graph, id: number, width: number, height: number, x: number, y: number): Node {
  const node = addNode(g, newNode(id, width, height));
  node.topLeft = newPoint(x, y);
  return node;
}

const pts = (...xy: number[]): Point[] => {
  const points: Point[] = [];
  for (let i = 0; i < xy.length; i += 2)
    points.push(newPoint(xy[i] as number, xy[i + 1] as number));
  return points;
};

const values = (edge: Edge) => edge.points.map((p) => ({ x: p.x, y: p.y }));

/** The spec helper `swapEdgePorts` of swap_ports_test.go: one node, as an atomic stage. */
function swapEdgePorts(n: Node): boolean {
  let swapped = false;
  runAtomicRouteStage(
    'SwapEdgePorts',
    n.graph as Graph,
    n.edges,
    MAX_ROUTE_STAGE_WORK_UNITS,
    (guard) => {
      swapped = swapEdgePortsGuarded(n, guard);
    }
  );
  return swapped;
}

describe('swapEdgePorts', () => {
  it('swaps the ports of two edges that cross at a node (TestSwapEdgePorts)', () => {
    const g = newGraph();
    const n1 = placed(g, 1, 200, 100, 0, 150);
    const n2 = placed(g, 2, 50, 50, 200, 0);
    const n3 = placed(g, 3, 50, 50, 100, 175);
    const c2 = center(n2);
    const e1 = connect(g, n3, n2);
    e1.points = pts(138, 175, 138, c2.y, 200, c2.y);
    const e2 = connect(g, n2, n3);
    e2.points = pts(c2.x, 50, c2.x, 75, 112, 75, 112, 175);
    addNodeToContainer(g, undefined, n1);
    addNodeToContainer(g, undefined, n2);
    addNodeToContainer(g, n1, n3);

    expect(swapEdgePorts(n3)).toBe(true);
    expect(values(e1)).toStrictEqual(
      values({ points: pts(112, 175, 112, c2.y, 200, c2.y) } as Edge)
    );
    expect(values(e2)).toStrictEqual(
      values({ points: pts(c2.x, 50, c2.x, 75, 138, 75, 138, 175) } as Edge)
    );
  });

  /** The graph of TestInvalidSwapNodeOverlap and TestInvalidSwapArrowhead. */
  function blockedGraph(arrowheads: boolean): { n3: Node; edges: Edge[] } {
    const g = newGraph();
    const n1 = arrowheads ? placed(g, 1, 50, 50, 10, 0) : placed(g, 1, 100, 50, 50, 0);
    const n2 = placed(g, 2, 50, 50, 200, 0);
    const n3 = placed(g, 2, 200, 100, 0, 150);
    const e1 = connect(g, n3, n2);
    e1.points = pts(175, 150, 175, 25, 200, 25);
    const e2 = connect(g, n2, n3);
    const e2x = arrowheads ? 125 : 75;
    e2.points = pts(225, 50, 225, 75, e2x, 75, e2x, 150);
    const e3 = connect(g, n3, n1);
    e3.points = arrowheads ? pts(125, 150, 125, 25, 60, 25) : pts(125, 150, 125, 50);
    if (arrowheads) {
      e1.sourceArrowhead = NO_ARROWHEAD;
      e1.targetArrowhead = TRIANGLE_ARROWHEAD;
      e2.sourceArrowhead = NO_ARROWHEAD;
      e2.targetArrowhead = TRIANGLE_ARROWHEAD;
      e3.sourceArrowhead = TRIANGLE_ARROWHEAD;
      e3.targetArrowhead = TRIANGLE_ARROWHEAD;
    }
    return { n3, edges: [e1, e2, e3] };
  }

  it('does not swap when a route would cross another node (TestInvalidSwapNodeOverlap)', () => {
    const { n3, edges } = blockedGraph(false);
    const before = edges.map(values);
    swapEdgePorts(n3);
    expect(edges.map(values)).toStrictEqual(before);
  });

  it('does not swap shared ports with other arrowheads (TestInvalidSwapArrowhead)', () => {
    const { n3, edges } = blockedGraph(true);
    const before = edges.map(values);
    swapEdgePorts(n3);
    expect(edges.map(values)).toStrictEqual(before);
  });
});

/** Go's `swapMutationGraph` (post_route_atomicity_test.go). */
function swapMutationGraph(): { graph: Graph; edge: Edge } {
  const g = newGraph();
  const container = placed(g, 1, 200, 100, 0, 150);
  const remote = placed(g, 2, 50, 50, 200, 0);
  const node = placed(g, 3, 50, 50, 100, 175);
  const first = connect(g, node, remote);
  first.points = pts(138, 175, 138, 25, 200, 25);
  const second = connect(g, remote, node);
  second.points = pts(225, 50, 225, 75, 112, 75, 112, 175);
  addNodeToContainer(g, undefined, container);
  addNodeToContainer(g, undefined, remote);
  addNodeToContainer(g, container, node);
  return { graph: g, edge: first };
}

describe('the SwapEdgePorts work limits', () => {
  it('stop the swaps of a node at an injected limit (swap hostile pairs)', () => {
    const { graph } = swapMutationGraph();
    const guard = new RouteWorkGuard('swap hostile pairs', 64);
    expect(() => {
      for (const node of graph.nodes) swapEdgePortsGuarded(node, guard);
    }).toThrow(/work exceeds limit/);
  });

  it('roll a tentative swap back exactly (swap ports)', () => {
    for (let limit = 1; limit <= 10_000; limit++) {
      const { graph, edge } = swapMutationGraph();
      const points = [...edge.points];
      const pointValues = values(edge);
      const xs = pointValues.map((p) => p.x);
      const ys = pointValues.map((p) => p.y);
      // Go's `observeRouteMutation` watches the route at each poll of the context, which Go's
      // guard does on every charge; here the guard watches it on every charge.
      const guard = new ObservingGuard(
        limit,
        () =>
          edge.points.length !== points.length ||
          edge.points.some((p, i) => p !== points[i] || p.x !== xs[i] || p.y !== ys[i])
      );
      try {
        runAtomicRouteStageWithGuard(graph, [], guard, (g) => {
          for (const node of graph.nodes) {
            g.step();
            swapEdgePortsGuarded(node, g);
          }
        });
        break;
      } catch (error) {
        expect(error).toBeInstanceOf(RouteStageWorkLimitError);
        if (!guard.observed) continue;
        // The same point objects, with the same values, as before the stage.
        expect(edge.points).toHaveLength(points.length);
        edge.points.forEach((point, i) => expect(point).toBe(points[i]));
        expect(values(edge)).toStrictEqual(pointValues);
        return;
      }
    }
    throw new Error('no injected work limit was observed after a tentative route mutation');
  });

  it('are the stage budget of swapAllEdgePortsWithWorkLimit', () => {
    const { graph, edge } = swapMutationGraph();
    const original = values(edge);
    expect(() => swapAllEdgePortsWithWorkLimit(graph, 1)).toThrow(RouteStageWorkLimitError);
    expect(values(edge)).toStrictEqual(original);
    swapAllEdgePortsWithWorkLimit(graph, MAX_ROUTE_STAGE_WORK_UNITS);
    expect(values(edge)).not.toStrictEqual(original);
  });
});

/** A stage guard that notes whether `changed` held at any charge. */
class ObservingGuard extends RouteWorkGuard {
  observed = false;
  private readonly changed: () => boolean;

  constructor(limit: number, changed: () => boolean) {
    super('SwapEdgePorts', limit);
    this.changed = changed;
  }

  override add(units: number): void {
    if (this.changed()) this.observed = true;
    super.add(units);
  }
}

describe('the route shapes and edits of port swapping', () => {
  const edge = (...xy: number[]) => ({ points: pts(...xy) }) as Edge;

  it('tells U, S and L routes apart', () => {
    expect(isEdgeUShaped(edge(0, 0, 0, 10, 20, 10, 20, 0))).toBe(true);
    expect(isEdgeUShaped(edge(0, 0, 10, 0, 10, 20, 0, 20))).toBe(true);
    expect(isEdgeSShaped(edge(0, 0, 0, 10, 20, 10, 20, 20))).toBe(true);
    expect(isEdgeSShaped(edge(0, 0, 0, 10, 20, 10, 20, 0))).toBe(false);
    expect(isEdgeUShaped(edge(0, 0, 0, 10, 20, 10))).toBe(false);
    expect(isEdgeLShaped(edge(0, 0, 0, 10, 20, 10))).toBe(true);
    expect(isEdgeLShaped(edge(0, 0, 10, 0, 10, 10))).toBe(true);
    expect(isEdgeLShaped(edge(0, 0, 0, 10, 0, 20))).toBe(false);
    expect(isEdgeLShaped(edge(0, 0, 0, 10, 20, 10, 20, 20))).toBe(false);
  });

  it('reads the segments at either end', () => {
    const a = newNode(1, 1, 1);
    const b = newNode(2, 1, 1);
    const e = { ...edge(0, 0, 1, 1, 2, 2, 3, 3), from: a, to: b } as Edge;
    expect(pointsAt(e, a)).toStrictEqual([e.points[0], e.points[1], e.points[2]]);
    expect(pointsAt(e, b)).toStrictEqual([e.points[3], e.points[2], e.points[1]]);
  });

  it('copies, inserts and removes points with a step for each', () => {
    const guard = new RouteWorkGuard('edit', 1000);
    const e = edge(0, 0, 1, 1, 2, 2);
    const copies = copyEdgePointsGuarded(e, guard);
    expect(copies).toStrictEqual(e.points);
    expect(copies[0]).not.toBe(e.points[0]);
    expect(guard.used).toBe(3);
    const p = newPoint(9, 9);
    insertEdgePointGuarded(e, p, 3, guard);
    expect(e.points[3]).toBe(p);
    insertEdgePointGuarded(e, newPoint(8, 8), 0, guard);
    expect(values(e).map((q) => q.x)).toStrictEqual([8, 0, 1, 2, 9]);
    removeEdgePointsGuarded(e, guard, 1, 3);
    expect(values(e).map((q) => q.x)).toStrictEqual([8, 1, 9]);
    expect(() => insertEdgePointGuarded(e, p, 5, guard)).toThrow(/out of bounds/);
    expect(() => removeEdgePointsGuarded(e, guard, 0, 1, 2, 3)).toThrow(/exceeds route length/);
  });
});

// A counterpart of Go's `TestPostRouteStagePanicRestoresExactRoute` (which tests
// SimplifyEdgeRoutes only) for port swapping: a `ProbeGuard` throws a `ProbeError`, no routing
// error, at the first charge after the route changed, as Go's `panicWhenRouteMutates` panics
// from the context poll. The stage rethrows it and restores the exact route.
describe('a panic in the SwapEdgePorts stage', () => {
  it('restores the exact route', () => {
    const { graph, edge } = swapMutationGraph();
    const snapshot = captureExactRoute(edge);
    const probe = new ProbeGuard('SwapEdgePorts', () => {
      if (routeChanged(snapshot)) throw new ProbeError('post-route mutation probe');
    });
    expect(() => {
      runAtomicRouteStageWithGuard(graph, [], probe, (g) => {
        for (const node of graph.nodes) {
          g.step();
          swapEdgePortsGuarded(node, g);
        }
      });
    }).toThrow(ProbeError);
    expect(routeChanged(snapshot)).toBe(false);
  });
});
