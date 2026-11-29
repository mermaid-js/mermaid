// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_node_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_node_test.go and ovg_edge_test.go
// (d2 411e9ce52).
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { Orientation } from '../geo/orientation.ts';
import { newNode } from '../layoutgraph/node.ts';
import { isVerticalEdge, newOVGEdge } from './ovg-edge.ts';
import {
  addOVGNodeEdge,
  adjacentOVGNode,
  anyDirection,
  distanceToBoundary,
  newOVGNode,
  portDirectionsFor,
} from './ovg-node.ts';

const at = (x: number, y: number) => newOVGNode(newPoint(x, y));

describe('OVGNode', () => {
  it('measures the distance to a box', () => {
    const a = at(0, 0);
    const b = newNode(1, 1, 1);
    b.topLeft = newPoint(6, 0);
    expect(distanceToBoundary(a, b)).toBe(6);
    a.point = newPoint(10, 10);
    b.topLeft = newPoint(5, 6);
    expect(distanceToBoundary(a, b)).toBe(5);
  });

  it('adds an edge to one end only', () => {
    const n1 = at(0, 0);
    const n2 = at(1, 1);
    addOVGNodeEdge(n1, newOVGEdge(n1, n2));
    expect(n1.edges).toHaveLength(1);
    expect(n2.edges ?? []).toHaveLength(0);
  });

  it('finds the other end of an edge', () => {
    const n1 = at(0, 0);
    const n2 = at(1, 1);
    const e = newOVGEdge(n1, n2);
    expect(adjacentOVGNode(n1, e)).toBe(n2);
    expect(adjacentOVGNode(n2, e)).toBe(n1);
  });

  it('treats a point that is not a port of an obstacle as unrestricted', () => {
    const directions = portDirectionsFor(at(0, 0), newNode(1, 10, 10));
    expect(directions).toBe(0);
    expect(anyDirection(directions, (d) => d === Orientation.NONE)).toBe(true);
  });
});

describe('OVGEdge', () => {
  it('knows a vertical edge', () => {
    expect(isVerticalEdge(newOVGEdge(at(5, 5), at(5, 15)))).toBe(true);
    expect(isVerticalEdge(newOVGEdge(at(5, 15), at(35, 15)))).toBe(false);
    expect(isVerticalEdge(newOVGEdge(at(5, 15), at(35, 55)))).toBe(false);
  });
});
