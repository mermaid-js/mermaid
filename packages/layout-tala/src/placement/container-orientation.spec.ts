// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/container_orientation_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/container_orientation_test.go (d2
// 411e9ce52). Ported: TestContainerOrientationFollowsSurroundingFlow,
// TestContainerOrientationKeepsUnsupportedOrAlreadyAlignedInterior,
// TestContainerOrientationOversizeCandidateRetainsValidOriginal,
// TestContainerOrientationTwoDestinationsAndInternalNears,
// TestContainerOrientationCountsSemanticBoundaryArrows,
// TestContainerOrientationOpposingVerticalEdgesDoNotManufactureTransverseFlow,
// TestContainerOrientationParallelInternalEdgesDoNotOutvoteFlow,
// TestContainerOrientationContainerPaddingCannotPushCandidatePastLimit,
// TestContainerOrientationSiblingLoopDisablesOtherwiseEligibleSource and
// TestContainerOrientationPreflightSeesLoopOnHiddenGroupMember. Not ported:
// TestContainerOrientationCancellationRestoresClusterAndGeometry and
// TestContainerOrientationCanceledPreflightDoesNotMutate (the port has no cancellation, README
// "Context"). The area-budget tests are in container-orientation-area-budget.spec.ts.
import { describe, expect, it } from 'vitest';
import type { Box } from '../geo/box.ts';
import { Orientation } from '../geo/orientation.ts';
import { copyPoint, newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { COLUMN, ROW } from '../layoutgraph/cluster.ts';
import { directedEndpoints } from '../layoutgraph/edge-arrows.ts';
import { TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { reconnect } from '../layoutgraph/edge.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import { center } from '../layoutgraph/node-geometry.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { replaceEdgesUnchecked } from '../layoutgraph/hierarchy-access.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { MAX_GRAPH_SIZE } from '../limits/work.ts';
import {
  captureNodes,
  newClusterContainerOrientationFixture,
  newContainerOrientationFixture,
  observeClusterTurn,
  orient,
  unrestoredNodes,
} from './container-orientation-spec-helpers.ts';
import type { ContainerOrientationFixture } from './container-orientation-spec-helpers.ts';
import { orientationContext } from './container-orientation.ts';

const ROW_OF_THREE: Point[] = [
  { x: 0, y: 0 },
  { x: 400, y: 0 },
  { x: 800, y: 0 },
];

const centerY = (node: Node | undefined): number => center(node as Node).y;

/** The first boundary edge's outside node. */
const firstDestination = (f: ContainerOrientationFixture): Node =>
  (f.root.edges[0] as { to: Node }).to;

/** Makes `f` one that `orientSourceInterior` must leave alone, as Go's subtest `name` does. */
function makeUnsupported(f: ContainerOrientationFixture, name: string): Box[] {
  const first = f.nodes[0] as Node;
  switch (name) {
    case 'no-internal-edges':
      replaceEdgesUnchecked(f.graph, []);
      break;
    case 'surrounding-left':
      f.graph.directions.set(undefined, Orientation.Left);
      break;
    case 'surrounding-right':
      f.graph.directions.set(undefined, Orientation.Right);
      break;
    case 'local-direction':
      f.graph.directions.set(f.root, Orientation.Right);
      break;
    case 'fixed':
      first.fixedTopLeft = copyPoint(first.topLeft as Point);
      break;
    case 'loop-envelope':
      first.loopOffsets = new Map([[Orientation.Right, 80]]);
      break;
    case 'near':
      first.nears.add(firstDestination(f));
      break;
    case 'ancestor-obstacle':
      return [{ topLeft: newPoint(0, 1000), width: 100, height: 100 }];
    case 'parallel-boundary': {
      // `reconnect` changes the edge lists: walk a copy.
      const edges = [...f.root.edges];
      for (const e of edges) reconnect(e, firstDestination(f), true);
      break;
    }
    case 'inbound-boundary': {
      const e = f.root.edges[0];
      if (e !== undefined) {
        e.sourceArrowhead = TRIANGLE_ARROWHEAD;
        e.targetArrowhead = '';
      }
      break;
    }
  }
  return [];
}

describe('orientSourceInterior', () => {
  it.each([
    [Orientation.Bottom, false],
    [Orientation.Bottom, true],
    [Orientation.Top, false],
    [Orientation.Top, true],
  ])(
    'turns the interior to the surrounding flow %i, reversed %s (TestContainerOrientationFollowsSurroundingFlow)',
    (direction, reverse) => {
      const f = newContainerOrientationFixture(direction, ROW_OF_THREE, reverse);
      orient(f);
      for (const e of f.graph.edges) {
        const ends = directedEndpoints(e);
        expect(ends).toBeDefined();
        const { from, to } = ends as { from: Node; to: Node };
        if (direction === Orientation.Bottom) expect(centerY(to)).toBeGreaterThan(centerY(from));
        else expect(centerY(to)).toBeLessThan(centerY(from));
      }
      for (const n of f.nodes) expect([n.width, n.height]).toEqual([100, 60]);
      expect(f.graph.cellSize).toBe(100);
      expect([f.root.width, f.root.height]).toEqual([30000, 30000]);
    }
  );

  it.each([
    'already-down',
    'already-up',
    'no-internal-edges',
    'surrounding-left',
    'surrounding-right',
    'local-direction',
    'fixed',
    'loop-envelope',
    'near',
    'ancestor-obstacle',
    'parallel-boundary',
    'inbound-boundary',
  ])(
    'keeps an unsupported or aligned interior: %s (TestContainerOrientationKeepsUnsupportedOrAlreadyAlignedInterior)',
    (name) => {
      const positions =
        name === 'already-down' || name === 'already-up'
          ? [
              { x: 0, y: 0 },
              { x: 0, y: 400 },
              { x: 0, y: 800 },
            ]
          : ROW_OF_THREE;
      const f = newContainerOrientationFixture(
        Orientation.Bottom,
        positions,
        name === 'already-up'
      );
      const obstacles = makeUnsupported(f, name);
      const states = captureNodes(f);
      orient(f, newRunContext('Test'), obstacles);
      expect(unrestoredNodes(states)).toEqual([]);
    }
  );

  it('keeps the valid original when the turned cluster is too wide (TestContainerOrientationOversizeCandidateRetainsValidOriginal)', () => {
    const { fixture: f, cluster } = newClusterContainerOrientationFixture(16000);
    const states = captureNodes(f);
    const observer = observeClusterTurn(cluster);
    orient(f);
    // The oversized candidate must actually have been considered.
    expect(observer.observed).toBe(true);
    expect(observer.maximumWidth).toBeGreaterThan(MAX_GRAPH_SIZE);
    expect(unrestoredNodes(states)).toEqual([]);
    expect(cluster.arrangement).toBe(COLUMN);
    expect(cluster.desiredArrangement).toBe(COLUMN);
    expect(cluster.padding).toBe(20);
    expect(f.graph.cellSize).toBe(100);
  });

  it('turns with two destinations and internal nears (TestContainerOrientationTwoDestinationsAndInternalNears)', () => {
    const f = newContainerOrientationFixture(Orientation.Bottom, ROW_OF_THREE, false);
    reconnect(f.root.edges[2] as Parameters<typeof reconnect>[0], firstDestination(f), true);
    const [a, b, c] = f.nodes as [Node, Node, Node];
    a.nears.add(b);
    b.nears.add(a);
    orient(f);
    expect(centerY(b)).toBeGreaterThan(centerY(a));
    expect(centerY(c)).toBeGreaterThan(centerY(b));
  });

  it('counts the semantic boundary arrows (TestContainerOrientationCountsSemanticBoundaryArrows)', () => {
    const f = newContainerOrientationFixture(Orientation.Bottom, ROW_OF_THREE, false);
    // `reconnect` changes the edge lists: walk a copy.
    const edges = [...f.root.edges];
    for (const e of edges) {
      const destination = e.to;
      reconnect(e, destination, false);
      reconnect(e, f.root, true);
      e.sourceArrowhead = TRIANGLE_ARROWHEAD;
      e.targetArrowhead = '';
    }
    orient(f);
    expect(centerY(f.nodes[1])).toBeGreaterThan(centerY(f.nodes[0]));
  });

  it('does not make a transverse flow of opposing vertical edges (TestContainerOrientationOpposingVerticalEdgesDoNotManufactureTransverseFlow)', () => {
    const f = newContainerOrientationFixture(
      Orientation.Bottom,
      [
        { x: 0, y: 0 },
        { x: 0, y: 400 },
        { x: 400, y: 0 },
        { x: 400, y: 400 },
      ],
      false
    );
    replaceEdgesUnchecked(f.graph, []);
    for (const [from, to] of [
      [0, 1],
      [3, 2],
      [0, 2],
    ] as const) {
      connect(f.graph, f.nodes[from] as Node, f.nodes[to] as Node).targetArrowhead =
        TRIANGLE_ARROWHEAD;
    }
    const states = captureNodes(f);
    orient(f);
    expect(unrestoredNodes(states)).toEqual([]);
  });

  it('does not let parallel internal edges outvote the flow (TestContainerOrientationParallelInternalEdgesDoNotOutvoteFlow)', () => {
    const f = newContainerOrientationFixture(
      Orientation.Bottom,
      [
        { x: 0, y: 0 },
        { x: 0, y: 400 },
        { x: 400, y: 0 },
      ],
      false
    );
    replaceEdgesUnchecked(f.graph, []);
    const [a, b, c] = f.nodes as [Node, Node, Node];
    connect(f.graph, a, b).targetArrowhead = TRIANGLE_ARROWHEAD;
    for (let i = 0; i < 20; i++) connect(f.graph, a, c).targetArrowhead = TRIANGLE_ARROWHEAD;
    const states = captureNodes(f);
    orient(f);
    expect(unrestoredNodes(states)).toEqual([]);
  });

  it('keeps the container padding from pushing the candidate past the limit (TestContainerOrientationContainerPaddingCannotPushCandidatePastLimit)', () => {
    // Two 14950px-wide members fit as a column. In a row they need 29920px, which fits the raw
    // content limit but not the containing box with its padding.
    const { fixture: f, cluster } = newClusterContainerOrientationFixture(14950);
    const states = captureNodes(f);
    const observer = observeClusterTurn(cluster);
    orient(f);
    expect(observer.observed).toBe(true);
    expect(cluster.arrangement).not.toBe(ROW);
    expect(unrestoredNodes(states)).toEqual([]);
    expect(cluster.arrangement).toBe(COLUMN);
    expect(cluster.padding).toBe(20);
  });

  it('is disabled by a sibling self-loop (TestContainerOrientationSiblingLoopDisablesOtherwiseEligibleSource)', () => {
    const f = newContainerOrientationFixture(Orientation.Bottom, ROW_OF_THREE, false);
    const states = captureNodes(f);
    const whole = newGraph();
    const sibling = newNode(200, 100, 60);
    sibling.topLeft = newPoint(3000, 0);
    addNewNodeToContainer(whole, undefined, sibling);
    connect(whole, sibling, sibling).targetArrowhead = TRIANGLE_ARROWHEAD;
    orient(f, orientationContext(newRunContext('Test'), whole));
    expect(unrestoredNodes(states)).toEqual([]);

    // The same source is eligible when the attempt has no sibling loop.
    replaceEdgesUnchecked(whole, []);
    orient(f, orientationContext(newRunContext('Test'), whole));
    expect(centerY(f.nodes[1])).toBeGreaterThan(centerY(f.nodes[0]));
  });

  it('sees a self-loop on a hidden group member (TestContainerOrientationPreflightSeesLoopOnHiddenGroupMember)', () => {
    const { fixture: f, cluster } = newClusterContainerOrientationFixture(100);
    const member = cluster.nodes[0] as Node;
    expect(f.graph.nodes).not.toContain(member);
    // Sequence preprocessing can leave a member's internal self-edge active while a vessel in
    // graph.nodes represents the member.
    connect(f.graph, member, member).targetArrowhead = TRIANGLE_ARROWHEAD;
    const states = captureNodes(f);
    orient(f, orientationContext(newRunContext('Test'), f.graph));
    expect(unrestoredNodes(states)).toEqual([]);
    expect(cluster.arrangement).toBe(COLUMN);
  });
});
