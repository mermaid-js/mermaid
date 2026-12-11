// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/compound_interior_routes_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/engine/compound_interior_routes_test.go
// (d2 411e9ce52). Not ported: `TestCompoundCandidateCancellationPreservesRoutedInterior` and
// `TestCompoundCandidateMidflightCancellationPreservesRoutedInput` cancel a context, which the
// port does not have. Go's `requireGraphsSerializeEqual` compares graph JSON, which is test-only
// in the conformance package; this spec compares a record of the routed drawing: every node's
// box, container, label and icon, every edge's ends, route and labels, the containers and the
// directions.
import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import { copyPoint, newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { positionFromString, UNSET } from '../label/position.ts';
import { arrowheadLabelTopLeft, edgeLabelTopLeft } from '../layoutgraph/edge-labels.ts';
import { TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { addNewNodeToContainer, connect, direction, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { EntityId } from '../layoutgraph/id.ts';
import type { Label } from '../layoutgraph/label.ts';
import { labelTopLeft } from '../layoutgraph/node-fit.ts';
import { center, passesThrough } from '../layoutgraph/node-geometry.ts';
import { containsPointOnBox } from '../layoutgraph/node-routing.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { compoundCandidate } from './compound-candidate.ts';
import { preserveCompoundRoutes } from './compound-routes.ts';

const P = newPoint;
const ZERO: Point = { x: 0, y: 0 };

function label(
  text: string,
  position: string,
  width: number,
  height: number,
  fixed = false
): Label {
  return {
    text,
    position: position === '' ? UNSET : positionFromString(position),
    width,
    height,
    positionFixed: fixed,
  };
}

/** Go's `compoundWithPreservedRoutes`. */
function compoundWithPreservedRoutes(g: Graph): Graph {
  const candidate = selectCompound(g);
  return candidate === g ? candidate : preserveCompoundRoutes(g, candidate);
}

function selectCompound(g: Graph): Graph {
  return compoundCandidate(newRunContext('AutolayoutTransactions'), g);
}

/** Go's `compoundInteriorFixture`. */
interface Fixture {
  graph: Graph;
  block: Node;
  interior: Edge[];
  external: Edge[];
}

interface InteriorNodes {
  hub: Node;
  upper: Node;
  lower: Node;
  first: Node;
  second: Node;
}

type Route = readonly (readonly [number, number])[];

function addNode(
  g: Graph,
  id: number,
  parent: Node | undefined,
  box: readonly [x: number, y: number, w: number, h: number]
): Node {
  const n = newNode(id, box[2], box[3]);
  n.topLeft = P(box[0], box[1]);
  addNewNodeToContainer(g, parent, n);
  return n;
}

function addRoute(g: Graph, a: Node, b: Node, points: Route): Edge {
  const e = connect(g, a, b);
  e.id = 100 + g.edges.length;
  e.targetArrowhead = TRIANGLE_ARROWHEAD;
  e.points = points.map(([x, y]) => P(x, y));
  return e;
}

/** The interior routes of the fixture: a shared bus of two branches, a nested route and a loop. */
function addInteriorRoutes(g: Graph, nodes: InteriorNodes): Edge[] {
  const { hub, upper, lower, first, second } = nodes;
  const busA = addRoute(g, hub, upper, [
    [540, 230],
    [750, 230],
    [750, 135],
    [850, 135],
  ]);
  const busB = addRoute(g, hub, lower, [
    [540, 230],
    [750, 230],
    [750, 365],
    [850, 365],
  ]);
  const insideNested = addRoute(g, first, second, [
    [1180, 190],
    [1210, 190],
    [1210, 430],
    [1180, 430],
  ]);
  const loop = addRoute(g, upper, upper, [
    [950, 120],
    [990, 120],
    [990, 65],
    [900, 65],
    [900, 100],
  ]);
  busA.label = label('upper branch', 'UNLOCKED_TOP', 72, 16);
  busA.labelPercentage = 0.25;
  busB.label = label('lower branch', 'UNLOCKED_BOTTOM', 72, 16, true);
  busB.labelPercentage = 0.35;
  insideNested.label = label('nested', 'UNLOCKED_MIDDLE', 35, 14, true);
  insideNested.labelPercentage = 0.6;
  insideNested.sourceArrowheadLabel = label('out', '', 20, 12);
  insideNested.targetArrowheadLabel = label('in', '', 15, 12);
  loop.label = label('retry', 'UNLOCKED_TOP', 28, 12);
  loop.labelPercentage = 0.55;
  return [busA, busB, insideNested, loop];
}

/**
 * Go's `newCompoundInteriorFixture`: the two branches share a routed bus, while a nested route
 * and a loop keep ports chosen on their own. All of it lies inside the rigid middle block.
 */
function newCompoundInteriorFixture(): Fixture {
  const g = newGraph();
  g.directions.set(undefined, Orientation.Right);
  const from = addNode(g, 1, undefined, [0, 180, 100, 80]);
  const block = addNode(g, 2, undefined, [400, 0, 900, 700]);
  const to = addNode(g, 3, undefined, [1600, 180, 100, 80]);
  const hub = addNode(g, 4, block, [460, 200, 80, 60]);
  const upper = addNode(g, 5, block, [850, 100, 100, 70]);
  const lower = addNode(g, 6, block, [850, 330, 100, 70]);
  const nested = addNode(g, 7, block, [1040, 90, 200, 450]);
  const first = addNode(g, 8, nested, [1080, 160, 100, 60]);
  const second = addNode(g, 9, nested, [1080, 400, 100, 60]);
  g.directions.set(block, Orientation.Right);
  g.directions.set(nested, Orientation.Bottom);
  const interior = addInteriorRoutes(g, { hub, upper, lower, first, second });
  const incoming = addRoute(g, from, hub, [
    [100, 220],
    [350, 220],
    [350, 230],
    [460, 230],
  ]);
  const outgoing = addRoute(g, second, to, [
    [1180, 430],
    [1450, 430],
    [1450, 220],
    [1600, 220],
  ]);
  incoming.label = label('input', 'UNLOCKED_TOP', 32, 12);
  incoming.labelPercentage = 0.5;
  return { graph: g, block, interior, external: [incoming, outgoing] };
}

/** What stands in for Go's graph JSON: the routed drawing as plain data. */
function drawing(g: Graph): unknown {
  const text = (l: Label | undefined): unknown =>
    l === undefined ? undefined : [l.text, l.position, l.width, l.height];
  return {
    nodes: g.nodes.map((n) => ({
      id: n.id,
      topLeft: n.topLeft === undefined ? undefined : copyPoint(n.topLeft),
      size: [n.width, n.height],
      container: n.container?.id,
      label: text(n.label),
      icon: n.icon?.position,
    })),
    edges: g.edges.map((e) => ({
      id: e.id,
      ends: [e.from.id, e.to.id],
      points: e.points.map(copyPoint),
      curve: e.isCurve,
      labels: [text(e.label), text(e.sourceArrowheadLabel), text(e.targetArrowheadLabel)],
      labelPercentage: e.labelPercentage,
    })),
    containers: [...g.containers].map(([c, children]) => [c?.id, children.map((n) => n.id)]),
    directions: [...g.directions].map(([c, d]) => [c?.id, d]),
  };
}

/** Go's `compoundNodeByID`. */
function nodeById(g: Graph, id: EntityId): Node {
  const found = g.nodes.find((n) => n.id === id);
  if (found === undefined) throw new Error(`candidate lost node ${id}`);
  return found;
}

/** Go's `compoundEdgeByID`. */
function edgeById(g: Graph, id: EntityId): Edge {
  const found = g.edges.find((e) => e.id === id);
  if (found === undefined) throw new Error(`candidate lost edge ${id}`);
  return found;
}

/** How far `block` of the fixture lies in `moved` from where `reference` has it. */
function blockDelta(moved: Graph, reference: Graph, blockId: EntityId): Point {
  const [a, b] = [nodeById(moved, blockId).topLeft, nodeById(reference, blockId).topLeft];
  return { x: (a as Point).x - (b as Point).x, y: (a as Point).y - (b as Point).y };
}

/** Go's `compoundRouteTranslated`. */
function routeTranslated(a: Edge, b: Edge, delta: Point): boolean {
  if (a.points.length !== b.points.length) return false;
  return a.points.every((p, i) => {
    const q = b.points[i] as Point;
    return q.x === p.x + delta.x && q.y === p.y + delta.y;
  });
}

/** Go's `requireCompoundAttachedRoute`. */
function expectAttachedRoute(e: Edge): void {
  const onBorder = (n: Node, p: Point): boolean => {
    const tl = n.topLeft as Point;
    const onSide =
      p.x === tl.x || p.x === tl.x + n.width || p.y === tl.y || p.y === tl.y + n.height;
    return containsPointOnBox(n, p) && onSide;
  };
  expect(e.points.length, `edge ${e.id} has an incomplete route`).toBeGreaterThanOrEqual(2);
  expect(onBorder(e.from, e.points[0] as Point), `edge ${e.id} leaves its source`).toBe(true);
  expect(onBorder(e.to, e.points.at(-1) as Point), `edge ${e.id} leaves its target`).toBe(true);
}

/** Go's `requireCompoundTranslatedPoint`. */
function expectTranslatedPoint(
  original: Point | undefined,
  moved: Point | undefined,
  d: Point
): void {
  expect(original).toBeDefined();
  expect(moved).toBeDefined();
  const [a, b] = [original as Point, moved as Point];
  expect(b.x === a.x + d.x && b.y === a.y + d.y, `${b.x},${b.y} is not ${a.x},${a.y} moved`).toBe(
    true
  );
}

function expectLabelsCarried(original: Edge, moved: Edge, delta: Point): void {
  const own = original.label;
  if (own !== undefined && (own.positionFixed || isLoop(original))) {
    expect(moved.labelPercentage).toBe(original.labelPercentage);
    expect(moved.label).toEqual(own);
    const kept = moved.label as Label;
    expectTranslatedPoint(
      edgeLabelTopLeft(original, own.position, own.width, own.height),
      edgeLabelTopLeft(moved, kept.position, kept.width, kept.height),
      delta
    );
  }
  for (const target of [false, true]) {
    const l = target ? original.targetArrowheadLabel : original.sourceArrowheadLabel;
    if (l === undefined) continue;
    expectTranslatedPoint(
      arrowheadLabelTopLeft(original, original.points, target, l),
      arrowheadLabelTopLeft(moved, moved.points, target, l),
      delta
    );
  }
}

/** An interior edge of the fixture kept its route, its curve state and its labels, moved by `delta`. */
function expectInteriorCarried(original: Edge, moved: Edge, delta: Point): void {
  expect(routeTranslated(original, moved, delta), `interior edge ${original.id} was redrawn`).toBe(
    true
  );
  expect(moved.isCurve).toBe(original.isCurve);
  expect(moved.sourceArrowheadLabel).toEqual(original.sourceArrowheadLabel);
  expect(moved.targetArrowheadLabel).toEqual(original.targetArrowheadLabel);
  expectLabelsCarried(original, moved, delta);
  expectAttachedRoute(moved);
}

/** Every node inside a block of the fixture moved with it and kept its size and direction. */
function expectRigidInterior(f: Fixture, candidate: Graph, delta: Point): void {
  for (const original of f.graph.nodes) {
    if (original === f.block || original.container === undefined) continue;
    const moved = nodeById(candidate, original.id);
    expectTranslatedPoint(original.topLeft, moved.topLeft, delta);
    expect([moved.width, moved.height]).toEqual([original.width, original.height]);
    expect(direction(candidate, moved)).toBe(direction(f.graph, original));
  }
}

type UnsafeChange = (e: Edge, block: Node) => void;

const UNSAFE_INTERIORS: readonly (readonly [string, UnsafeChange])[] = [
  [
    'incomplete',
    (e) => {
      e.points = e.points.slice(0, 1);
    },
  ],
  [
    'detached',
    (e) => {
      e.points[0] = center(e.from);
    },
  ],
  [
    'escaped',
    (e) => {
      e.points = [e.points[0] as Point, P(750, -180), P(850, -180), e.points.at(-1) as Point];
    },
  ],
  [
    'subpixel-escape',
    (e, block) => {
      const y = (block.topLeft as Point).y - 0.1;
      e.label = undefined;
      e.points = [e.points[0] as Point, P(750, y), P(850, y), e.points.at(-1) as Point];
    },
  ],
  [
    'escaped-curve-control',
    (e, block) => {
      const y = (block.topLeft as Point).y - 0.1;
      e.isCurve = true;
      e.label = undefined;
      e.points = [e.points[0] as Point, P(750, y), P(750, 135), e.points.at(-1) as Point];
    },
  ],
  [
    'escaped-label',
    (e) => {
      const [start, end] = [e.points[0] as Point, e.points.at(-1) as Point];
      e.points = [start, P(700, 230), P(700, 8), P(850, 8), end];
      e.label = label('outside', 'UNLOCKED_TOP', 32, 16);
      e.labelPercentage = 457 / 659;
    },
  ],
];

/** A selected result may hold curves: the first external edge of `selected` becomes one. */
function curveFirstExternal(f: Fixture, selected: Graph): void {
  const edge = edgeById(selected, (f.external[0] as Edge).id);
  const [start, end] = [edge.points[0] as Point, edge.points.at(-1) as Point];
  edge.points = [
    copyPoint(start),
    P(start.x + (end.x - start.x) / 3, start.y),
    P(start.x + (2 * (end.x - start.x)) / 3, end.y),
    copyPoint(end),
  ];
  edge.isCurve = true;
}

describe('preserveCompoundRoutes (compound_interior_routes_test.go)', () => {
  it('keeps the bus, the nested route and the loop of a block (TestCompoundCandidatePreservesInteriorBusNestedAndLoopRoutes)', () => {
    const f = newCompoundInteriorFixture();
    const before = drawing(f.graph);
    const candidate = compoundWithPreservedRoutes(f.graph);
    expect(candidate).not.toBe(f.graph);
    const delta = blockDelta(candidate, f.graph, f.block.id);
    expect(delta.x !== 0 || delta.y !== 0, 'the fixture did not move the routed block').toBe(true);
    for (const original of f.interior) {
      expectInteriorCarried(original, edgeById(candidate, original.id), delta);
    }
    for (const original of f.external) {
      const moved = edgeById(candidate, original.id);
      expectAttachedRoute(moved);
      expect(routeTranslated(original, moved, delta)).toBe(false);
    }
    expectRigidInterior(f, candidate, delta);
    expect(drawing(f.graph)).toEqual(before);
    expect(drawing(compoundWithPreservedRoutes(f.graph))).toEqual(drawing(candidate));
  });

  describe('TestCompoundCandidateKeepsSelectedRouteForUnsafeInterior', () => {
    it.each(UNSAFE_INTERIORS)('%s', (_name, change) => {
      const f = newCompoundInteriorFixture();
      const original = f.interior[0] as Edge;
      change(original, f.block);
      const before = drawing(f.graph);
      const selected = selectCompound(f.graph);
      expect(selected).not.toBe(f.graph);
      const candidate = preserveCompoundRoutes(f.graph, selected);
      const delta = blockDelta(candidate, f.graph, f.block.id);
      const moved = edgeById(candidate, original.id);
      expect(routeTranslated(original, moved, delta)).toBe(false);
      const originShift = blockDelta(candidate, selected, f.block.id);
      const selectedEdge = edgeById(selected, original.id);
      expect(routeTranslated(selectedEdge, moved, originShift)).toBe(true);
      expect(moved.isCurve).toBe(selectedEdge.isCurve);
      expectAttachedRoute(moved);
      expect(drawing(f.graph)).toEqual(before);
    });
  });

  describe('TestCompoundRefinementPreservesSelectedExternalRoutesAndCurves', () => {
    it.each([
      ['selected-polyline', false],
      ['selected-bezier', true],
    ] as const)('%s', (_name, curved) => {
      const f = newCompoundInteriorFixture();
      const selected = selectCompound(f.graph);
      expect(selected).not.toBe(f.graph);
      if (curved) curveFirstExternal(f, selected);
      const before = drawing(selected);
      const refined = preserveCompoundRoutes(f.graph, selected);
      expect(refined).not.toBe(selected);
      for (const original of f.external) {
        const completed = edgeById(selected, original.id);
        const actual = edgeById(refined, original.id);
        expect(routeTranslated(completed, actual, ZERO)).toBe(true);
        expect(actual.isCurve).toBe(completed.isCurve);
        expectAttachedRoute(actual);
      }
      refined.nodes.forEach((actual, index) => {
        const completed = selected.nodes[index] as Node;
        expectTranslatedPoint(completed.topLeft, actual.topLeft, ZERO);
        expect([actual.width, actual.height]).toEqual([completed.width, completed.height]);
      });
      expect(drawing(selected)).toEqual(before);
      expect(edgeById(selected, (f.external[0] as Edge).id).isCurve).toBe(curved);
    });
  });

  describe('TestCompoundCandidatePreservesEnclosedBezierAndUnassignedEdgeIDs', () => {
    it.each([
      ['assigned-edge-ids', false],
      ['unassigned-edge-ids', true],
    ] as const)('%s', (_name, unsetIds) => {
      const f = newCompoundInteriorFixture();
      const curved = f.interior[2] as Edge;
      curved.isCurve = true;
      curved.points = [P(1180, 190), P(1220, 190), P(1220, 430), P(1180, 430)];
      // newEdge and connect allow an edge with no id.
      if (unsetIds) for (const e of f.graph.edges) e.id = 0;
      const candidate = compoundWithPreservedRoutes(f.graph);
      expect(candidate).not.toBe(f.graph);
      const delta = blockDelta(candidate, f.graph, f.block.id);
      f.interior.forEach((original, index) => {
        const moved = candidate.edges[index] as Edge;
        expect([moved.from.id, moved.to.id]).toEqual([original.from.id, original.to.id]);
        expect(routeTranslated(original, moved, delta), `route ${index} was redrawn`).toBe(true);
        expect(moved.isCurve).toBe(original.isCurve);
      });
    });
  });

  it('places a node label again beside a rerouted port (TestCompoundCandidateReconsidersNodeLabelAtReroutedPort)', () => {
    const f = newCompoundInteriorFixture();
    const hub = nodeById(f.graph, 4);
    hub.label = label('controller', 'OUTSIDE_LEFT_MIDDLE', 50, 12);
    const inside = nodeById(f.graph, 8);
    inside.label = label('fixed', 'INSIDE_TOP_CENTER', 25, 12, true);
    inside.icon = { position: positionFromString('INSIDE_BOTTOM_RIGHT'), positionFixed: true };
    const candidate = compoundWithPreservedRoutes(f.graph);
    expect(candidate).not.toBe(f.graph);
    const moved = nodeById(candidate, hub.id);
    const placed = moved.label as Label;
    const box = newNode(999, placed.width, placed.height);
    box.topLeft = labelTopLeft(moved, placed.position, placed.width, placed.height);
    for (const original of f.external) {
      const edge = edgeById(candidate, original.id);
      for (let i = 1; i < edge.points.length; i++) {
        expect(passesThrough(box, edge.points[i - 1], edge.points[i])).toBe(false);
      }
    }
    expect(nodeById(candidate, inside.id).label).toEqual(inside.label);
    expect(nodeById(candidate, inside.id).icon).toEqual(inside.icon);
  });
});
