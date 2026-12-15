// Mermaid's own code, under the MIT License: see the NOTICE file.

// Specs of this port for the tree caption checks of d2
// d2layouts/d2talalayout/internal/routing/coordinator.go (d2 411e9ce52),
// `treeCaptionsClearNodes` and `obscuresOpposingTreeCaptions`, and for the flavor selection
// that uses the first (`shortestResponse`, part of `routeEdgesWithResourceGuards`). Go has no
// unit test of them and no TALA case reaches them (no case has an arrowhead label on a tree
// edge), so each branch is pinned here on routes made by hand.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import {
  DEFAULT_FLAVOR,
  LONGEST_TO_SHORTEST,
  SHORTEST_TO_LONGEST,
  TOP_DOWN_LEFT_RIGHT,
} from './coordinator-flavors.ts';
import type { GenerateRouteResponse, RouteGenerationFlavor } from './coordinator-flavors.ts';
import { routeFlavorsOf, shortestResponse } from './coordinator-route-edges.ts';
import {
  obscuresOpposingTreeCaptions,
  treeCaptionsClearNodes,
} from './coordinator-tree-captions.ts';
import type { TreeAnnotations } from './coordinator-tree-captions.ts';
import { newOVGNode } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import type { Route } from './route.ts';
import { MAX_ROUTE_SEARCH_WORK_UNITS, RouteSearchWorkGuard } from './route-search-guard.ts';

function add(g: Graph, id: number, w: number, h: number, x: number, y: number): Node {
  const node = newNode(id, w, h);
  node.topLeft = newPoint(x, y);
  addNewNodeToContainer(g, undefined, node);
  return node;
}

const work = (
  flavor: RouteGenerationFlavor = DEFAULT_FLAVOR,
  limit = MAX_ROUTE_SEARCH_WORK_UNITS
) => new RouteSearchWorkGuard(flavor, limit);

/** A route through `points` (its ports and turns), between the centers of its edge's ends. */
function routeOf(edge: Edge, points: [number, number][]): Route {
  const center = (n: Node): OVGNode =>
    newOVGNode(newPoint((n.topLeft?.x ?? 0) + n.width / 2, (n.topLeft?.y ?? 0) + n.height / 2));
  const inner = points.map(([x, y]) => newOVGNode(newPoint(x, y)));
  return {
    gEdge: edge,
    ovgNodes: [center(edge.from), ...inner, center(edge.to)],
    fromPort: { ...(inner[0] as OVGNode).point },
    toPort: { ...(inner[inner.length - 1] as OVGNode).point },
  };
}

/**
 * A hub with three leaves far below, the first two to its left with a caption at the hub (42
 * wide, 40 high). `reversed` are the leaves whose edge was authored in reverse.
 */
function captionedHub(reversed: number[] = []) {
  const g = newGraph();
  const hub = add(g, 1, 100, 100, 180, 0);
  const edges = [-300, -150, 360].map((x, i) => {
    const edge = connect(g, hub, add(g, i + 2, 80, 60, x, 400));
    edge.reversedForLayout = reversed.includes(i);
    if (i < 2) {
      edge.sourceArrowheadLabel = {
        text: 'Status',
        width: 42,
        height: 40,
        position: 0,
        positionFixed: false,
      };
    }
    return edge;
  });
  const [first, second] = edges as [Edge, Edge, Edge];
  const annotations: TreeAnnotations = {
    parents: new Map([
      [first, hub],
      [second, hub],
    ]),
    counts: new Map([[hub, 2]]),
    nodes: g.nodes,
    nearby: [],
  };
  // The tree drawing: both from the trunk at the hub's bottom.
  const ready = [
    routeOf(first, [
      [230, 100],
      [230, 250],
      [-260, 250],
      [-260, 400],
    ]),
    routeOf(second, [
      [230, 100],
      [230, 250],
      [-110, 250],
      [-110, 400],
    ]),
  ];
  // Ports of their own on the hub's left face, on either side of its middle (y 50).
  const selected = [
    routeOf(first, [
      [180, 25],
      [-260, 25],
      [-260, 400],
    ]),
    routeOf(second, [
      [180, 75],
      [-110, 75],
      [-110, 400],
    ]),
  ];
  return { g, hub, first, second, annotations, ready, selected };
}

