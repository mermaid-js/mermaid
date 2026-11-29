// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/labeling), Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/labeling (d2 411e9ce52): placement_test.go,
// fixed_caption_test.go and refine_test.go.
import { describe, expect, it } from 'vitest';
import type { Point } from '../geo/point.ts';
import { positionFromString, UNSET } from '../label/position.ts';
import { edgeLabelTopLeft } from '../layoutgraph/edge-labels.ts';
import { newEdge } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Label } from '../layoutgraph/label.ts';
import { labelTopLeft } from '../layoutgraph/node-fit.ts';
import { doesOverlapExact } from '../layoutgraph/node-overlap.ts';
import { newNode, setShape } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { placeMovableEdgeLabels, locationOf } from './edge-placement.ts';
import type { EdgeLabelLocation } from './edge-placement.ts';
import {
  findBestEdgeLabelPosition,
  isClusterPathSharedChecked,
  labelPercentageSearchRange,
} from './edge-search.ts';
import {
  LabelPlacementWorkGuard,
  MAX_LABEL_PLACEMENT_WORK,
  obstacleBox,
  sortLabelPlacementEdges,
} from './guard.ts';
import { initialize } from './model.ts';
import { place, placeNewEdges } from './placement.ts';
import { findSharedSegmentsChecked } from './shared-segments.ts';
import { routeLength } from '../geo/route.ts';

const P = (x: number, y: number): Point => ({ x, y });
const at = positionFromString;
const lbl = (text: string, width: number, height: number, position = UNSET): Label => ({
  text,
  position,
  width,
  height,
  positionFixed: false,
});
const nodeAt = (id: number, x: number, y: number, w: number, h: number): Node => {
  const n = newNode(id, w, h);
  n.topLeft = P(x, y);
  return n;
};
const edgeOf = (points: Point[]): Edge => {
  const e = newEdge(newNode(0, 1, 1), newNode(0, 1, 1));
  e.points = points;
  return e;
};
/** Go's `refinementLabelBox`: the box of an edge's label where it is. */
const labelBoxOf = (graph: Graph, edge: Edge): Node => {
  const l = edge.label as Label;
  return obstacleBox(
    graph,
    edgeLabelTopLeft(edge, l.position, l.width, l.height) as Point,
    l.width,
    l.height
  );
};
const overlap = (a: Node, b: Node): boolean => {
  const p = a.topLeft as Point;
  const q = b.topLeft as Point;
  return p.x < q.x + b.width && q.x < p.x + a.width && p.y < q.y + b.height && q.y < p.y + a.height;
};

