// Self-loops (v13, `selfLoops.ts`, #595, #1546): v12's router skips them, so each gets a
// right-angled loop off a free side of its node after post-processing. Both labelled and
// unlabelled loops avoid faces used by other edges, keep labels and routes inside their lane
// (widening the lane on the loop's side without leaving an empty band on the other), and stand
// off far enough to clear arrowheads and rounded corners.
import { describe, expect, it } from 'vitest';
import type { Dir, LayoutGraph, LayoutModelEdge, Point, RoutePoint } from '../../types.ts';
import { validateLayout } from '../../validate.ts';
import { swimlaneLayout } from '../swimlane.ts';
import { layoutGraph } from './graphs.ts';
import { swimlaneGateIssues } from './ddltGates.ts';
import { internalData } from './internalData.ts';
import { routeSelfLoops } from '../selfLoops.ts';

const LABEL = { width: 30, height: 16 };
const PAD = { top: 20, right: 20, bottom: 20, left: 20 };

const graphOf = (direction: Dir, label: boolean) =>
  layoutGraph({
    direction,
    lanes: { s1: ['A', 'B'] },
    edges: [label ? ['A', 'A', LABEL] : ['A', 'A'], ['A', 'B']],
    size: { width: 60, height: 40 },
  });

const SPACING = { node: 50, rank: 50, edge: 20 };

const edge = (
  id: string,
  source: string,
  target: string,
  label?: { width: number; height: number }
) => ({ id, source, target, minLen: 1, ...(label ? { label } : {}) });

/** Reproducer from #1546: labelled and unlabelled self-loops beside cross-lane exits. */
const issue1546Graph = (direction: Dir): LayoutGraph => ({
  direction,
  spacing: SPACING,
  diagramPadding: 8,
  groups: [
    { id: 'Loop', padding: PAD, title: { width: 70, height: 21 } },
    { id: 'Next', padding: PAD, title: { width: 35, height: 21 } },
  ],
  nodes: [
    { id: 'a', width: 98, height: 54, parent: 'Loop' },
    { id: 'b', width: 86, height: 54, parent: 'Loop' },
    { id: 'c', width: 69, height: 54, parent: 'Next' },
  ],
  edges: [
    edge('e0', 'a', 'a', { width: 42, height: 24 }),
    edge('e1', 'b', 'b'),
    edge('e2', 'a', 'c'),
    edge('e3', 'b', 'c'),
  ],
});

/** Whether `p` lies on one of the route's segments. */
function onRoute(e: LayoutModelEdge, p: Point): boolean {
  return e.points.slice(1).some((b, i) => {
    const a = e.points[i]!;
    const within = (v: number, s: number, t: number) =>
      v >= Math.min(s, t) - 1e-6 && v <= Math.max(s, t) + 1e-6;
    return within(p.x, a.x, b.x) && within(p.y, a.y, b.y);
  });
}

/** Standoff of a 4-point loop from the node border. */
function standoffOf(loop: LayoutModelEdge): number {
  const [p0, p1] = loop.points as [RoutePoint, RoutePoint];
  return Math.hypot(p1.x - p0.x, p1.y - p0.y);
}

