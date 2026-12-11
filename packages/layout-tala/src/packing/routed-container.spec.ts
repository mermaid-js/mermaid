// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/routed_container_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/routed_container_test.go
// (d2 411e9ce52): every test but `TestRoutedContainerDefaultEdgeBorderRadiusMatchesRenderer`,
// which compares with d2's renderer (`d2target.BaseConnection`), not part of the port; the
// constant is checked against Go's value instead.
import { describe, expect, it } from 'vitest';
import type { Box } from '../geo/box.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { setShape } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newWorkGuard } from './guard.ts';
import {
  binPackCanUseRoutedContainerBox,
  ROUTED_CONTAINER_DEFER_TO_SIDE_CONSTRAINTS,
  ROUTED_CONTAINER_KEEP_ORIGINAL_BOX,
  ROUTED_CONTAINER_USE_PROPOSED_BOX,
} from './routed-container.ts';
import {
  ROUTED_CONTAINER_DEFAULT_EDGE_BORDER_RADIUS,
  ROUTED_CONTAINER_MAX_BORDER_RADIUS_TEXT_BYTES,
  routedContainerSegmentStaysInsideShrink,
} from './routed-container-geometry.ts';
import { addTo, newGraph, placedNode, pts, routed } from './testing/pack-graphs.ts';

const guard = () => newWorkGuard(1_000_000);

/** Go's `routedContainerTestGraph`. */
function testGraph(shapeType: string): { graph: Graph; container: Node; child: Node } {
  const graph = newGraph();
  const container = placedNode(1, 300, 300, 0, 0);
  setShape(container, shapeType);
  addTo(graph, undefined, container);
  const child = addTo(graph, container, placedNode(2, 20, 20, 100, 100));
  return { graph, container, child };
}

/** Go's `routedContainerTestDecision`. */
function decide(graph: Graph, container: Node, original: Box) {
  const incident = graph.edges.filter((e) => e.from === container || e.to === container);
  return binPackCanUseRoutedContainerBox(graph, container, original, incident, guard());
}

const original = (): Box => ({ topLeft: newPoint(0, 0), width: 300, height: 300 });

/** The proposed box of most tests: the bottom moved up to 180. */
function shrink(container: Node, width = 300, height = 180): void {
  container.width = width;
  container.height = height;
}

function external(graph: Graph, id: number, x: number, y: number): Node {
  return addTo(graph, undefined, placedNode(id, 20, 20, x, y));
}

