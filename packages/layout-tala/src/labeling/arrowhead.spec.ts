// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/labeling/arrowhead_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/labeling/arrowhead_test.go (d2 411e9ce52). The
// SVG values of the reversed case are d2target's at that commit, run as js/wasm.
import { describe, expect, it } from 'vitest';
import type { Point } from '../geo/point.ts';
import { clone } from '../layoutgraph/clone.ts';
import { newEdge } from '../layoutgraph/edge.ts';
import { connect, addNodeUnchecked, newGraph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import { positionArrowheadLabel } from './arrowhead.ts';

const P = (x: number, y: number): Point => ({ x, y });
const label = (text: string, width: number, height: number) => ({
  text,
  position: 0,
  width,
  height,
  positionFixed: false,
});

describe('PositionArrowheadLabel', () => {
  it('owns the rendered record of each end', () => {
    const edge = newEdge(newNode(1, 1, 1), newNode(2, 1, 1));
    edge.points = [P(0, 0), P(100, 0)];
    edge.sourceArrowhead = 'triangle';
    edge.targetArrowhead = 'triangle';
    edge.sourceArrowheadLabel = label('source', 30, 12);
    edge.targetArrowheadLabel = label('target', 40, 14);
    for (const [isTarget, text, width, height, want] of [
      [false, 'source', 30, 12, P(5, -20)],
      [true, 'target', 40, 14, P(55, -22)],
    ] as const) {
      const positioned = positionArrowheadLabel(edge, isTarget, edge.points);
      expect(positioned).toEqual({ topLeft: want, width, height, edge, isTarget, text });
    }
    const plain = newEdge(newNode(1, 1, 1), newNode(2, 1, 1));
    expect(positionArrowheadLabel(plain, false, edge.points)).toBeUndefined();
    expect(positionArrowheadLabel(undefined, false, [])).toBeUndefined();
  });

  it('measures a reversed edge along the authored route, as the SVG does', () => {
    const g = newGraph();
    const left = newNode(1, 70, 60);
    const right = newNode(2, 70, 60);
    addNodeUnchecked(g, left);
    addNodeUnchecked(g, right);
    const edge = connect(g, left, right);
    edge.reversedForLayout = true;
    edge.sourceArrowhead = 'none';
    edge.targetArrowhead = 'triangle';
    edge.sourceArrowheadLabel = label('request', 51, 21);
    edge.targetArrowheadLabel = label('reply', 34, 21);
    edge.style.strokeWidth = '6';
    // The last segment is shorter than the end text and arrow setback.
    edge.points = [P(0, 0), P(90, 0), P(90, 4)];
    const cloned = clone(g);
    const clonedEdge = cloned.edges[0];
    expect(clonedEdge?.reversedForLayout).toBe(true);
    const svg = new Map([
      ['2 false', P(5, 16)],
      ['2 true', P(51, 16)],
      ['3 false', P(5, 16)],
      ['3 true', P(54, 8)],
    ]);
    for (const points of [edge.points.slice(0, 2), edge.points]) {
      const original = structuredClone(points);
      for (const isTarget of [false, true]) {
        const got = positionArrowheadLabel(clonedEdge, isTarget, points);
        expect(got?.topLeft, `${points.length} ${isTarget}`).toEqual(
          svg.get(`${points.length} ${isTarget}`)
        );
      }
      // Measuring does not change the routing candidate.
      expect(points).toEqual(original);
    }
  });
});
