// Mermaid's own code, under the MIT License: see the NOTICE file.

// Specs of this port's own for the overlap rules of d2 coordinator.go, the route helpers of
// route.go and the box intersections of lib/geo (d2 411e9ce52), which Go tests only through
// whole layouts; and of the label positions an edge's label may take (lib/label).
import { describe, expect, it } from 'vitest';
import { boxIntersections, intersectionPoint } from '../geo/intersections.ts';
import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import { newSegment } from '../geo/segment.ts';
import { isEdgePosition } from '../label/edge-positions.ts';
import { positionFromString } from '../label/position.ts';
import { newEdge } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { directedEdgesCanOverlap, edgeCanOverlapEdges } from './coordinator-edge-overlap.ts';
import { maxSideLength } from './coordinator-route-line.ts';
import { newOVGNode } from './ovg-node.ts';
import { canSwapEdgesGuarded, isEntireColinear } from './route.ts';
import type { Route } from './route.ts';

const node = (id: number, x = 0, y = 0, w = 10, h = 10): Node => {
  const n = newNode(id, w, h);
  n.topLeft = newPoint(x, y);
  return n;
};
const arrows = (e: Edge, source: string, target: string): Edge => {
  e.sourceArrowhead = source;
  e.targetArrowhead = target;
  return e;
};

describe('edgeCanOverlapEdges', () => {
  const [a, b, c, d] = [node(1), node(2), node(3), node(4)];

  it('lets undirected edges share when one node is an end of all', () => {
    expect(edgeCanOverlapEdges(newEdge(a, b), [newEdge(a, c)], undefined, undefined)).toBe(true);
    expect(edgeCanOverlapEdges(newEdge(a, b), [newEdge(c, d)], undefined, undefined)).toBe(false);
  });

  it('lets the edges of one cluster share without a shared node', () => {
    const cluster = new Map([[c, true]]);
    expect(edgeCanOverlapEdges(newEdge(a, b), [newEdge(c, d)], cluster, undefined)).toBe(true);
  });

  it('refuses different styles, arrowhead labels and mixed arrowheads', () => {
    const styled = newEdge(a, c);
    styled.style.stroke = 'red';
    expect(edgeCanOverlapEdges(newEdge(a, b), [styled], undefined, undefined)).toBe(false);
    const labelled = newEdge(a, c);
    labelled.targetArrowheadLabel = {
      text: 'x',
      position: 0,
      width: 1,
      height: 1,
      positionFixed: false,
    };
    expect(edgeCanOverlapEdges(newEdge(a, b), [labelled], undefined, undefined)).toBe(false);
    const both = arrows(newEdge(a, b), 'triangle', 'triangle');
    expect(edgeCanOverlapEdges(both, [newEdge(a, c)], undefined, undefined)).toBe(false);
    expect(
      edgeCanOverlapEdges(
        both,
        [arrows(newEdge(a, c), 'triangle', 'triangle')],
        undefined,
        undefined
      )
    ).toBe(true);
  });

  it('lets directed edges share a source or target with the same arrowheads', () => {
    const e = arrows(newEdge(a, b), '', 'triangle');
    expect(directedEdgesCanOverlap(e, [arrows(newEdge(a, c), '', 'triangle')])).toBe(true);
    expect(directedEdgesCanOverlap(e, [arrows(newEdge(c, d), '', 'triangle')])).toBe(false);
    expect(directedEdgesCanOverlap(e, [arrows(newEdge(a, c), '', 'diamond')])).toBe(false);
    expect(
      edgeCanOverlapEdges(e, [arrows(newEdge(c, b), '', 'triangle')], undefined, undefined)
    ).toBe(true);
  });
});

describe('route helpers', () => {
  it('maxSideLength is the facing side, or the longer at a corner', () => {
    const n = node(1, 0, 0, 30, 20);
    expect(maxSideLength(n, Orientation.Top)).toBe(30);
    expect(maxSideLength(n, Orientation.Left)).toBe(20);
    expect(maxSideLength(n, Orientation.TopLeft)).toBe(30);
  });

  const route = (from: Node, to: Node, points: [number, number][]): Route => {
    const ovgNodes = points.map(([x, y]) => newOVGNode(newPoint(x, y)));
    return {
      gEdge: newEdge(from, to),
      ovgNodes,
      fromPort: { ...(ovgNodes[1]?.point ?? newPoint(0, 0)) },
      toPort: { ...(ovgNodes.at(-2)?.point ?? newPoint(0, 0)) },
    };
  };

  it('isEntireColinear: the route between its ports lies within the segment', () => {
    const r = route(node(1), node(2), [
      [0, 0],
      [10, 0],
      [20, 0],
      [30, 0],
    ]);
    const at = (x: number, y: number) => newOVGNode(newPoint(x, y));
    expect(isEntireColinear(r, at(5, 0), at(25, 0))).toBe(true);
    expect(isEntireColinear(r, at(15, 0), at(25, 0))).toBe(false);
    expect(isEntireColinear(r, at(5, 1), at(25, 1))).toBe(false);
  });

  it('canSwapEdgesGuarded: parallel routes between the same nodes, ports used by no other', () => {
    const a = node(1, 0, 0);
    const b = node(2, 100, 0);
    const r1 = route(a, b, [
      [5, 5],
      [10, 3],
      [100, 3],
      [105, 5],
    ]);
    const r2 = route(a, b, [
      [5, 5],
      [10, 7],
      [100, 7],
      [105, 5],
    ]);
    expect(canSwapEdgesGuarded(r1, r2, [r1, r2], undefined)).toBe(true);
    const r3 = route(a, node(3, 0, 100), [
      [5, 5],
      [10, 3],
      [10, 100],
      [10, 105],
    ]);
    expect(canSwapEdgesGuarded(r1, r2, [r1, r2, r3], undefined)).toBe(false);
    const diagonal = route(a, node(4, 100, 100), [
      [5, 5],
      [10, 3],
      [100, 100],
      [105, 105],
    ]);
    expect(canSwapEdgesGuarded(diagonal, diagonal, [diagonal], undefined)).toBe(false);
  });
});

describe('box intersections', () => {
  it('finds where a segment crosses each side, rounded along it', () => {
    const box = { topLeft: newPoint(0, 0), width: 10, height: 10 };
    expect(boxIntersections(box, newSegment(newPoint(5, 5), newPoint(25, 5)))).toStrictEqual([
      newPoint(10, 5),
    ]);
    expect(boxIntersections(box, newSegment(newPoint(-5, 3), newPoint(15, 3)))).toStrictEqual([
      newPoint(10, 3),
      newPoint(0, 3),
    ]);
    expect(intersectionPoint(newPoint(0, 0), newPoint(1, 0), newPoint(0, 1), newPoint(1, 1))).toBe(
      undefined
    );
  });
});

describe('isEdgePosition', () => {
  it('holds the twelve positions an edge label may take', () => {
    expect(isEdgePosition(positionFromString('OUTSIDE_TOP_CENTER'))).toBe(true);
    expect(isEdgePosition(positionFromString('UNLOCKED_BOTTOM'))).toBe(true);
    expect(isEdgePosition(positionFromString('INSIDE_TOP_LEFT'))).toBe(false);
    expect(isEdgePosition(positionFromString('BORDER_TOP_CENTER'))).toBe(false);
  });
});
