// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ordinary_fan_lanes_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ordinary_fan_lanes_test.go
// (d2 411e9ce52).
import { describe, expect, it } from 'vitest';
import type { Point } from '../geo/point.ts';
import { TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import type { Label } from '../layoutgraph/label.ts';
import { labelTopLeft } from '../layoutgraph/node-fit.ts';
import type { Node } from '../layoutgraph/node.ts';
import { segmentIntersectsBox } from './geometry.ts';
import { refineOrdinaryFanLanes } from './ordinary-fan-lanes.ts';
import { placeNode, samePoints, testLabel, testPoints } from './refinement-spec-helpers.ts';
import { shortcutSegmentsMeet } from './shortcut-routes-geometry.ts';

const SCENARIOS = [
  'fan',
  'parallel',
  'rotated',
  'bidirectional',
  'blocked',
  'unselected',
  'root hierarchy',
  'nested hierarchy',
];

describe('refineOrdinaryFanLanes (TestOrdinaryFanLanes)', () => {
  it.each(SCENARIOS)('%s', (scenario) => {
    const g = newGraph();
    const add = (x: number, y: number, w: number, h: number) =>
      placeNode(g, g.nodes.length + 1, { x, y, w, h });
    const target = add(0, 180, 160, 50);
    const routes: Point[][] = [];
    let src: Node | undefined;
    for (let i = 0; i < 3; i++) {
      let x = 200 + i * 60;
      if (scenario !== 'parallel' || i === 0) src = add(x - 30, 0, 60, 50);
      else x = 200;
      const e = connect(g, src as Node, target);
      e.targetArrowhead = TRIANGLE_ARROWHEAD;
      if (scenario === 'bidirectional') e.sourceArrowhead = TRIANGLE_ARROWHEAD;
      e.points = testPoints(x, 50, x, 115, 80, 115, 80, 180);
      routes.push([...e.points]);
    }
    if (scenario === 'root hierarchy') g.isRootHierarchy = true;
    if (scenario === 'nested hierarchy') target.forceHierarchy = true;
    if (scenario === 'blocked') add(0, 105, 350, 20);
    if (scenario === 'parallel') target.label = testLabel('outside', 'OUTSIDE_TOP_CENTER', 12, 12);
    if (scenario === 'rotated') {
      for (const n of g.nodes) {
        const t = n.topLeft as Point;
        [t.x, t.y] = [t.y, t.x];
        [n.width, n.height] = [n.height, n.width];
      }
      for (const e of g.edges) for (const p of e.points) [p.x, p.y] = [p.y, p.x];
    }
    const selected = scenario === 'unselected' ? g.edges.slice(0, 1) : g.edges;
    refineOrdinaryFanLanes(g, selected);
    const moved = scenario === 'fan' || scenario === 'parallel' || scenario === 'rotated';
    g.edges.forEach((e, i) => {
      const route = routes[i] as Point[];
      if (!moved) {
        expect(e.points).toHaveLength(route.length);
        e.points.forEach((p, j) => expect(p).toBe(route[j]));
        return;
      }
      expect(e.points).toHaveLength(4);
      // A distinct source port stays where it was.
      if (scenario !== 'parallel')
        expect(samePoints([e.points[0] as Point], [route[0] as Point])).toBe(true);
      for (const prior of g.edges.slice(0, i)) {
        for (let a = 1; a < e.points.length; a++) {
          for (let b = 1; b < prior.points.length; b++) {
            const meet = shortcutSegmentsMeet(
              e.points[a - 1] as Point,
              e.points[a] as Point,
              prior.points[b - 1] as Point,
              prior.points[b] as Point
            );
            expect(meet).toBe(false);
          }
        }
      }
      if (scenario === 'parallel') {
        const l = target.label as Label;
        const box = { topLeft: labelTopLeft(target, l.position, 12, 12), width: 12, height: 12 };
        // The arrival does not cross the caption.
        expect(segmentIntersectsBox(e.points[2], e.points[3], box)).toBe(false);
      }
    });
  });
});
