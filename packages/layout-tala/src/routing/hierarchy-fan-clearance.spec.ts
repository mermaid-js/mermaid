// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/hierarchy_fan_clearance_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/hierarchy_fan_clearance_test.go
// (d2 411e9ce52).
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import { newHierarchy } from '../layoutgraph/hierarchy.ts';
import { refineHierarchyFanPorts } from './hierarchy-fan-clearance.ts';
import { placeNode, testLabel, testPoints } from './refinement-spec-helpers.ts';

const ARRIVAL_X = [85, 140, 200, 260];

// A split with one detached obstacle or decoration and a four-way rejoin. Each edge has its
// own destination but initially shares its hub port.
describe('refineHierarchyFanPorts (TestRefineHierarchyFanPortsGuardsTheLocalStrip)', () => {
  it.each([
    'detached',
    'obstacle',
    'outside label',
    'unrelated route',
    'rounded foreign corner',
    'capacity',
    'edge label',
  ])('%s', (kind) => {
    const g = newGraph();
    const h = newHierarchy();
    const add = (id: number, x: number, y: number, w: number, height: number) =>
      placeNode(g, id, { x, y, w, h: height });
    const hub = add(1, 0, 100, 40, 80);
    hub.hierarchy = h;
    if (kind === 'capacity') {
      hub.height = 24;
      (hub.topLeft as Point).y = 128;
    }
    const arrivals: Edge[] = [];
    ARRIVAL_X.forEach((x, i) => {
      const n = add(2 + i, x - 10, 0, 20, 20);
      n.hierarchy = h;
      const e = connect(g, n, hub);
      e.targetArrowhead = TRIANGLE_ARROWHEAD;
      e.points = testPoints(x, 20, x, 140, 40, 140);
      arrivals.push(e);
    });
    const key = add(7, 400, 200, 30, 20);
    if (kind === 'obstacle') key.topLeft = newPoint(80, 105);
    if (kind === 'outside label') {
      key.topLeft = newPoint(100, 75);
      key.label = testLabel('Legend', 'OUTSIDE_BOTTOM_CENTER', 80, 32);
    }
    if (kind === 'unrelated route') {
      const remote = add(8, 130, 230, 20, 20);
      const e = connect(g, key, remote);
      e.points = testPoints(400, 210, 145, 210, 145, 100, 140, 100, 140, 230);
    }
    if (kind === 'rounded foreign corner') {
      // Both straight shafts miss the strip's upper-right corner, but the SVG rounds the
      // foreign bend through the changed region.
      key.topLeft = newPoint(222, 71);
      const remote = add(8, 263, 140, 20, 20);
      const e = connect(g, key, remote);
      e.points = testPoints(235, 91, 235, 94, 263, 94, 263, 140);
    }
    if (kind === 'edge label') {
      (arrivals[0] as Edge).label = testLabel('keep', 'UNLOCKED_MIDDLE', 36, 20);
    }
    const original = arrivals.map((e) => e.points[2] as Point);
    refineHierarchyFanPorts(g);
    const y = new Set<number>();
    arrivals.forEach((e, i) => {
      y.add((e.points[2] as Point).y);
      // An unmoved endpoint, and the original route storage unchanged.
      expect(e.points[0]).toEqual({ x: ARRIVAL_X[i], y: 20 });
      expect((original[i] as Point).y).toBe(140);
    });
    expect(y.size).toBe(kind === 'detached' ? 4 : 1);
  });
});
