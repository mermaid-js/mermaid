// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/correctness_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/correctness_test.go (d2 411e9ce52):
// every test, each named after its Go test. A Go `error` return is a throw here.
//
// Go's nil edge and nil route point are holes the port's types do not allow. Its transaction
// snapshot (#1488), which `pack` takes first, reads every edge and throws a `TypeError` on a
// hole before packing's own inventory check; Go's skips a nil. So those two cases check that
// `pack` throws and restores, and that the inventory check gives Go's message.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { setShape } from '../layoutgraph/node.ts';
import { pack } from './binpack.ts';
import { newWorkGuard } from './guard.ts';
import { allEdgesHaveCompleteRoutesGuarded } from './guard-routes.ts';
import {
  addTo,
  capturePosition,
  captureRoute,
  positionRestored,
  routeRestored,
  newGraph,
  packContext,
  placedNode,
  pts,
  routed,
  squareContainer,
} from './testing/pack-graphs.ts';

function boxOf(node: { topLeft: Point | undefined; width: number; height: number }) {
  return { x: node.topLeft?.x, y: node.topLeft?.y, width: node.width, height: node.height };
}

/** Two children of the 700 by 600 container, the second at (40, 130). */
function twoChildren(
  graph: ReturnType<typeof newGraph>,
  container: ReturnType<typeof placedNode>,
  first: readonly [number, number]
) {
  const a = addTo(graph, container, placedNode(2, 20, 20, first[0], first[1]));
  const moving = addTo(graph, container, placedNode(3, 20, 20, 40, 130));
  return { first: a, moving };
}

