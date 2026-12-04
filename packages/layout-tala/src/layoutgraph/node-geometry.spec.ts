// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout), Copyright 2022 Terrastruct Inc.

// Ports of d2 layoutgraph tests (d2 411e9ce52): TestNodeDistance, TestPassesThrough,
// TestSegmentIntersectsBoxIsSymmetric, TestIntersects (through overlapsLine, since the port
// keeps `intersects` private), TestIsDescendantOfMatchesRecursion, TestIsDescendantOfClusterVessel,
// plus tests of orientation, containers and levels that Go covers only through other stages.
// Not ported: the reference-parity test of segmentIntersectsBox (it compares against a legacy
// copy kept as a Go test oracle; the cases it targets are in "passesThrough special values").
import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import type { Cluster } from './cluster.ts';
import { addNodeToContainer, newGraph } from './graph.ts';
import {
  adjacent,
  area,
  center,
  containerDirection,
  containerLevel,
  distanceTo,
  effectiveContainer,
  isDescendantOf,
  nearestSharedAncestor,
  orientation,
  overlapsAlongDimension,
  overlapsLine,
  passesThrough,
} from './node-geometry.ts';
import { newEdge } from './edge.ts';
import { newNode } from './node.ts';
import type { Node } from './node.ts';

const P = (x: number, y: number): Point => ({ x, y });

function at(id: number, x: number, y: number, width: number, height: number): Node {
  const n = newNode(id, width, height);
  n.topLeft = P(x, y);
  return n;
}

describe('distanceTo', () => {
  const a = at(1, 0, 0, 10, 10);
  const cases: [string, Node, number][] = [
    ['overlap', at(2, 5, 5, 10, 10), 0],
    ['edge contact', at(2, 10, 3, 4, 4), 0],
    ['horizontal gap', at(2, 15, 2, 4, 4), 5],
    ['vertical gap', at(2, 2, 16, 4, 4), 6],
    ['diagonal gap', at(2, 13, 14, 4, 4), 5],
  ];
  it.each(cases)('%s', (_name, b, want) => {
    expect(distanceTo(a, b, true)).toBeCloseTo(want, 9);
    expect(distanceTo(b, a, true)).toBeCloseTo(want, 9);
  });

  it('measures origins without sizes', () => {
    expect(distanceTo(a, at(2, 3, 4, 100, 100), false)).toBe(5);
  });
});

describe('passesThrough', () => {
  it('passes through from inside and from outside', () => {
    const a = at(1, 10, 10, 5, 5);
    expect(passesThrough(a, P(12, 12), P(19, 19))).toBe(true);
    expect(passesThrough(a, P(9, 9), P(19, 19))).toBe(true);
  });

  const box = (x: number, y: number, w: number, h: number) => at(9, x, y, w, h);
  const cases: [string, Point, Point, Node, boolean][] = [
    [
      'oblique crossing that was direction dependent',
      P(-20, -20),
      P(0.5, 10.5),
      box(0, 0, 10, 10),
      true,
    ],
    ['outside', P(-20, -20), P(-1, -1), box(0, 0, 10, 10), false],
    ['single corner tangency is not a crossover', P(-10, 10), P(10, -10), box(0, 0, 10, 10), false],
    ['endpoint on boundary', P(-10, -10), P(0, 0), box(0, 0, 10, 10), true],
    ['collinear boundary overlap', P(-10, 0), P(20, 0), box(0, 0, 10, 10), true],
    ['negative box dimensions', P(-1, 5), P(11, 5), box(10, 10, -10, -10), true],
  ];
  it.each(cases)('is symmetric: %s', (_name, p1, p2, node, want) => {
    expect(passesThrough(node, p1, p2)).toBe(want);
    expect(passesThrough(node, p2, p1)).toBe(want);
  });

  it('special values', () => {
    const n = box(0, 0, 10, 10);
    expect(passesThrough(n, undefined, P(0, 0))).toBe(false);
    expect(passesThrough(n, P(0, 0), undefined)).toBe(false);
    expect(passesThrough(newNode(1, 1, 1), P(0, 0), P(1, 1))).toBe(false);
    expect(passesThrough(box(NaN, 0, 10, 10), P(-5, 5), P(15, 5))).toBe(false);
    expect(passesThrough(n, P(NaN, 5), P(5, 5))).toBe(true);
    // Infinite ends clip to NaN, which Go also rejects.
    expect(passesThrough(n, P(-Infinity, 5), P(Infinity, 5))).toBe(false);
  });
});

