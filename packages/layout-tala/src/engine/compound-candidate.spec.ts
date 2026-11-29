// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/compound_candidate_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/engine/compound_candidate_test.go and
// compound_admission_test.go (d2 411e9ce52). Not ported:
// `TestCompoundCandidateCancellationPreservesInput` cancels a context, which the port does not
// have. Go's `requireGraphsSerializeEqual` (graph_test_helpers_test.go) compares graph JSON,
// which is test-only in the conformance package; this spec compares a record of what a compound
// trial may change: every node's box and container, every edge's ends and route, the
// containers and the directions.
import { describe, expect, it } from 'vitest';
import { isHorizontal } from '../geo/orientation-methods.ts';
import { Orientation } from '../geo/orientation.ts';
import { copyPoint, newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { GoRand } from '../go-rand/index.ts';
import { placeCompound } from '../hierarchy/compound.ts';
import { clone } from '../layoutgraph/clone.ts';
import { TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { addNewNodeToContainer, connect, direction, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { center } from '../layoutgraph/node-geometry.ts';
import { translate } from '../layoutgraph/node-overlap.ts';
import { containsPointOnBox } from '../layoutgraph/node-routing.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { compoundCandidate, compoundCrossAxisDetours } from './compound-candidate.ts';

const run = (): RunContext => newRunContext('AutolayoutTransactions');

function add(
  g: Graph,
  parent: Node | undefined,
  id: number,
  box: readonly [x: number, y: number, w: number, h: number]
): Node {
  const n = newNode(id, box[2], box[3]);
  n.topLeft = newPoint(box[0], box[1]);
  addNewNodeToContainer(g, parent, n);
  return n;
}

/** Straight routes between the centres, with a triangle at each target. */
function routeThroughCentres(g: Graph): void {
  for (const e of g.edges) {
    e.targetArrowhead = TRIANGLE_ARROWHEAD;
    e.points = [center(e.from), center(e.to)];
  }
}

/** What stands in for Go's graph JSON: the drawing as plain data. */
function drawing(g: Graph): unknown {
  return {
    nodes: g.nodes.map((n) => ({
      id: n.id,
      topLeft: n.topLeft === undefined ? undefined : copyPoint(n.topLeft),
      size: [n.width, n.height],
      container: n.container?.id,
      fixed: n.fixedTopLeft === undefined ? undefined : copyPoint(n.fixedTopLeft),
    })),
    edges: g.edges.map((e) => ({
      ends: [e.from.id, e.to.id],
      points: e.points.map(copyPoint),
      curve: e.isCurve,
      arrows: [e.sourceArrowhead, e.targetArrowhead],
    })),
    containers: [...g.containers].map(([c, children]) => [c?.id, children.map((n) => n.id)]),
    directions: [...g.directions].map(([c, d]) => [c?.id, d]),
  };
}

function offset(n: Node, block: Node): Point {
  const [a, b] = [n.topLeft as Point, block.topLeft as Point];
  return { x: a.x - b.x, y: a.y - b.y };
}

/** Go's `selectedCompoundTestGraph`: four blocks in a row, the second a container of two. */
function selectedCompoundTestGraph(): { g: Graph; container: Node; child: Node } {
  const g = newGraph();
  const roots = [0, 1, 2, 3].map((i) => add(g, undefined, i + 1, [i * 400, 0, 100, 80]));
  const container = roots[1] as Node;
  container.width = 300;
  container.height = 200;
  const first = add(g, container, 5, [460, 60, 60, 40]);
  const second = add(g, container, 6, [580, 100, 60, 40]);
  g.directions.set(container, Orientation.Right);
  const ends: [Node, Node][] = [
    [roots[0] as Node, first],
    [first, second],
    [second, roots[2] as Node],
    [roots[0] as Node, roots[3] as Node],
    [roots[3] as Node, roots[2] as Node],
  ];
  for (const [from, to] of ends) connect(g, from, to);
  routeThroughCentres(g);
  return { g, container, child: first };
}

/** Go's `compoundAdmissionBlocks`: three top-level blocks in a downward flow. */
function compoundAdmissionBlocks(): { g: Graph; roots: Node[] } {
  const g = newGraph();
  g.directions.set(undefined, Orientation.Bottom);
  const origins = [
    [0, 0],
    [50, 160],
    [180, 320],
  ] as const;
  const roots = origins.map(([x, y], i) => add(g, undefined, i + 1, [x, y, 100, 80]));
  return { g, roots };
}

/** The graph of `TestCompoundAdmissionRejectsWiderLanesWithoutMutatingIncumbent`. */
function widerLanesGraph(): Graph {
  const g = newGraph();
  g.directions.set(undefined, Orientation.Bottom);
  const roots = [0, 1, 2, 3, 4].map((i) => add(g, undefined, i + 1, [0, i * 300, 120, 150]));
  const first = add(g, roots[0], 6, [40, 20, 40, 30]);
  const second = add(g, roots[0], 7, [40, 80, 40, 30]);
  connect(g, first, second);
  for (const branch of roots.slice(1, 4)) {
    connect(g, second, branch);
    connect(g, branch, roots[4] as Node);
  }
  routeThroughCentres(g);
  return g;
}

describe('compoundCandidate (compound_candidate_test.go)', () => {
  it('reroutes an isolated selected drawing (TestCompoundCandidateReroutesAnIsolatedSelectedDrawing)', () => {
    const { g, container, child } = selectedCompoundTestGraph();
    const before = drawing(g);
    const interior = offset(child, container);
    const candidate = compoundCandidate(run(), g);
    expect(candidate).not.toBe(g);
    expect(drawing(g)).toEqual(before);
    const movedContainer = candidate.nodes.find((n) => n.id === container.id);
    const movedChild = candidate.nodes.find((n) => n.id === child.id);
    expect(movedContainer).toBeDefined();
    expect(movedChild).toBeDefined();
    expect(offset(movedChild as Node, movedContainer as Node)).toEqual(interior);
    expect(direction(candidate, movedContainer)).toBe(Orientation.Right);
    for (const e of candidate.edges) {
      expect(e.points.length).toBeGreaterThanOrEqual(2);
      expect(containsPointOnBox(e.from, e.points[0] as Point)).toBe(true);
      expect(containsPointOnBox(e.to, e.points.at(-1) as Point)).toBe(true);
    }
    expect(drawing(compoundCandidate(run(), g))).toEqual(drawing(candidate));
  });

  describe('TestCompoundCandidateSkipsFixedAndOrdinaryDrawings', () => {
    it('keeps a drawing with a fixed node', () => {
      const { g, child } = selectedCompoundTestGraph();
      child.fixedTopLeft = copyPoint(child.topLeft as Point);
      expect(compoundCandidate(run(), g)).toBe(g);
    });

    it('keeps a drawing with no container', () => {
      const g = newGraph();
      for (let i = 0; i < 4; i++) add(g, undefined, i + 1, [i * 200, 0, 100, 80]);
      expect(compoundCandidate(run(), g)).toBe(g);
    });
  });
});

describe('compoundCrossAxisDetours (compound_admission_test.go)', () => {
  it('uses whole blocks and ignores internal edges (TestCompoundAdmissionUsesWholeBlocksAndIgnoresInternalEdges)', () => {
    const { g, roots } = compoundAdmissionBlocks();
    const nested = add(g, roots[0], 8, [0, 0, 30, 30]);
    const from = add(g, nested, 4, [5, 10, 10, 10]);
    const to = add(g, roots[1], 5, [125, 180, 10, 10]);
    // The descendant ends have disjoint spans, but their outer blocks overlap across the flow.
    // This is the difference from an endpoint floor.
    connect(g, from, to);
    expect(compoundCrossAxisDetours(g)).toBe(0);
    const inner = add(g, roots[0], 6, [80, 55, 10, 10]);
    connect(g, from, inner);
    connect(g, inner, inner);
    expect(compoundCrossAxisDetours(g)).toBe(0);
    connect(g, to, roots[2] as Node);
    connect(g, to, roots[2] as Node);
    expect(compoundCrossAxisDetours(g)).toBe(2);
  });

  describe('TestCompoundAdmissionDirectionReversalAndRigidTranslation', () => {
    const flows = ['NONE', 'Bottom', 'Top', 'Left', 'Right'] as const;
    const cases = flows.flatMap((flow) => [false, true].map((reverse) => [flow, reverse] as const));
    it.each(cases)('direction-%s/reversed-%s', (flow, reverse) => {
      const { g, roots } = compoundAdmissionBlocks();
      g.directions.set(undefined, Orientation[flow]);
      if (isHorizontal(Orientation[flow])) {
        for (const n of g.nodes) {
          const tl = n.topLeft as Point;
          [tl.x, tl.y] = [tl.y, tl.x];
          [n.width, n.height] = [n.height, n.width];
        }
      }
      const first = roots[0] as Node;
      for (const to of roots.slice(1)) {
        if (reverse) connect(g, to, first);
        else connect(g, first, to);
      }
      const before = drawing(clone(g));
      expect(compoundCrossAxisDetours(g)).toBe(1);
      expect(drawing(g)).toEqual(before);
      for (const n of g.nodes) translate(n, 4096.25, -8192.5);
      expect(compoundCrossAxisDetours(g)).toBe(1);
    });
  });

  describe('TestCompoundAdmissionTouchingAndDegenerateSpans', () => {
    it.each([
      ['touching', 100, 100, 20, 0],
      ['separated', 100, 101, 20, 1],
      ['contained point', 100, 50, 0, 0],
      ['coincident points', 0, 0, 0, 0],
      ['separate points', 0, 1, 0, 1],
    ] as const)('%s', (_name, firstWidth, secondX, secondWidth, want) => {
      const { g, roots } = compoundAdmissionBlocks();
      const [first, second] = roots as [Node, Node];
      first.width = firstWidth;
      (second.topLeft as Point).x = secondX;
      second.width = secondWidth;
      connect(g, first, second);
      expect(compoundCrossAxisDetours(g)).toBe(want);
    });
  });

  it('rejects wider lanes and keeps the incumbent (TestCompoundAdmissionRejectsWiderLanesWithoutMutatingIncumbent)', () => {
    const g = widerLanesGraph();
    const before = drawing(g);
    const proposal = clone(g);
    expect(placeCompound(run(), proposal, new GoRand(0))).toBe(true);
    expect(compoundCrossAxisDetours(proposal)).toBeGreaterThan(compoundCrossAxisDetours(g));
    expect(compoundCandidate(run(), g)).toBe(g);
    expect(drawing(g)).toEqual(before);
  });
});