describe.each(['TB', 'BT', 'LR', 'RL'] as const)('%s', (direction) => {
  it('routes a labelled self-loop through its label, off a free face across the flow', () => {
    const graph = graphOf(direction, true);
    const model = swimlaneLayout(graph);
    const loop = model.edges.get('e0')!;
    const a = model.nodes.get('A')!;
    expect(loop.points).toHaveLength(4);
    expect(loop.ports.source).toBe(loop.ports.target);
    expect(onRoute(loop, loop.label!)).toBe(true);
    const [p0, p1, p2, p3] = loop.points as [RoutePoint, RoutePoint, RoutePoint, RoutePoint];
    expect([p0, p3].every((p) => Math.abs(p.x - a.x) <= a.width / 2 + 1e-6)).toBe(true);
    expect([p0, p3].every((p) => Math.abs(p.y - a.y) <= a.height / 2 + 1e-6)).toBe(true);
    expect(onRoute({ ...loop, points: [p1, p2] }, loop.label!)).toBe(true);
    expect(standoffOf(loop)).toBeGreaterThanOrEqual(26);
    expect(validateLayout(graph, model)).toEqual([]);
    expect(swimlaneGateIssues(graph, model)).toEqual([]);
  });

  it('loops an unlabelled self-loop off a free face across the flow with room for its arrowhead', () => {
    const graph = graphOf(direction, false);
    const model = swimlaneLayout(graph);
    const loop = model.edges.get('e0')!;
    const a = model.nodes.get('A')!;
    const side = direction === 'TB' || direction === 'BT' ? 'right' : 'bottom';
    expect(loop.ports).toEqual({ source: side, target: side });
    if (side === 'right') expect(loop.points[0]!.x).toBeCloseTo(a.x + a.width / 2);
    else expect(loop.points[0]!.y).toBeCloseTo(a.y + a.height / 2);
    expect(standoffOf(loop)).toBeGreaterThanOrEqual(26);
    expect(validateLayout(graph, model)).toEqual([]);
    expect(swimlaneGateIssues(graph, model)).toEqual([]);
  });

  it('keeps #1546 labelled and unlabelled loops off busy cross-lane faces and inside their lane', () => {
    const graph = issue1546Graph(direction);
    const model = swimlaneLayout(graph);
    const labelled = model.edges.get('e0')!;
    const unlabelled = model.edges.get('e1')!;
    const aToC = model.edges.get('e2')!;
    const bToC = model.edges.get('e3')!;
    const loopLane = model.groups.get('Loop')!;

    // Neither loop leaves the face taken by the cross-lane edge.
    expect(labelled.ports.source).not.toBe(aToC.ports.source);
    expect(unlabelled.ports.source).not.toBe(bToC.ports.source);
    // The unlabelled loop stands off cleanly rather than being a tiny hook.
    expect(standoffOf(unlabelled)).toBeGreaterThanOrEqual(26);
    // The labelled loop's tag sits strictly inside the Loop lane, with margin from the border.
    const l = labelled.label!;
    expect(l.x - 21).toBeGreaterThanOrEqual(loopLane.x - loopLane.width / 2 + 9.5);
    expect(l.x + 21).toBeLessThanOrEqual(loopLane.x + loopLane.width / 2 - 9.5);
    expect(l.y - 12).toBeGreaterThanOrEqual(loopLane.y - loopLane.height / 2 + 9.5);
    expect(l.y + 12).toBeLessThanOrEqual(loopLane.y + loopLane.height / 2 - 9.5);
    expect(onRoute(labelled, l)).toBe(true);

    expect(validateLayout(graph, model)).toEqual([]);
    expect(swimlaneGateIssues(graph, model)).toEqual([]);
  });

  it('widens an interior lane on the loop side so a labelled loop stays off both lane dividers', () => {
    const graph: LayoutGraph = {
      direction,
      spacing: SPACING,
      diagramPadding: 8,
      groups: [
        { id: 'First', padding: PAD, title: { width: 50, height: 21 } },
        { id: 'Loop', padding: PAD, title: { width: 70, height: 21 } },
        { id: 'Next', padding: PAD, title: { width: 50, height: 21 } },
      ],
      nodes: [
        { id: 'x', width: 80, height: 54, parent: 'First' },
        { id: 'a', width: 98, height: 54, parent: 'Loop' },
        { id: 'b', width: 86, height: 54, parent: 'Loop' },
        { id: 'c', width: 69, height: 54, parent: 'Next' },
      ],
      edges: [
        edge('e0', 'a', 'a', { width: 42, height: 24 }),
        edge('e1', 'b', 'b'),
        edge('e2', 'a', 'c'),
        edge('e3', 'b', 'c'),
      ],
    };
    const model = swimlaneLayout(graph);
    const loopLane = model.groups.get('Loop')!;
    const l = model.edges.get('e0')!.label!;
    expect(l.x - 21).toBeGreaterThanOrEqual(loopLane.x - loopLane.width / 2 + 9.5);
    expect(l.x + 21).toBeLessThanOrEqual(loopLane.x + loopLane.width / 2 - 9.5);
    expect(l.y - 12).toBeGreaterThanOrEqual(loopLane.y - loopLane.height / 2 + 9.5);
    expect(l.y + 12).toBeLessThanOrEqual(loopLane.y + loopLane.height / 2 - 9.5);
    expect(validateLayout(graph, model)).toEqual([]);
    expect(swimlaneGateIssues(graph, model)).toEqual([]);
  });

  it('uses an along-flow face when both cross-flow faces are taken', () => {
    const graph: LayoutGraph = {
      direction,
      spacing: SPACING,
      diagramPadding: 8,
      groups: [
        { id: 'First', padding: PAD, title: { width: 50, height: 21 } },
        { id: 'Mid', padding: PAD, title: { width: 50, height: 21 } },
        { id: 'Next', padding: PAD, title: { width: 50, height: 21 } },
      ],
      nodes: [
        { id: 'x', width: 80, height: 54, parent: 'First' },
        { id: 'a', width: 98, height: 54, parent: 'Mid' },
        { id: 'c', width: 69, height: 54, parent: 'Next' },
      ],
      edges: [
        edge('e0', 'x', 'a'),
        edge('e1', 'a', 'c'),
        edge('e2', 'a', 'a', { width: 42, height: 24 }),
      ],
    };
    const model = swimlaneLayout(graph);
    const loop = model.edges.get('e2')!;
    const cross = direction === 'TB' || direction === 'BT' ? ['left', 'right'] : ['top', 'bottom'];
    expect(cross).not.toContain(loop.ports.source);
    expect(validateLayout(graph, model)).toEqual([]);
    expect(swimlaneGateIssues(graph, model)).toEqual([]);
  });

  it('routes multiple self-loops on one node without overlapping', () => {
    const graph: LayoutGraph = {
      direction,
      spacing: SPACING,
      diagramPadding: 8,
      groups: [
        { id: 'Loop', padding: PAD, title: { width: 70, height: 21 } },
        { id: 'Next', padding: PAD, title: { width: 50, height: 21 } },
      ],
      nodes: [
        { id: 'a', width: 98, height: 54, parent: 'Loop' },
        { id: 'c', width: 69, height: 54, parent: 'Next' },
      ],
      edges: [
        edge('e0', 'a', 'a', { width: 42, height: 24 }),
        edge('e1', 'a', 'a'),
        edge('e2', 'a', 'a', { width: 50, height: 24 }),
        edge('e3', 'a', 'c'),
      ],
    };
    const model = swimlaneLayout(graph);
    expect(validateLayout(graph, model)).toEqual([]);
    expect(swimlaneGateIssues(graph, model)).toEqual([]);
  });

  it('grows a nested subgraph inside a lane to contain its self-loop and label', () => {
    const graph: LayoutGraph = {
      direction,
      spacing: SPACING,
      diagramPadding: 8,
      groups: [
        { id: 'Loop', padding: PAD, title: { width: 70, height: 21 } },
        { id: 'Inner', parent: 'Loop', padding: PAD, title: { width: 50, height: 21 } },
        { id: 'Next', padding: PAD, title: { width: 50, height: 21 } },
      ],
      nodes: [
        { id: 'a', width: 98, height: 54, parent: 'Inner' },
        { id: 'c', width: 69, height: 54, parent: 'Next' },
      ],
      edges: [edge('e0', 'a', 'a', { width: 42, height: 24 }), edge('e1', 'a', 'c')],
    };
    const model = swimlaneLayout(graph);
    const inner = model.groups.get('Inner')!;
    const l = model.edges.get('e0')!.label!;
    expect(l.x - 21).toBeGreaterThanOrEqual(inner.x - inner.width / 2);
    expect(l.x + 21).toBeLessThanOrEqual(inner.x + inner.width / 2);
    expect(l.y - 12).toBeGreaterThanOrEqual(inner.y - inner.height / 2);
    expect(l.y + 12).toBeLessThanOrEqual(inner.y + inner.height / 2);
    expect(validateLayout(graph, model)).toEqual([]);
    expect(swimlaneGateIssues(graph, model)).toEqual([]);
  });
});

