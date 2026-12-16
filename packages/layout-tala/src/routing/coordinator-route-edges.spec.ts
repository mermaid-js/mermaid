// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing), Copyright 2022 Terrastruct Inc.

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
// `TestTreePathAlignment` is in tree-path-alignment.spec.ts, with `trees.Preprocess` (#1469).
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

/** How the leaves of `annotatedTree` differ from Go's test. */
interface TreeOptions {
  /** The leaves' left edges; the hub is at 180. */
  xs?: number[];
  /** The leaves whose edge has a caption at the hub; all by default. */
  captions?: number[];
  /** The leaves whose edge was authored in reverse. */
  reversed?: number[];
  captionHeight?: number;
}

/**
 * A hub with leaves below it, each on a tree edge, with captions at the hub: the graph of Go's
 * annotated tree test after `trees.Preprocess` and `trees.Place`.
 */
function annotatedTree(options: TreeOptions = {}): Graph {
  const xs = options.xs ?? [0, 180, 360];
  const g = newGraph();
  const hub = add(g, 1, 100, 100, 180, 0);
  const roots = [];
  for (const [i, x] of xs.entries()) {
    const leaf = add(g, i + 2, 80, 60, x, 200);
    const edge = connect(g, hub, leaf);
    edge.targetArrowhead = 'triangle';
    if (options.captions?.includes(i) ?? true) {
      edge.sourceArrowheadLabel = {
        text: 'Status',
        width: 42,
        height: options.captionHeight ?? 16,
        position: 0,
        positionFixed: false,
      };
    }
    edge.reversedForLayout = options.reversed?.includes(i) ?? false;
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

const starts = (g: Graph): (Point | undefined)[] => g.edges.map((edge) => edge.points[0]);

describe('a tree with captions at one port', () => {
  const trunk = newPoint(230, 100);

  it('gives each caption a port of its own when the routers find one', () => {
    const g = annotatedTree();
    routeEdges(g);
    expect(starts(g)).toEqual([newPoint(180, 75), trunk, newPoint(280, 75)]);
  });

  it('keeps the tree routes when the other searches run out of work (TestAnnotatedTreeKeepsReadyRoutesWhenAlternateSearchExhausts)', () => {
    const g = annotatedTree();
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

  it('has no fallback unless every edge has a rule route', () => {
    // A fourth edge that is no tree edge, between two nodes of their own. The tree edges keep
    // their rule routes at the trunk: no branch is handed to the routers, which have work
    // enough here to give each caption a port.
    const g = annotatedTree();
    const far = connect(g, add(g, 8, 60, 60, 900, 0), add(g, 9, 60, 60, 1100, 0));
    routeEdges(g);
    expect(starts(g).slice(0, 3)).toEqual([trunk, trunk, trunk]);
    expect(far.points).toEqual([newPoint(960, 30), newPoint(1100, 30)]);
  });

  // Two captions at the hub, on the two left leaves; the third leaf has none. The routers
  // give the two a port each on the hub's left face, on either side of its middle.
  const twoCaptions = { xs: [-300, -150, 360], captions: [0, 1], captionHeight: 40 };

  it('separates two captions that stay apart on ports of their own', () => {
    const g = annotatedTree(twoCaptions);
    routeEdges(g);
    expect(starts(g)).toEqual([newPoint(180, 25), newPoint(180, 75), trunk]);
  });

  it('keeps the shared port when separate ports would lay two opposing captions over each other (obscuresOpposingTreeCaptions)', () => {
    // The second edge was authored in reverse, so its caption is on the other side of its
    // line: on separate ports of one face the two captions would overlap, and at the shared
    // trunk they lie on either side of it.
    const g = annotatedTree({ ...twoCaptions, reversed: [1] });
    routeEdges(g);
    expect(starts(g)).toEqual([trunk, trunk, trunk]);
    expect(g.edges.map((edge) => edge.points.length)).toEqual([4, 4, 4]);
  });

  it('separates two opposing captions that do not overlap on their own ports', () => {
    // The first edge reversed instead: its caption turns away from the other.
    const g = annotatedTree({ ...twoCaptions, reversed: [0] });
    routeEdges(g);
    expect(starts(g)).toEqual([newPoint(180, 50), newPoint(180, 75), trunk]);
  });
});