describe('overlapsLine (and the segment intersection under it)', () => {
  const node = at(1, 0, 0, 10, 10);
  it('is true when an end is inside the widened box', () => {
    expect(overlapsLine(node, P(5, 5), P(50, 50), 0)).toBe(true);
    expect(overlapsLine(node, P(12, 5), P(50, 50), 3)).toBe(true);
    expect(overlapsLine(node, P(12, 5), P(50, 50), 1)).toBe(false);
  });
  it('is true for a line through the box with both ends outside', () => {
    expect(overlapsLine(node, P(-5, 5), P(15, 5), 0)).toBe(true);
    expect(overlapsLine(node, P(-5, 20), P(15, 20), 0)).toBe(false);
  });
  it('counts a shared endpoint and a collinear overlap with a side, not a miss', () => {
    expect(overlapsLine(node, P(-5, -5), P(0, 0), 0)).toBe(true);
    expect(overlapsLine(node, P(-5, 0), P(-1, 0), 0)).toBe(false);
    expect(overlapsLine(node, P(5, -10), P(5, -1), 0)).toBe(false);
  });
});

describe('orientation', () => {
  const a = at(1, 0, 0, 10, 10);
  const cases: [string, Node, Orientation][] = [
    ['overlap', at(2, 5, 5, 10, 10), Orientation.NONE],
    ['touching', at(2, 10, 0, 10, 10), Orientation.NONE],
    ['a left of b', at(2, 20, 0, 10, 10), Orientation.Left],
    ['a right of b', at(2, -20, 0, 10, 10), Orientation.Right],
    ['a above b is Top', at(2, 0, 20, 10, 10), Orientation.Top],
    ['a below b is Bottom', at(2, 0, -20, 10, 10), Orientation.Bottom],
    ['top left', at(2, 20, 20, 10, 10), Orientation.TopLeft],
    ['top right', at(2, -20, 20, 10, 10), Orientation.TopRight],
    ['bottom left', at(2, 20, -20, 10, 10), Orientation.BottomLeft],
    ['bottom right', at(2, -20, -20, 10, 10), Orientation.BottomRight],
  ];
  it.each(cases)('%s', (_name, b, want) => {
    expect(orientation(a, b)).toBe(want);
  });
  it('is NONE for a node without a position', () => {
    expect(orientation(a, newNode(3, 1, 1))).toBe(Orientation.NONE);
    expect(orientation(newNode(3, 1, 1), a)).toBe(Orientation.NONE);
  });
});

describe('overlapsAlongDimension', () => {
  const a = at(1, 0, 0, 10, 10);
  it('overlaps in y with sizes when the ranges touch', () => {
    expect(overlapsAlongDimension(a, at(2, 50, 10, 5, 5), true, true)).toBe(true);
    expect(overlapsAlongDimension(a, at(2, 50, 11, 5, 5), true, true)).toBe(false);
    expect(overlapsAlongDimension(a, at(2, 50, -6, 5, 5), true, true)).toBe(false);
  });
  it('overlaps in x without sizes only at the same origin', () => {
    expect(overlapsAlongDimension(a, at(2, 0, 50, 5, 5), false, false)).toBe(true);
    expect(overlapsAlongDimension(a, at(2, 1, 50, 5, 5), false, false)).toBe(false);
    expect(overlapsAlongDimension(a, at(2, -1, 50, 5, 5), false, false)).toBe(false);
  });
});

describe('center and area', () => {
  it('computes them from the box', () => {
    const n = at(1, 10, 20, 30, 40);
    expect(center(n)).toEqual(P(25, 40));
    expect(area(n)).toBe(1200);
  });
});

