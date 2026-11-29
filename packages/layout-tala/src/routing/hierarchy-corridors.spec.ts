// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/hierarchy_corridors_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/hierarchy_corridors_test.go
// (d2 411e9ce52). `TestHierarchyCorridorCancellationRestoresOriginalPoints` has no
// counterpart: it cancels Go's context once the route changed, and the port has no context.
import { describe, expect, it } from 'vitest';
import type { Point } from '../geo/point.ts';
import { NO_ARROWHEAD, TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newHierarchy } from '../layoutgraph/hierarchy.ts';
import { setShape } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { refineHierarchyCorridors } from './hierarchy-corridors.ts';
import { placeNode, testLabel, testPoints } from './refinement-spec-helpers.ts';

/** Go's `corridorFixture`: a graph whose nodes share one hierarchy. */
function corridorFixture(): [Graph, (x: number, y: number, w: number, h: number) => Node] {
  const g = newGraph();
  const h = newHierarchy();
  return [g, (x, y, w, height) => placeNode(g, g.nodes.length + 1, { x, y, w, h: height }, h)];
}

/** Go's `assertCorridor`: the refined route, with the prior route's points untouched. */
function assertCorridor(g: Graph, e: Edge, ...want: number[]): void {
  const old = [...e.points];
  const positions = old.map((p) => ({ x: p.x, y: p.y }));
  refineHierarchyCorridors(g);
  expect(e.points.map((p) => ({ x: p.x, y: p.y }))).toEqual(
    testPoints(...want).map((p) => ({ x: p.x, y: p.y }))
  );
  old.forEach((p, i) => expect({ x: p.x, y: p.y }).toEqual(positions[i]));
}

describe('refineHierarchyCorridors', () => {
  it.each([true, false])(
    'keeps perimeter clearance (TestHierarchyCorridorKeepsPerimeterClearance, horizontal %s)',
    (horizontal) => {
      const [g, add] = corridorFixture();
      const from = add(0, 239, 104, 64);
      add(388, 353, 104, 64);
      const to = add(776, 296, 104, 64);
      const e = connect(g, from, to);
      e.points = testPoints(52, 303, 52, 468, 828, 468, 828, 360);
      e.targetArrowhead = TRIANGLE_ARROWHEAD;
      if (horizontal) {
        assertCorridor(g, e, 52, 303, 52, 457, 828, 457, 828, 360);
        return;
      }
      for (const n of g.nodes) {
        const t = n.topLeft as Point;
        [t.x, t.y] = [t.y, t.x];
        [n.width, n.height] = [n.height, n.width];
      }
      for (const p of e.points) [p.x, p.y] = [p.y, p.x];
      assertCorridor(g, e, 303, 52, 457, 52, 457, 828, 360, 828);
    }
  );

  it.each(['clear', 'obstacle', 'edge label', 'special port', 'foreign marker'])(
    'straightens facing box ports (TestHierarchyCorridorStraightensFacingBoxPorts): %s',
    (kind) => {
      const [g, add] = corridorFixture();
      const from = add(290, 624, 63, 66);
      const to = add(260, 780, 62, 66);
      const e = connect(g, from, to);
      e.targetArrowhead = TRIANGLE_ARROWHEAD;
      e.points = testPoints(313, 690, 313, 735, 286, 735, 286, 780);
      if (kind === 'obstacle') add(297, 748, 26, 12);
      if (kind === 'edge label') e.label = testLabel('keep', 'UNLOCKED_MIDDLE', 32, 20);
      if (kind === 'special port') setShape(to, 'Diamond');
      if (kind === 'foreign marker') {
        // Both potential straight lanes miss the neighbouring shaft, but its triangular head
        // covers them.
        const n = add(400, 660, 40, 40);
        const other = connect(g, n, to);
        other.points = testPoints(400, 680, 309, 680, 309, 780);
        other.targetArrowhead = TRIANGLE_ARROWHEAD;
      }
      if (kind === 'clear') assertCorridor(g, e, 313, 690, 313, 780);
      else assertCorridor(g, e, 313, 690, 313, 735, 286, 735, 286, 780);
    }
  );

  it.each(['clear', 'marked', 'short', 'other port', 'rounded elbow'])(
    'separates a long unmarked exit (TestHierarchyCorridorSeparatesLongUnmarkedExit): %s',
    (kind) => {
      const [g, add] = corridorFixture();
      const orders = add(584, 153, 120, 120);
      const stock = add(795, 0, 115, 66);
      const events = add(999, 76, 114, 66);
      const other = connect(g, orders, stock);
      other.sourceArrowhead = NO_ARROWHEAD;
      other.targetArrowhead = TRIANGLE_ARROWHEAD;
      other.points = testPoints(644, 153, 644, 44, 795, 44);
      const e = connect(g, orders, events);
      e.sourceArrowhead = NO_ARROWHEAD;
      e.targetArrowhead = TRIANGLE_ARROWHEAD;
      let y = 109;
      if (kind === 'marked') e.sourceArrowhead = TRIANGLE_ARROWHEAD;
      if (kind === 'short') y = 125;
      if (kind === 'other port') {
        (other.points[0] as Point).x = 642;
        (other.points[1] as Point).x = 642;
      }
      // The proposed shafts at x684 and y109 miss this box; the rounded turn between them
      // passes through it.
      if (kind === 'rounded elbow') add(686, 111, 2, 2);
      e.points = testPoints(644, 153, 644, y, 999, y);
      if (kind === 'clear') assertCorridor(g, e, 684, 153, 684, y, 999, y);
      else assertCorridor(g, e, 644, 153, 644, y, 999, y);
    }
  );
});