describe('placement_test.go', () => {
  it('searches the same range of a cluster edge in every direction', () => {
    const from = newNode(1, 10, 10);
    from.cluster = { nodes: [] } as unknown as Node['cluster'];
    const to = newNode(2, 10, 10);
    for (const [p2, p3, want] of [
      [P(100, 0), P(100, 100), 0.45],
      [P(-100, 0), P(-100, 100), 0.45],
      [P(0, 100), P(100, 100), 0.475],
      [P(0, -100), P(100, -100), 0.475],
    ] as const) {
      const e = newEdge(from, to);
      e.label = lbl('', 20, 10);
      e.points = [P(0, 0), p2, p3];
      const r = labelPercentageSearchRange(e, routeLength(e.points));
      expect(Math.abs(r.start)).toBeLessThan(1e-12);
      expect(Math.abs(r.end - want)).toBeLessThan(1e-12);
    }
  });

  it.each([
    ['vertical disjoint', [P(-10, 0), P(0, 0), P(0, 10)], [P(10, 30), P(0, 30), P(0, 20)], false],
    ['vertical touching', [P(-10, 0), P(0, 0), P(0, 10)], [P(10, 20), P(0, 20), P(0, 10)], true],
    ['horizontal disjoint', [P(0, -10), P(0, 0), P(10, 0)], [P(30, 10), P(30, 0), P(20, 0)], false],
    ['horizontal touching', [P(0, -10), P(0, 0), P(10, 0)], [P(20, 10), P(20, 0), P(10, 0)], true],
  ] as const)(
    'shares a cluster path only on overlapping intervals: %s',
    (_n, first, second, want) => {
      const adjacent = newNode(1, 10, 10);
      const firstNode = newNode(2, 10, 10);
      const secondNode = newNode(3, 10, 10);
      const cluster = { nodes: [firstNode, secondNode] } as unknown as NonNullable<Node['cluster']>;
      firstNode.cluster = cluster;
      secondNode.cluster = cluster;
      const firstEdge = newEdge(firstNode, adjacent);
      firstEdge.points = [...first];
      const secondEdge = newEdge(secondNode, adjacent);
      secondEdge.points = [...second];
      firstNode.edges = [firstEdge];
      secondNode.edges = [secondEdge];
      expect(isClusterPathSharedChecked(firstEdge, undefined)).toBe(want);
    }
  );

  it('finds the shared segments of four edges', () => {
    const e1 = edgeOf([P(300, 300), P(200, 300), P(200, 200), P(100, 200)]);
    const e2 = edgeOf([P(300, 350), P(200, 350), P(200, 100), P(300, 100)]);
    const e3 = edgeOf([P(300, 100), P(50, 100), P(50, 150)]);
    const e4 = edgeOf([P(300, 100), P(200, 100), P(200, 180), P(100, 180)]);
    const segments = findSharedSegmentsChecked([e1, e2, e3, e4], undefined);
    // e2 and e4 share 100..180; e2 alone has 180..200; e1 and e2 share 200..300.
    expect(segments).toEqual([
      { start: P(200, 100), end: P(200, 180) },
      { start: P(200, 200), end: P(200, 300) },
      // The horizontal stretch e2, e3 and e4 share.
      { start: P(200, 100), end: P(300, 100) },
    ]);
  });
});

describe('fixed_caption_test.go', () => {
  it('reserves a fixed caption in either declaration order', () => {
    for (const reverse of [false, true]) {
      const g = newGraph();
      const lead = nodeAt(1, 15, 0, 80, 80);
      setShape(lead, 'Person');
      lead.label = lbl('Lead designer', 99, 21);
      const dept = nodeAt(2, 0, 115, 110, 60);
      dept.label = lbl('Engineering', 85, 21, at('OUTSIDE_TOP_CENTER'));
      for (const n of reverse ? [dept, lead] : [lead, dept]) addNode(g, n);
      initialize(g);
      place(g);
      expect(lead.label.position, `reverse ${reverse}`).toBe(at('OUTSIDE_TOP_CENTER'));
      expect(dept.label.position, `reverse ${reverse}`).toBe(at('OUTSIDE_TOP_CENTER'));
    }
  });

  it('keeps a new edge label off a fixed node caption', () => {
    const g = newGraph();
    const add = (id: number, x: number, y: number, w: number, h: number): Node =>
      addNode(g, nodeAt(id, x, y, w, h));
    const from = add(1, 0, 0, 40, 40);
    const to = add(2, 340, 0, 40, 40);
    const e = connect(g, from, to);
    e.points = [P(40, 20), P(340, 20)];
    e.label = lbl('new', 60, 16);
    placeNewEdges(g, [e]);
    const initial = edgeLabelTopLeft(e, e.label.position, 60, 16) as Point;
    // Beyond the trial caption: only its outside text takes the place the label would choose.
    const n = add(3, initial.x + 20, initial.y + 16 + 5, 20, 20);
    n.label = { ...lbl('fixed', 60, 16, at('OUTSIDE_TOP_CENTER')), positionFixed: true };
    placeNewEdges(g, [e]);
    const box = labelBoxOf(g, e);
    const reserved = obstacleBox(g, labelTopLeft(n, at('OUTSIDE_TOP_CENTER'), 60, 16), 60, 16);
    expect(overlap(box, reserved)).toBe(false);
    expect(n.label.position).toBe(at('OUTSIDE_TOP_CENTER'));
  });
});