describe('binPackCanUseRoutedContainerBox', () => {
  it("has Go's renderer default corner radius (TestRoutedContainerDefaultEdgeBorderRadiusMatchesRenderer)", () => {
    expect(ROUTED_CONTAINER_DEFAULT_EDGE_BORDER_RADIUS).toBe(10);
  });

  it('takes the box when the end stays on an unchanged side (TestBinPackCanUseRoutedContainerBoxForSameSideEndpoint)', () => {
    const { graph, container } = testGraph('Square');
    container.fixedTopLeft = newPoint(0, 0);
    routed(graph, container, external(graph, 3, 90, -100), pts([100, 0], [100, -80]));
    shrink(container);
    expect(decide(graph, container, original())).toBe(ROUTED_CONTAINER_USE_PROPOSED_BOX);
  });

  it('keeps the box when the end would become a new corner (TestBinPackCanUseRoutedContainerBoxRejectsEndpointBecomingNewCorner)', () => {
    const { graph, container } = testGraph('Square');
    routed(graph, container, external(graph, 3, 170, -100), pts([180, 0], [180, -80]));
    shrink(container, 180, 180);
    expect(decide(graph, container, original())).toBe(ROUTED_CONTAINER_KEEP_ORIGINAL_BOX);
  });

  it('keeps the box for a self-loop (TestBinPackCanUseRoutedContainerBoxRejectsSelfLoops)', () => {
    const { graph, container } = testGraph('Square');
    routed(graph, container, container, pts([100, 0], [100, -50], [150, -50], [150, 0]));
    shrink(container);
    expect(decide(graph, container, original())).toBe(ROUTED_CONTAINER_KEEP_ORIGINAL_BOX);
  });

  it('keeps the box for a route to a descendant (TestBinPackCanUseRoutedContainerBoxRejectsDescendantRoute)', () => {
    const { graph, container, child } = testGraph('Square');
    routed(graph, container, child, pts([150, 0], [150, 250], [120, 250], [120, 110]));
    shrink(container);
    expect(decide(graph, container, original())).toBe(ROUTED_CONTAINER_KEEP_ORIGINAL_BOX);
  });

  it('defers a descendant-only route to the side constraints (TestBinPackCanUseRoutedContainerBoxDefersDescendantOnlyRouteToSideConstraints)', () => {
    const { graph, container, child } = testGraph('Square');
    routed(graph, child, child, pts([100, 100], [100, 150], [120, 150], [120, 100]));
    shrink(container);
    expect(decide(graph, container, original())).toBe(ROUTED_CONTAINER_DEFER_TO_SIDE_CONSTRAINTS);
  });

  it('keeps a pinned origin (TestBinPackCanUseRoutedContainerBoxPreservesFixedOrigin)', () => {
    const { graph, container } = testGraph('Square');
    container.fixedTopLeft = newPoint(0, 0);
    routed(graph, container, external(graph, 3, 90, 400), pts([100, 300], [100, 400]));
    (container.topLeft as Point).y = 20;
    container.height = 280;
    expect(decide(graph, container, original())).toBe(ROUTED_CONTAINER_KEEP_ORIGINAL_BOX);
  });

  describe('descendant route bodies (TestBinPackCanUseRoutedContainerBoxForDescendantRouteBodies)', () => {
    interface Case {
      name: string;
      points: [number, number][];
      toExternal?: boolean;
      isCurve?: boolean;
      radius?: string;
      want: boolean;
    }
    const exitUp: [number, number][] = [
      [100, 100],
      [100, -50],
    ];
    const corner: [number, number][] = [
      [100, 20],
      [110, -5],
      [140, -35],
    ];
    const loop: [number, number][] = [
      [100, 100],
      [100, 150],
      [120, 150],
      [120, 100],
    ];
    const cases: Case[] = [
      { name: 'contained internal route', points: loop, want: true },
      { name: 'single exit through unchanged side', points: exitUp, toExternal: true, want: true },
      {
        name: 'crosses moved side',
        points: [
          [100, 100],
          [100, 350],
        ],
        toExternal: true,
        want: false,
      },
      {
        name: 'internal route reenters from removed strip',
        points: [
          [100, 100],
          [100, 250],
          [120, 250],
          [120, 100],
        ],
        want: false,
      },
      { name: 'curved route', points: loop, isCurve: true, want: false },
      {
        name: 'default rounded corner straddles boundary',
        points: corner,
        toExternal: true,
        want: false,
      },
      {
        name: 'default rounded short segment',
        points: [
          [100, 100],
          [100, 130],
          [110, 130],
          [110, 100],
        ],
        want: false,
      },
      {
        name: 'explicit square corner crossing',
        points: corner,
        toExternal: true,
        radius: '0',
        want: true,
      },
      {
        name: 'invalid corner radius',
        points: exitUp,
        toExternal: true,
        radius: 'not-a-radius',
        want: false,
      },
      {
        name: 'negative corner radius',
        points: exitUp,
        toExternal: true,
        radius: '-1',
        want: false,
      },
      {
        name: 'nonfinite corner radius',
        points: exitUp,
        toExternal: true,
        radius: 'NaN',
        want: false,
      },
      {
        name: 'oversized corner radius',
        points: exitUp,
        toExternal: true,
        radius: '1'.repeat(ROUTED_CONTAINER_MAX_BORDER_RADIUS_TEXT_BYTES + 1),
        want: false,
      },
    ];
    for (const c of cases) {
      it(c.name, () => {
        const { graph, container, child } = testGraph('Square');
        const other = c.toExternal === true ? external(graph, 3, 90, -100) : child;
        const edge: Edge = routed(graph, child, other, pts(...c.points));
        edge.isCurve = c.isCurve === true;
        if (c.radius !== undefined) edge.style.borderRadius = c.radius;
        routed(graph, container, external(graph, 4, 190, -100), pts([200, 0], [200, -80]));
        shrink(container);
        expect(decide(graph, container, original())).toBe(
          c.want ? ROUTED_CONTAINER_USE_PROPOSED_BOX : ROUTED_CONTAINER_KEEP_ORIGINAL_BOX
        );
      });
    }
  });

  describe('fails closed for unsafe shapes (TestBinPackCanUseRoutedContainerBoxFailsClosedForUnsafeShapes)', () => {
    const cases: [string, string, ((n: Node) => void) | undefined][] = [
      ['curved', 'Oval', undefined],
      [
        '3d',
        'Square',
        (n) => {
          n.is3D = true;
        },
      ],
      [
        'multiple',
        'Square',
        (n) => {
          n.isMultiple = true;
        },
      ],
      ['non-container shape', 'Image', undefined],
    ];
    for (const [name, shapeType, configure] of cases) {
      it(name, () => {
        const { graph, container } = testGraph(shapeType);
        configure?.(container);
        routed(graph, container, external(graph, 3, 90, -100), pts([100, 0], [100, -80]));
        shrink(container);
        expect(decide(graph, container, original())).toBe(ROUTED_CONTAINER_KEEP_ORIGINAL_BOX);
      });
    }
  });
});

describe('routedContainerSegmentStaysInsideShrink (TestRoutedContainerSegmentStaysInsideShrink)', () => {
  const proposed: Box = { topLeft: newPoint(0, 0), width: 300, height: 180 };
  const cases: [string, [number, number], [number, number], boolean][] = [
    ['inside candidate', [100, 50], [100, 150], true],
    ['outside original', [100, -100], [200, -50], true],
    ['exit unchanged side', [100, 100], [100, -50], true],
    ['cross removed strip', [100, 100], [100, 350], false],
    ['tangent at removed corner', [-10, 310], [10, 290], false],
    ['zero length', [100, 100], [100, 100], false],
    ['nonfinite', [100, 100], [100, Infinity], false],
  ];
  for (const [name, start, end, want] of cases) {
    it(name, () => {
      expect(
        routedContainerSegmentStaysInsideShrink(
          original(),
          proposed,
          newPoint(...start),
          newPoint(...end),
          guard()
        )
      ).toBe(want);
    });
  }
});