describe('a self-loop beside busy faces', () => {
  it('leaves the face another edge ends on for the opposite one', () => {
    const data = internalData(
      [
        { id: 'A', x: 0, y: 0, width: 60, height: 40 },
        { id: 'C', x: 200, y: 0, width: 60, height: 40 },
      ],
      [
        { id: 'loop', start: 'A', end: 'A' },
        {
          id: 'out',
          start: 'A',
          end: 'C',
          points: [
            { x: 30, y: 0 },
            { x: 170, y: 0 },
          ],
        },
      ]
    );
    routeSelfLoops(data);
    expect(data.edges[0]!.points!.every((p) => p.x <= -30)).toBe(true);
  });

  it('moves a labelled self-loop off a blocked face onto a free opposite face', () => {
    const data = internalData(
      [
        { id: 'A', x: 0, y: 0, width: 60, height: 40 },
        { id: 'L', isEdgeLabel: true, width: 30, height: 16 },
        { id: 'X', x: 80, y: 0, width: 30, height: 30 },
      ],
      [{ id: 'loop', start: 'A', end: 'A', labelNodeId: 'L' }]
    );
    routeSelfLoops(data);
    const label = data.nodes[1]!;
    const pts = data.edges[0]!.points!;
    expect(pts.every((p) => p.x <= -30)).toBe(true);
    expect(label.x).toBeLessThan(-30);
    expect(label.y).toBe(0);
  });

  it('pushes a labelled self-loop past a parallel bypass rail when no edge-free face exists', () => {
    const data = internalData(
      [
        { id: 'A', x: 0, y: 0, width: 60, height: 40 },
        { id: 'L', isEdgeLabel: true, width: 40, height: 16 },
        { id: 'Top', x: 0, y: -60, width: 60, height: 20 },
        { id: 'Bot', x: 0, y: 60, width: 60, height: 20 },
      ],
      [
        { id: 'loop', start: 'A', end: 'A', labelNodeId: 'L' },
        {
          id: 'rightOut',
          start: 'A',
          end: 'Bot',
          points: [
            { x: 30, y: 0 },
            { x: 60, y: 0 },
            { x: 60, y: 60 },
            { x: 30, y: 60 },
          ],
        },
        {
          id: 'topIn',
          start: 'Top',
          end: 'A',
          points: [
            { x: 0, y: -50 },
            { x: 0, y: -20 },
          ],
        },
        {
          id: 'botOut',
          start: 'A',
          end: 'Bot',
          points: [
            { x: 0, y: 20 },
            { x: 0, y: 50 },
          ],
        },
        {
          id: 'rail',
          start: 'Top',
          end: 'Bot',
          points: [
            { x: -30, y: -60 },
            { x: -50, y: -60 },
            { x: -50, y: 60 },
            { x: -30, y: 60 },
          ],
        },
      ]
    );
    routeSelfLoops(data);
    const label = data.nodes[1]!;
    // Label right edge stays clear of the bypass rail at x = -50.
    expect(label.x! + label.width! / 2).toBeLessThanOrEqual(-50 - 3);
  });
});