describe('treeCaptionsClearNodes', () => {
  it('is true when no caption of a shared parent lies over a node', () => {
    const { annotations, ready, selected } = captionedHub();
    expect(treeCaptionsClearNodes(ready, annotations, work())).toBe(true);
    expect(treeCaptionsClearNodes(selected, annotations, work())).toBe(true);
  });

  it('is false when a caption lies over a node of the subgraph or a nearby one', () => {
    const { g, annotations, ready } = captionedHub();
    // Beside the trunk, just below the hub, where the captions are.
    const blocker = newNode(9, 100, 30);
    blocker.topLeft = newPoint(190, 110);
    expect(treeCaptionsClearNodes(ready, { ...annotations, nearby: [blocker] }, work())).toBe(
      false
    );
    expect(
      treeCaptionsClearNodes(ready, { ...annotations, nodes: [...g.nodes, blocker] }, work())
    ).toBe(false);
    // A container is no body to hide a caption behind.
    blocker.isContainer = true;
    expect(treeCaptionsClearNodes(ready, { ...annotations, nearby: [blocker] }, work())).toBe(true);
  });

  it('looks only at edges whose parent has several captions', () => {
    const { hub, annotations, ready } = captionedHub();
    const blocker = newNode(9, 100, 30);
    blocker.topLeft = newPoint(190, 110);
    const single = { ...annotations, nearby: [blocker], counts: new Map([[hub, 1]]) };
    expect(treeCaptionsClearNodes(ready, single, work())).toBe(true);
    expect(treeCaptionsClearNodes(ready, { ...single, parents: new Map() }, work())).toBe(true);
  });

  it('charges a step for each route, its nodes and each node looked at', () => {
    const { annotations, ready } = captionedHub();
    const guard = work();
    treeCaptionsClearNodes(ready, annotations, guard);
    // Two routes of six nodes, each checked against the subgraph's four nodes.
    expect(guard.used).toBe(2 * (1 + 6 + 4));
  });
});

describe('obscuresOpposingTreeCaptions', () => {
  it('is true when separate ports lay two opposing captions over each other and the trunk keeps them apart', () => {
    const { annotations, ready, selected } = captionedHub([1]);
    expect(obscuresOpposingTreeCaptions(ready, selected, annotations, work())).toBe(true);
  });

  it('needs exactly one edge authored in reverse', () => {
    for (const reversed of [[], [0, 1]]) {
      const { annotations, ready, selected } = captionedHub(reversed);
      expect(obscuresOpposingTreeCaptions(ready, selected, annotations, work())).toBe(false);
    }
  });

  it('is false when the captions on their own ports do not overlap', () => {
    // The first edge reversed: its caption turns away from the second's.
    const { annotations, ready, selected } = captionedHub([0]);
    expect(obscuresOpposingTreeCaptions(ready, selected, annotations, work())).toBe(false);
  });

  it('compares only one-bend exits on one face, on either side of its middle', () => {
    const { first, second, annotations, ready } = captionedHub([1]);
    const obscures = (selected: Route[]): boolean =>
      obscuresOpposingTreeCaptions(ready, selected, annotations, work());
    const upper = routeOf(first, [
      [180, 25],
      [-260, 25],
      [-260, 400],
    ]);
    const lower = routeOf(second, [
      [180, 75],
      [-110, 75],
      [-110, 400],
    ]);
    expect(obscures([upper, lower])).toBe(true);
    // A dogleg.
    const dogleg = routeOf(second, [
      [180, 75],
      [-50, 75],
      [-50, 300],
      [-110, 300],
      [-110, 400],
    ]);
    expect(obscures([upper, dogleg])).toBe(false);
    // Both above the middle of the face.
    expect(
      obscures([
        upper,
        routeOf(second, [
          [180, 45],
          [-110, 45],
          [-110, 400],
        ]),
      ])
    ).toBe(false);
    // Another face.
    expect(
      obscures([
        upper,
        routeOf(second, [
          [205, 100],
          [205, 430],
          [-70, 430],
        ]),
      ])
    ).toBe(false);
  });

  it('is false for a parent with fewer than three edges, a labelled edge or a caption at the far end', () => {
    const base = (): ReturnType<typeof captionedHub> => captionedHub([1]);
    const obscures = (c: ReturnType<typeof captionedHub>): boolean =>
      obscuresOpposingTreeCaptions(c.ready, c.selected, c.annotations, work());
    const labelled = base();
    labelled.first.label = { text: 'x', width: 10, height: 10, position: 0, positionFixed: false };
    expect(obscures(labelled)).toBe(false);
    const farEnd = base();
    farEnd.first.targetArrowheadLabel = farEnd.first.sourceArrowheadLabel;
    expect(obscures(farEnd)).toBe(false);
    const twoEdges = base();
    twoEdges.hub.edges.pop();
    expect(obscures(twoEdges)).toBe(false);
  });

  it('is false when the tree routes leave from different ports, overlap, or lie over a node', () => {
    const { first, second, annotations, ready, selected } = captionedHub([1]);
    const otherPort = routeOf(second, [
      [255, 100],
      [255, 250],
      [-110, 250],
      [-110, 400],
    ]);
    expect(
      obscuresOpposingTreeCaptions([ready[0] as Route, otherPort], selected, annotations, work())
    ).toBe(false);
    const blocker = newNode(9, 100, 30);
    blocker.topLeft = newPoint(190, 110);
    const blocked = { ...annotations, nearby: [blocker] };
    expect(obscuresOpposingTreeCaptions(ready, selected, blocked, work())).toBe(false);
    // Fewer than two captioned tree routes: nothing to compare.
    expect(obscuresOpposingTreeCaptions([ready[0] as Route], selected, annotations, work())).toBe(
      false
    );
    expect(first.reversedForLayout).toBe(false);
    expect(second.reversedForLayout).toBe(true);
  });
});