describe('isDescendantOf', () => {
  function randomForest(seed: number): Node[] {
    let state = seed;
    const rand = (n: number): number => {
      state = (state * 1103515245 + 12345) % 2147483648;
      return state % n;
    };
    const nodes: Node[] = [];
    const count = 1 + rand(30);
    for (let i = 0; i < count; i++) {
      const node = newNode(i + 1, 1, 1);
      if (nodes.length > 0) {
        const parent = nodes[rand(nodes.length)] as Node;
        switch (rand(4)) {
          case 0:
            node.container = parent;
            break;
          case 1:
            node.cluster = { vessel: parent } as Cluster;
            break;
          case 2:
            node.sequence = { vessel: parent } as Node['sequence'];
            break;
          default:
            break;
        }
      }
      nodes.push(node);
    }
    return nodes;
  }

  function recursive(node: Node | undefined, ancestor: Node | undefined): boolean {
    if (ancestor === node) return true;
    if (node === undefined) return false;
    if (node.container !== undefined) return recursive(node.container, ancestor);
    if (node.cluster !== undefined) return recursive(node.cluster.vessel, ancestor);
    if (node.sequence !== undefined) return recursive(node.sequence.vessel, ancestor);
    return ancestor === undefined;
  }

  it('matches the recursive definition', () => {
    for (let trial = 1; trial <= 100; trial++) {
      const nodes = randomForest(trial);
      const candidates: (Node | undefined)[] = [undefined, ...nodes];
      for (const node of candidates) {
        for (const ancestor of candidates) {
          expect(isDescendantOf(node, ancestor)).toBe(recursive(node, ancestor));
        }
      }
    }
  });

  it('follows a cluster vessel', () => {
    const vessel = newNode(1, 100, 100);
    const member = newNode(2, 100, 100);
    const child = newNode(3, 100, 100);
    const graph = newGraph();
    addNodeToContainer(graph, member, child);
    member.cluster = { vessel } as Cluster;
    expect(isDescendantOf(member, vessel)).toBe(true);
    expect(isDescendantOf(child, vessel)).toBe(true);
  });
});

describe('containers', () => {
  // outer > mid > leaf, and other > leaf2
  const graph = newGraph();
  const outer = newNode(1, 1, 1);
  const mid = newNode(2, 1, 1);
  const leaf = newNode(3, 1, 1);
  const other = newNode(4, 1, 1);
  const leaf2 = newNode(5, 1, 1);
  const top = newNode(6, 1, 1);
  for (const n of [outer, mid, leaf, other, leaf2, top]) n.graph = graph;
  addNodeToContainer(graph, undefined, outer);
  addNodeToContainer(graph, undefined, other);
  addNodeToContainer(graph, undefined, top);
  addNodeToContainer(graph, outer, mid);
  addNodeToContainer(graph, mid, leaf);
  addNodeToContainer(graph, other, leaf2);

  it('counts container levels from 1 at the top', () => {
    expect(containerLevel(undefined)).toBe(0);
    expect(containerLevel(top)).toBe(1);
    expect(containerLevel(mid)).toBe(2);
    expect(containerLevel(leaf)).toBe(3);
  });

  it('finds the nearest shared ancestor', () => {
    const sibling = newNode(7, 1, 1);
    sibling.graph = graph;
    addNodeToContainer(graph, mid, sibling);
    expect(nearestSharedAncestor(leaf, sibling)).toBe(mid);
    expect(nearestSharedAncestor(leaf, mid)).toBe(outer);
    expect(nearestSharedAncestor(leaf, leaf2)).toBeUndefined();
    expect(nearestSharedAncestor(top, leaf)).toBeUndefined();
  });

  it('uses an active cluster vessel container as the effective container', () => {
    const vessel = newNode(8, 1, 1);
    vessel.graph = graph;
    vessel.container = outer;
    const member = newNode(9, 1, 1);
    member.cluster = { vessel } as Cluster;
    expect(effectiveContainer(member)).toBe(outer);
    expect(effectiveContainer(undefined)).toBeUndefined();
  });

  it('reads the direction of the owning container', () => {
    graph.directions.set(outer, Orientation.Right);
    expect(containerDirection(mid)).toBe(Orientation.Right);
    expect(containerDirection(leaf)).toBe(Orientation.NONE);
  });
});

describe('adjacent', () => {
  it('is the other end of the edge', () => {
    const a = newNode(1, 1, 1);
    const b = newNode(2, 1, 1);
    const e = newEdge(a, b);
    expect(adjacent(a, e)).toBe(b);
    expect(adjacent(b, e)).toBe(a);
  });
});
