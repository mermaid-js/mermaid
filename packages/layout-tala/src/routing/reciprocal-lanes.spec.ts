// Mermaid's own code, under the MIT License: see the NOTICE file.

import { describe, expect, it } from 'vitest';
import { TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import { refineLabeledLanes } from './labeled-lanes.ts';
import { straightenLabeledReciprocal } from './reciprocal-lanes.ts';
import { placeNode, testLabel, testPoints } from './refinement-spec-helpers.ts';

function reciprocalPairGraph() {
  const g = newGraph();
  const from = placeNode(g, 1, { x: 0, y: 0, w: 60, h: 100 });
  const to = placeNode(g, 2, { x: 260, y: 0, w: 60, h: 100 });
  const straight = connect(g, from, to);
  straight.targetArrowhead = TRIANGLE_ARROWHEAD;
  straight.points = testPoints(60, 50, 260, 50);

  const bent = connect(g, to, from);
  bent.targetArrowhead = TRIANGLE_ARROWHEAD;
  bent.points = testPoints(290, 0, 290, -12, 30, -12, 30, 0);
  return { g, straight, bent };
}

describe('straightenLabeledReciprocal', () => {
  it('moves a conflicting U-shaped reciprocal edge onto a parallel lane', () => {
    const { g, straight, bent } = reciprocalPairGraph();
    bent.targetArrowheadLabel = testLabel('end', 'INSIDE_MIDDLE_CENTER', 40, 24);

    straightenLabeledReciprocal(g, bent);

    expect(bent.points).toHaveLength(2);
    expect(bent.points[0]?.x).toBe(260);
    expect(bent.points[1]?.x).toBe(60);
    expect(bent.points[0]?.y).not.toBe(straight.points[0]?.y);
  });

  it('leaves a U-shaped reciprocal edge unchanged when no label overlaps a node', () => {
    const { g, bent } = reciprocalPairGraph();
    const original = bent.points;

    straightenLabeledReciprocal(g, bent);

    expect(bent.points).toBe(original);
  });
});

describe('refineLabeledLanes', () => {
  it('separates overlapping parallel labeled edges onto distinct lanes', () => {
    const g = newGraph();
    const from = placeNode(g, 1, { x: 0, y: 0, w: 60, h: 100 });
    const to = placeNode(g, 2, { x: 260, y: 0, w: 60, h: 100 });
    const e1 = connect(g, from, to);
    e1.points = testPoints(60, 48, 260, 48);
    e1.label = testLabel('first', 'INSIDE_MIDDLE_CENTER', 50, 20);
    const e2 = connect(g, from, to);
    e2.points = testPoints(60, 52, 260, 52);
    e2.label = testLabel('second', 'INSIDE_MIDDLE_CENTER', 50, 20);

    refineLabeledLanes(g);

    const y1 = e1.points[0]?.y as number;
    const y2 = e2.points[0]?.y as number;
    expect(Math.abs(y1 - y2)).toBeGreaterThanOrEqual(22);
  });
});