describe('pack on routed containers', () => {
  it('compacts a routed rectangular container when its end stays on its side (TestPackCompactsRoutedRectangularContainerWhenEndpointStaysOnOriginalSide)', () => {
    const graph = newGraph();
    const container = squareContainer(graph);
    const { first } = twoChildren(graph, container, [80, 90]);
    const external = addTo(graph, undefined, placedNode(4, 20, 20, 80, -100));
    const edge = routed(graph, container, external, pts([50, 30], [50, -80]));
    const descendantExit = routed(graph, first, external, pts([90, 90], [90, -80]));
    const before = boxOf(container);
    const route = captureRoute(edge);
    const exit = captureRoute(descendantExit);

    pack(packContext(), graph, container);

    expect(container.topLeft).toEqual({ x: before.x, y: before.y });
    expect(container.width).toBe(before.width);
    expect(container.height).toBeLessThan(before.height);
    const start = edge.points[0] as Point;
    const topLeft = container.topLeft as Point;
    expect(start.y).toBe(topLeft.y);
    expect(start.x).toBeGreaterThanOrEqual(topLeft.x);
    expect(start.x).toBeLessThanOrEqual(topLeft.x + container.width);
    expect(routeRestored(route)).toBe(true);
    expect(routeRestored(exit)).toBe(true);
  });

  it('keeps the container when a descendant route leaves the candidate (TestPackPreservesContainerWhenDescendantRouteLeavesCandidate)', () => {
    const graph = newGraph();
    const container = squareContainer(graph);
    const { moving } = twoChildren(graph, container, [40, 50]);
    routed(graph, moving, moving, pts([45, 150], [45, 550], [55, 550], [55, 150]));
    const external = addTo(graph, undefined, placedNode(4, 20, 20, 40, -100));
    routed(graph, container, external, pts([50, 30], [50, -80]));
    const before = boxOf(container);

    pack(packContext(), graph, container);

    expect(boxOf(container)).toEqual(before);
  });

  it('keeps a routed rectangular container whose shrink changes the attached side (TestPackPreservesRoutedRectangularContainerWhenShrinkChangesAttachedSide)', () => {
    const graph = newGraph();
    const container = squareContainer(graph, 'Square', false);
    twoChildren(graph, container, [40, 50]);
    const external = addTo(graph, undefined, placedNode(4, 20, 20, 190, -100));
    routed(graph, container, external, pts([200, 30], [200, -80]));
    const before = boxOf(container);

    pack(packContext(), graph, container);

    expect(boxOf(container)).toEqual(before);
  });

  it('rejects a routed container whose own edge list misses its edge (TestPackRejectsRoutedContainerWhenRootIncidenceIsMissing)', () => {
    const graph = newGraph();
    const container = squareContainer(graph, 'Square', false);
    twoChildren(graph, container, [40, 50]);
    const external = addTo(graph, undefined, placedNode(4, 20, 20, 690, -100));
    const edge = routed(graph, container, external, pts([700, 30], [700, -80]));
    container.edges = [];
    const position = capturePosition(container);
    const size = { width: container.width, height: container.height };
    const route = captureRoute(edge);

    expect(() => pack(packContext(), graph, container)).toThrow('edge inventory');

    expect(positionRestored(position)).toBe(true);
    expect({ width: container.width, height: container.height }).toEqual(size);
    expect(routeRestored(route)).toBe(true);
  });

  describe('rejects a descendant edge list that disagrees with the graph (TestPackRejectsDescendantEdgeInventoryMismatch)', () => {
    const cases: [
      string,
      (graph: ReturnType<typeof newGraph>, descendant: ReturnType<typeof placedNode>) => void,
    ][] = [
      [
        'route omitted from graph inventory',
        (graph) => {
          graph.edges = [];
        },
      ],
      [
        'route omitted from descendant inventory',
        (_, descendant) => {
          descendant.edges = [];
        },
      ],
    ];
    for (const [name, configure] of cases) {
      it(name, () => {
        const graph = newGraph();
        const container = squareContainer(graph);
        const { moving } = twoChildren(graph, container, [40, 50]);
        const loop = routed(graph, moving, moving, pts([45, 150], [45, 550], [55, 550], [55, 150]));
        configure(graph, moving);
        const containerPosition = capturePosition(container);
        const size = { width: container.width, height: container.height };
        const movingPosition = capturePosition(moving);
        const route = captureRoute(loop);

        expect(() => pack(packContext(), graph, container)).toThrow('edge inventory');

        expect(positionRestored(containerPosition)).toBe(true);
        expect({ width: container.width, height: container.height }).toEqual(size);
        expect(positionRestored(movingPosition)).toBe(true);
        expect(routeRestored(route)).toBe(true);
      });
    }
  });

  it('rejects a partly routed graph (TestPackRejectsPartiallyRoutedGraph)', () => {
    const graph = newGraph();
    const container = squareContainer(graph, 'Square', false);
    const fixed = addTo(graph, container, placedNode(2, 20, 20, 80, 80));
    fixed.fixedTopLeft = newPoint(80, 80);
    addTo(graph, container, placedNode(3, 20, 20, 80, 160));
    const external = addTo(graph, undefined, placedNode(4, 20, 20, 900, 40));
    const other = addTo(graph, undefined, placedNode(5, 20, 20, 900, 140));
    const edge = routed(graph, container, external, pts([720, 50], [900, 50]));
    routed(graph, external, other, []);
    const position = capturePosition(container);
    const size = { width: container.width, height: container.height };
    const route = captureRoute(edge);

    expect(() => pack(packContext(), graph, container)).toThrow('partially routed');

    expect(positionRestored(position)).toBe(true);
    expect({ width: container.width, height: container.height }).toEqual(size);
    expect(routeRestored(route)).toBe(true);
  });

  describe('rejects a malformed route (TestPackRejectsMalformedRoute)', () => {
    const build = (points: (Point | undefined)[]) => {
      const graph = newGraph();
      const from = addTo(graph, undefined, placedNode(1, 10, 10, 0, 0));
      const to = addTo(graph, undefined, placedNode(2, 10, 10, 100, 0));
      const edge = routed(graph, from, to, []);
      // Go's nil point: a hole the type does not allow.
      edge.points = points as Point[];
      return { graph, position: capturePosition(from) };
    };

    it('one point', () => {
      const { graph, position } = build([newPoint(10, 5)]);
      expect(() => pack(packContext(), graph, undefined)).toThrow(
        'layout invariant violated: BinPack edge 0 has an incomplete route with 1 point(s)'
      );
      expect(positionRestored(position)).toBe(true);
    });

    it('nil point', () => {
      const { graph, position } = build([newPoint(10, 5), undefined]);
      expect(() => pack(packContext(), graph, undefined)).toThrow(TypeError);
      expect(() =>
        allEdgesHaveCompleteRoutesGuarded(graph, undefined, newWorkGuard(1_000_000))
      ).toThrow('BinPack edge 0 has a nil route point at index 1');
      expect(positionRestored(position)).toBe(true);
    });
  });

  it('rejects a nil edge (TestPackRejectsNilEdge)', () => {
    const graph = newGraph();
    const node = addTo(graph, undefined, placedNode(1, 10, 10, 0, 0));
    // Go's nil edge: a hole the type does not allow.
    graph.edges.push(undefined as unknown as Edge);
    const position = capturePosition(node);

    expect(() => pack(packContext(), graph, undefined)).toThrow(TypeError);
    expect(() =>
      allEdgesHaveCompleteRoutesGuarded(graph, undefined, newWorkGuard(1_000_000))
    ).toThrow('nil edge');

    expect(positionRestored(position)).toBe(true);
  });

  it('keeps a pinned routed container where it is (TestPackPreservesFixedRoutedContainerOrigin)', () => {
    const build = (fixContainer: boolean) => {
      const graph = newGraph();
      const container = addTo(graph, undefined, placedNode(1, 300, 300, 0, 0));
      setShape(container, 'Square');
      container.desiredWidth = 300;
      if (fixContainer) container.fixedTopLeft = newPoint(0, 0);
      const anchor = addTo(graph, container, placedNode(2, 20, 20, 100, 220));
      anchor.fixedTopLeft = newPoint(40, 120);
      addTo(graph, container, placedNode(3, 20, 20, 100, 140));
      const external = addTo(graph, undefined, placedNode(4, 20, 20, 90, 400));
      routed(graph, container, external, pts([100, 300], [100, 400]));
      return { graph, container };
    };

    const unlocked = build(false);
    pack(packContext(), unlocked.graph, unlocked.container);
    const box = boxOf(unlocked.container);
    expect(box.x).toBe(0);
    expect(box.y).toBeGreaterThan(0);
    expect(box.width).toBe(300);
    expect((box.y ?? 0) + box.height).toBe(300);

    const fixed = build(true);
    const before = boxOf(fixed.container);
    pack(packContext(), fixed.graph, fixed.container);
    expect(boxOf(fixed.container)).toEqual(before);
  });

  it('keeps a routed curved container box (TestPackPreservesRoutedCurvedContainerBox)', () => {
    const graph = newGraph();
    const container = squareContainer(graph, 'Oval');
    twoChildren(graph, container, [40, 50]);
    const external = addTo(graph, undefined, placedNode(4, 20, 20, 360, -100));
    routed(graph, container, external, pts([370, 30], [370, -80]));
    const before = boxOf(container);

    pack(packContext(), graph, container);

    expect(boxOf(container)).toEqual(before);
  });

  it('keeps the box of a container with a routed self-loop (TestPackPreservesRoutedSelfLoopContainerBox)', () => {
    const graph = newGraph();
    const container = squareContainer(graph);
    twoChildren(graph, container, [40, 50]);
    routed(graph, container, container, pts([50, 30], [50, -20], [100, -20], [100, 30]));
    const before = boxOf(container);

    pack(packContext(), graph, container);

    expect(boxOf(container)).toEqual(before);
  });

  it('does not move a routed child attached to its container (TestPackDoesNotMoveRoutedChildAttachedToContainer)', () => {
    const graph = newGraph();
    const container = addTo(graph, undefined, placedNode(1, 300, 300, 0, 0));
    setShape(container, 'Square');
    const connected = addTo(graph, container, placedNode(2, 20, 20, 220, 140));
    addTo(graph, container, placedNode(3, 20, 20, 70, 70));
    const edge = routed(graph, container, connected, pts([300, 150], [240, 150]));
    const childBefore = { ...(connected.topLeft as Point) };
    const route = captureRoute(edge);

    pack(packContext(), graph, container);

    expect(connected.topLeft).toEqual(childBefore);
    expect(routeRestored(route)).toBe(true);
  });
});