describe('the flavors of a subgraph', () => {
  it('are three, or TopDownLeftRight alone when the first node is in a hierarchy', () => {
    const g = newGraph();
    const first = add(g, 1, 10, 10, 0, 0);
    const second = add(g, 2, 10, 10, 100, 0);
    expect(routeFlavorsOf(g)).toEqual([SHORTEST_TO_LONGEST, LONGEST_TO_SHORTEST, DEFAULT_FLAVOR]);
    second.hierarchy = { nodes: [second] } as unknown as Node['hierarchy'];
    expect(routeFlavorsOf(g)).toHaveLength(3);
    first.hierarchy = second.hierarchy;
    expect(routeFlavorsOf(g)).toEqual([TOP_DOWN_LEFT_RIGHT]);
  });
});

describe('shortestResponse', () => {
  const FLAVORS = [SHORTEST_TO_LONGEST, LONGEST_TO_SHORTEST, DEFAULT_FLAVOR];

  function responses(distances: Partial<Record<RouteGenerationFlavor, number>>) {
    const map = new Map<RouteGenerationFlavor, GenerateRouteResponse>();
    for (const [flavor, distance] of Object.entries(distances) as [
      RouteGenerationFlavor,
      number,
    ][]) {
      map.set(flavor, { routes: [], distance, err: undefined, flavor, work: work(flavor) });
    }
    return map;
  }

  const winner = (distances: Partial<Record<RouteGenerationFlavor, number>>) => {
    const map = responses(distances);
    const best = shortestResponse(FLAVORS, map, undefined);
    return [...map.values()].find((response) => response.work === best.work)?.flavor;
  };

  it('takes the shortest flavor', () => {
    expect(winner({ ShortestToLongest: 300, LongestToShortest: 200, Default: 250 })).toBe(
      LONGEST_TO_SHORTEST
    );
    expect(winner({ ShortestToLongest: 300, LongestToShortest: 310, Default: 100 })).toBe(
      DEFAULT_FLAVOR
    );
  });

  it('gives a tie to the earlier flavor in the declared order', () => {
    expect(winner({ ShortestToLongest: 200, LongestToShortest: 200, Default: 200 })).toBe(
      SHORTEST_TO_LONGEST
    );
    // The order is the flavors', not the responses'.
    expect(winner({ Default: 200, LongestToShortest: 200 })).toBe(LONGEST_TO_SHORTEST);
  });

  it('compares within the precision: a later flavor shorter by less than it does not win', () => {
    expect(
      winner({ ShortestToLongest: 200, LongestToShortest: 199.99995, Default: 199.99992 })
    ).toBe(SHORTEST_TO_LONGEST);
    expect(winner({ ShortestToLongest: 200, LongestToShortest: 199.9998 })).toBe(
      LONGEST_TO_SHORTEST
    );
  });

  it('has no winner without a response, or with distances that are not finite', () => {
    expect(shortestResponse(FLAVORS, new Map(), undefined)).toEqual({
      routes: undefined,
      work: undefined,
    });
    expect(winner({ ShortestToLongest: Infinity })).toBeUndefined();
  });

  it('with a tree fallback, leaves out a flavor whose captions lie over a node', () => {
    const { annotations, ready, selected } = captionedHub();
    const blocker = newNode(9, 100, 30);
    blocker.topLeft = newPoint(190, 110);
    const blocked: TreeAnnotations = { ...annotations, nearby: [blocker] };
    const map = responses({ ShortestToLongest: 100, LongestToShortest: 200 });
    // The shorter flavor's captions are at the trunk, over the blocker; the longer one's are not.
    (map.get(SHORTEST_TO_LONGEST) as GenerateRouteResponse).routes = ready;
    (map.get(LONGEST_TO_SHORTEST) as GenerateRouteResponse).routes = selected;
    expect(shortestResponse(FLAVORS, map, blocked).routes).toBe(selected);
    expect(shortestResponse(FLAVORS, map, annotations).routes).toBe(ready);
    expect(shortestResponse(FLAVORS, map, undefined).routes).toBe(ready);
  });

  it('with a tree fallback, leaves out a flavor whose budget ends in the caption check', () => {
    const { annotations, ready, selected } = captionedHub();
    const map = responses({ ShortestToLongest: 100, LongestToShortest: 200 });
    const short = map.get(SHORTEST_TO_LONGEST) as GenerateRouteResponse;
    short.routes = ready;
    short.work = work(SHORTEST_TO_LONGEST, 3);
    (map.get(LONGEST_TO_SHORTEST) as GenerateRouteResponse).routes = selected;
    expect(shortestResponse(FLAVORS, map, annotations).routes).toBe(selected);
  });
});
