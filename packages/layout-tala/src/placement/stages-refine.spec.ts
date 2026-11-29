// Mermaid's own code, under the MIT License: see the NOTICE file.

// Checks the refinement stage functions of stages.ts (from d2
// d2layouts/d2talalayout/internal/placement/stages.go, d2 411e9ce52) that are not pass-throughs
// to a function with tests of its own: `Normalize`, `ReservePortLengths` and `Align`. Go tests
// them only through the pipeline; the stage snapshots check them on TALA's cases
// (packages/conformance/src/tala/stages.spec.ts). These are the port's own cases.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { INSIDE_MIDDLE_CENTER } from '../label/edge-positions.ts';
import { edgeLabelTopLeft } from '../layoutgraph/edge-labels.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { placementAlign, placementNormalize, reservePortLengths } from './stages.ts';
import { PLACEMENT_PADDING } from './tuning.ts';

function placed(id: number, x: number, y: number, w = 10, h = 10): Node {
  const node = newNode(id, w, h);
  node.topLeft = newPoint(x, y);
  return node;
}

describe('placementNormalize', () => {
  it('moves the drawing so its top-left, routes and labels included, is the origin', () => {
    const g = newGraph();
    const a = placed(1, 1000, 1000);
    const b = placed(2, 1100, 1000);
    for (const n of [a, b]) addNewNodeToContainer(g, undefined, n);
    const e = connect(g, a, b);
    // A route above the nodes, at a fraction: floored.
    e.points = [newPoint(1005.5, 1005), newPoint(1005.5, 990.5), newPoint(1105, 990.5)];
    placementNormalize(g);
    expect(a.topLeft).toEqual({ x: 0, y: 10 });
    expect(b.topLeft).toEqual({ x: 100, y: 10 });
    expect(e.points.map((p) => [p.x, p.y])).toEqual([
      [5.5, 15],
      [5.5, 0.5],
      [105, 0.5],
    ]);
  });

  it('counts an edge label that reaches beyond the nodes', () => {
    const g = newGraph();
    const a = placed(1, 100, 100);
    const b = placed(2, 100, 300);
    for (const n of [a, b]) addNewNodeToContainer(g, undefined, n);
    const e = connect(g, a, b);
    e.points = [newPoint(105, 110), newPoint(105, 300)];
    e.labelPercentage = 0.5;
    e.label = {
      text: 'wide',
      position: INSIDE_MIDDLE_CENTER,
      width: 80,
      height: 20,
      positionFixed: false,
    };
    const labelTopLeft = edgeLabelTopLeft(e, INSIDE_MIDDLE_CENTER, 80, 20);
    const minX = Math.floor(labelTopLeft?.x as number);
    expect(minX).toBeLessThan(100);
    placementNormalize(g);
    expect(a.topLeft?.x).toBe(100 - minX);
  });

  it('takes back only the padding when a node is pinned', () => {
    const g = newGraph();
    const a = placed(1, 1200, 1300);
    a.fixedTopLeft = newPoint(200, 300);
    addNewNodeToContainer(g, undefined, a);
    placementNormalize(g);
    expect(a.topLeft).toEqual({ x: 1200 - PLACEMENT_PADDING, y: 1300 - PLACEMENT_PADDING });
  });
});

describe('reservePortLengths', () => {
  it('grows the side a rectangle leaves free to its port demand', () => {
    const g = newGraph();
    const tall = newNode(1, 50, 40);
    tall.desiredHeight = 40;
    const wide = newNode(2, 50, 40);
    wide.desiredWidth = 50;
    const both = newNode(3, 50, 40);
    both.desiredWidth = 50;
    both.desiredHeight = 40;
    for (const n of [tall, wide, both]) addNewNodeToContainer(g, undefined, n);
    reservePortLengths(
      g,
      new Map([
        [1, 90],
        [2, 70],
        [3, 99],
      ])
    );
    expect([tall.width, tall.height]).toEqual([90, 40]);
    expect([wide.width, wide.height]).toEqual([50, 70]);
    expect([both.width, both.height]).toEqual([50, 40]);
  });
});

describe('placementAlign', () => {
  it('lines up the ends of an edge that differ on both axes', () => {
    const g = newGraph();
    const a = placed(1, 0, 0, 40, 40);
    const b = placed(2, 200, 10, 40, 40);
    for (const n of [a, b]) addNewNodeToContainer(g, undefined, n);
    connect(g, a, b);
    placementAlign(newRunContext('Test'), g);
    expect(a.topLeft?.y).toBe(b.topLeft?.y);
    expect(g.cellSize).toBeGreaterThan(0);
  });
});
