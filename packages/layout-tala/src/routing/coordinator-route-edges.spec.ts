// Ported from d2 d2layouts/d2talalayout/internal/routing (d2 411e9ce52), the tests that route a
// whole subgraph through `routeEdgesWithResourceGuards`:
// `TestRouteSearchLimitPreservesGraphRoutes` (route_search_resource_test.go, without Go's
// telemetry: the guards' `used` is that total), `TestEdgeRoutingNestedWorkBudgetIsSharedAcrossSubgraphs`
// and `TestConcurrentRouteFlavorsShareRaceSafeAggregateBudget` (edge_routing_stage_resource_test.go;
// the flavors run one after another here) and the route half of
// `TestTinyNodeRoutesDirectlyToNodeAbove` (ovg_test.go).
//
// `TestAnnotatedTreeKeepsReadyRoutesWhenAlternateSearchExhausts` (tree_routing_test.go) makes
// its tree with `trees.Preprocess` and `trees.Place`; `Preprocess` is #1469's, so the tree is
// made by hand here, as those leave it: the hub is the root sentinel of three leaves below it.
// Not ported yet, for the same reason: `TestTreePathAlignment`, whose tree `trees.Place` must
// place.
import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { computeCellSize } from '../layoutgraph/graph-cell-size.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { newNode } from '../layoutgraph/node.ts';
import { buildNodeToTree, newTree } from '../layoutgraph/tree.ts';
import { UNBOUNDED_WORK } from '../layoutgraph/work.ts';
import { DEFAULT_FLAVOR, SHORTEST_TO_LONGEST } from './coordinator-flavors.ts';
import { routeEdgesWithResourceGuards } from './coordinator-route-edges.ts';
import { defaultOVGBuildLimits, OVGBuildGuard } from './ovg-resource.ts';
import {
  MAX_ROUTE_SEARCH_WORK_UNITS,
  RouteSearchWorkGuard,
  RouteSearchWorkLimitError,
} from './route-search-guard.ts';
import {
  MAX_EDGE_ROUTING_STAGE_WORK_UNITS,
  RouteStageWorkLimitError,
  RouteWorkGuard,
} from './route-stage-guard.ts';
import type { WorkBudget } from './work.ts';

function add(g: Graph, id: number, w: number, h: number, x: number, y: number) {
  const node = newNode(id, w, h);
  node.topLeft = newPoint(x, y);
  addNewNodeToContainer(g, undefined, node);
  return node;
}

/** Go's test helper `routeEdgesWithSearchWorkLimit`. */
function routeEdges(
  g: Graph,
  searchWorkLimit = MAX_ROUTE_SEARCH_WORK_UNITS,
  aggregate?: WorkBudget
): void {
  const guard = new OVGBuildGuard(defaultOVGBuildLimits(), aggregate);
  routeEdgesWithResourceGuards(g, [], guard, searchWorkLimit);
}

describe('routeEdgesWithResourceGuards', () => {
  it('routes a tiny node straight to the node above (TestTinyNodeRoutesDirectlyToNodeAbove)', () => {
    const g = newGraph();
    const tiny = addNode(g, newNode(1, 1, 1));
    tiny.topLeft = newPoint(100, 100);
    const target = addNode(g, newNode(2, 20, 20));
    target.topLeft = newPoint(90, 0);
    const edge = connect(g, tiny, target);
    computeCellSize(g);
    routeEdges(g);
    expect(edge.points).toEqual([newPoint(100, 100), newPoint(100, 20)]);
  });

  it('keeps every route when the search runs out of work (TestRouteSearchLimitPreservesGraphRoutes)', () => {
    const g = newGraph();
    const source = add(g, 1, 40, 40, 0, 0);
    const target = add(g, 2, 40, 40, 600, 420);
    const edge = connect(g, source, target);
    // Obstacles force real search work.
    for (let row = 0; row < 5; row++) {
      for (let column = 0; column < 5; column++) {
        const obstacle = newNode(3 + row * 5 + column, 50, 50);
        obstacle.topLeft = newPoint(100 + column * 90, 60 + row * 70);
        addNode(g, obstacle);
      }
    }
    const points: Point[] = [
      newPoint(40, 20),
      newPoint(70, 20),
      newPoint(70, -40),
      newPoint(620, -40),
      newPoint(620, 420),
    ];
    edge.points = points;
    const values = points.map((p) => ({ ...p }));
    const stage = new RouteWorkGuard('EdgeRouting', Number.MAX_SAFE_INTEGER);
    expect(() => routeEdges(g, 5_000, stage)).toThrow(RouteSearchWorkLimitError);
    // The failure came after real guarded work.
    expect(stage.used).toBeGreaterThan(0);
    expect(edge.points).toBe(points);
    edge.points.forEach((p, index) => {
      expect(p).toBe(points[index]);
      expect(p).toEqual(values[index]);
    });
    // With the default budget the same graph is routed.
    routeEdges(g);
    expect(edge.points).not.toBe(points);
    expect(edge.points.length).toBeGreaterThanOrEqual(2);
  });

  it("shares the stage's budget across subgraphs (TestEdgeRoutingNestedWorkBudgetIsSharedAcrossSubgraphs)", () => {
    const component = (id: number): { g: Graph; edge: Edge } => {
      const g = newGraph();
      const from = add(g, id, 10, 10, 0, 0);
      const to = add(g, id + 1, 10, 10, 100, 0);
      const edge = connect(g, from, to);
      computeCellSize(g);
      return { g, edge };
    };
    const route = (stageGuard: RouteWorkGuard, ids: number[]): void => {
      const ovgGuard = new OVGBuildGuard(defaultOVGBuildLimits(), stageGuard);
      for (const id of ids) {
        routeEdgesWithResourceGuards(component(id).g, [], ovgGuard, MAX_ROUTE_SEARCH_WORK_UNITS);
      }
    };
    const measure = new RouteWorkGuard('EdgeRouting', Number.MAX_SAFE_INTEGER);
    route(measure, [1]);
    expect(measure.used).toBeGreaterThan(0);
    // The second subgraph would fit each newly made nested guard. One unit of the stage is
    // left, so those guards cannot reset the whole stage's budget. (Go lowers the limit of
    // the guard it measured with; a guard's limit is fixed here.)
    const stageGuard = new RouteWorkGuard('EdgeRouting', measure.used + 1);
    expect(() => route(stageGuard, [1, 100])).toThrow(RouteStageWorkLimitError);
    expect(stageGuard.used).toBeGreaterThanOrEqual(measure.used);
  });

  it('flavor guards charge one stage budget (TestConcurrentRouteFlavorsShareRaceSafeAggregateBudget)', () => {
    const stepsPerFlavor = 1_000;
    const stageGuard = new RouteWorkGuard('EdgeRouting', 2 * stepsPerFlavor);
    const first = new RouteSearchWorkGuard(DEFAULT_FLAVOR, MAX_ROUTE_SEARCH_WORK_UNITS, stageGuard);
    const second = new RouteSearchWorkGuard(
      SHORTEST_TO_LONGEST,
      MAX_ROUTE_SEARCH_WORK_UNITS,
      stageGuard
    );
    for (const guard of [first, second]) {
      for (let i = 0; i < stepsPerFlavor; i++) guard.step();
    }
    expect(() => first.step()).toThrow(RouteStageWorkLimitError);
  });
});