describe('refine_test.go', () => {
  it('keeps the exclusive gaps between shared stretches free', () => {
    for (const vertical of [false, true]) {
      for (const reverse of [false, true]) {
        const edges = (
          [
            [0, 100],
            [10, 20],
            [30, 40],
            [50, 50],
          ] as const
        ).map(([s, e]) => {
          let a = vertical ? P(0, s) : P(s, 0);
          let b = vertical ? P(0, e) : P(e, 0);
          if (reverse) [a, b] = [b, a];
          return edgeOf([a, b]);
        });
        const segments = findSharedSegmentsChecked(edges, undefined);
        const c = (p: Point): number => (vertical ? p.y : p.x);
        expect(segments.map((s) => [c(s.start), c(s.end)])).toEqual([
          [10, 20],
          [30, 40],
        ]);
      }
    }
  });

  it('keeps fixed edge labels and reserves their room', () => {
    for (const selected of [false, true]) {
      for (const position of [at('INSIDE_MIDDLE_CENTER'), at('OUTSIDE_TOP_CENTER')]) {
        const g = newGraph();
        const a = addNode(g, nodeAt(1, 0, 0, 40, 40));
        const b = addNode(g, nodeAt(2, 300, 0, 40, 40));
        const fixed = connect(g, a, b);
        fixed.points = [P(40, 20), P(300, 20)];
        fixed.label = { ...lbl('fixed', 80, 20, position), positionFixed: true };
        fixed.labelPercentage = 0.25;
        const movable = connect(g, a, b);
        movable.points = [...fixed.points];
        movable.label = lbl('automatic', 80, 20);
        const original = fixed.label;
        if (selected) placeNewEdges(g, g.edges);
        else place(g);
        expect(fixed.label).toBe(original);
        expect(fixed.label.position).toBe(position);
        expect(fixed.labelPercentage).toBe(0.25);
        expect(overlap(labelBoxOf(g, fixed), labelBoxOf(g, movable))).toBe(false);
      }
    }
  });

  it('keeps the greedy placement when the repair budget runs out', () => {
    const newRepairGraph = (): Graph => {
      const graph = newGraph();
      const a = addNode(graph, nodeAt(1, 0, 0, 160, 160));
      const b = addNode(graph, nodeAt(2, 0, 319, 160, 160));
      [40, 80, 120].forEach((x, i) => {
        const edge = connect(graph, a, b);
        edge.id = 10 + i;
        edge.points = [P(x, 160), P(x, 319)];
        edge.label = lbl('four lines', 75, 69);
      });
      return graph;
    };
    // The mandatory placement on the same routes, to interrupt only the optional search.
    const graph = newRepairGraph();
    const guard = new LabelPlacementWorkGuard('test', MAX_LABEL_PLACEMENT_WORK);
    const edges = sortLabelPlacementEdges(graph.edges, guard);
    const obstacles: Node[] = [];
    const greedy: EdgeLabelLocation[] = [];
    let hasCollision = false;
    for (const edge of edges) {
      guard.step();
      const best = findBestEdgeLabelPosition(edge, graph, obstacles, [], undefined, guard);
      obstacles.push(best.box as Node);
      greedy.push({ position: best.position, percentage: best.percentage });
      hasCollision ||= best.conflicts !== 0;
    }
    expect(hasCollision, 'the case must need an earlier label moved').toBe(true);

    const limited = newRepairGraph();
    const limitedGuard = new LabelPlacementWorkGuard('test', guard.used + 10);
    placeMovableEdgeLabels(limited, limited.edges, [], [], limitedGuard);
    limited.edges.forEach((edge, i) => expect(locationOf(edge), `edge ${i}`).toEqual(greedy[i]));

    // With room for repair, every label is cleared.
    const rerouted = newRepairGraph();
    placeNewEdges(rerouted, rerouted.edges);
    const placed: Node[] = [...rerouted.nodes];
    for (const edge of rerouted.edges) {
      const box = labelBoxOf(rerouted, edge);
      for (const obstacle of placed) expect(doesOverlapExact(box, obstacle)).toBe(false);
      placed.push(box);
    }
  });
});