/**
 * A hub with `leaves` leaves below it, each on a tree edge with a caption at the hub: the
 * graph of Go's annotated tree test after `trees.Preprocess` and `trees.Place`.
 */
function annotatedTree(leaves: number): Graph {
  const g = newGraph();
  const hub = add(g, 1, 100, 100, 180, 0);
  const roots = [];
  for (let i = 0; i < leaves; i++) {
    const leaf = add(g, i + 2, 80, 60, i * 180, 200);
    const edge = connect(g, hub, leaf);
    edge.targetArrowhead = 'triangle';
    edge.sourceArrowheadLabel = {
      text: 'Status',
      width: 42,
      height: 16,
      position: 0,
      positionFixed: false,
    };
    const tree = newTree(leaf);
    tree.sentinelEdge = edge;
    tree.orientation = Orientation.Bottom;
    roots.push(tree);
  }
  g.trees.set(hub, roots);
  g.nodeToTree = buildNodeToTree(g.trees, UNBOUNDED_WORK);
  computeCellSize(g);
  return g;
}

describe('a tree with captions at one port', () => {
  const trunk = newPoint(230, 100);

  it('gives each caption a port of its own when the routers find one', () => {
    const g = annotatedTree(3);
    routeEdges(g);
    const starts = g.edges.map((edge) => edge.points[0]);
    expect(starts).toEqual([newPoint(180, 75), trunk, newPoint(280, 75)]);
  });

  it('keeps the tree routes when the other searches run out of work (TestAnnotatedTreeKeepsReadyRoutesWhenAlternateSearchExhausts)', () => {
    const g = annotatedTree(3);
    // Each alternate exhausts its own search budget, but the tree routes were prepared
    // within that budget before.
    const searchLimit = 5_000;
    const stage = new RouteWorkGuard('EdgeRouting', MAX_EDGE_ROUTING_STAGE_WORK_UNITS);
    routeEdges(g, searchLimit, stage);
    for (const edge of g.edges) {
      expect(edge.points.length).toBeGreaterThanOrEqual(2);
      // The shared trunk of the tree drawing.
      expect(edge.points[0]).toEqual(trunk);
      edge.points = [];
    }
    // The same attempt fails as a whole when the stage cannot pay for the work these
    // optional searches did.
    const limited = new RouteWorkGuard('EdgeRouting', stage.used - 1);
    expect(() => routeEdges(g, searchLimit, limited)).toThrow(RouteStageWorkLimitError);
    for (const edge of g.edges) expect(edge.points).toEqual([]);
  });

  it('checks two opposing captions, one on an edge authored in reverse', () => {
    const g = annotatedTree(2);
    const other = add(g, 9, 60, 60, 400, 20);
    connect(g, g.nodes[0] as (typeof g.nodes)[number], other);
    (g.edges[1] as Edge).reversedForLayout = true;
    routeEdges(g);
    for (const edge of g.edges) expect(edge.points.length).toBeGreaterThanOrEqual(2);
  });
});
