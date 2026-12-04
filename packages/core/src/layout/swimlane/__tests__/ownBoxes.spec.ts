// A route never runs through its own source or target (#1426): the crossing cleanup
// (`resolveRenderedOrthogonalCrossings`) once replaced the route of an edge between two nodes
// stacked in one column with a straight candidate that ran up through its target and came back
// into the target's far side. The graph is the event modeling fan-out fixture
// (`e2e/diagrams/eventmodeling/nightly-check/relations-clear-unrelated-boxes.mmd`): one event
// with six relations out, one of them to the node above it.
import { describe, expect, it } from 'vitest';
import type { LayoutGraph, LayoutModel, Point } from '../../types.ts';
import { swimlane } from '../index.ts';

// The ids decide the engine's tie-breaks, and these reproduce the fault: `b0` is the event,
// `b2` the node above it (the fixture's frame order), each edge `to-<target>`.
const LANES = [['b1', 'b5', 'b6'], ['b2', 'b3', 'b4'], ['b0']];
const TARGETS = ['b1', 'b2', 'b3', 'b4', 'b5', 'b6'];
const pad = { top: 15, right: 15, bottom: 15, left: 15 };

const fanOut = (): LayoutGraph => ({
  direction: 'LR',
  groups: LANES.map((_, k) => ({
    id: `lane${k}`,
    padding: pad,
    title: { width: 120, height: 17 },
  })),
  nodes: LANES.flatMap((ids, k) =>
    ids.map((id) => ({ id, width: 100, height: 100, parent: `lane${k}` }))
  ),
  edges: TARGETS.map((target) => ({ id: `to-${target}`, source: 'b0', target, minLen: 1 })),
  spacing: { node: 30, rank: 50, edge: 10 },
});

/** Whether the segment from `a` to `b` enters the inside of the node `id` (1 px in). */
function entersNode(m: LayoutModel, id: string, a: Point, b: Point): boolean {
  const n = m.nodes.get(id)!;
  const [left, right] = [n.x - n.width / 2 + 1, n.x + n.width / 2 - 1];
  const [top, bottom] = [n.y - n.height / 2 + 1, n.y + n.height / 2 - 1];
  return (
    Math.max(a.x, b.x) > left &&
    Math.min(a.x, b.x) < right &&
    Math.max(a.y, b.y) > top &&
    Math.min(a.y, b.y) < bottom
  );
}

describe('a route and its own two nodes', () => {
  const model = swimlane(fanOut());
  const edge = model.edges.get('to-b2')!;

  it('stacks the event and the node it points to in one column', () => {
    expect(model.nodes.get('b0')!.x).toBeCloseTo(model.nodes.get('b2')!.x, 6);
  });

  it('enters the node above from below, without running through it', () => {
    expect(edge.ports.target).toBe('bottom');
    for (let i = 1; i < edge.points.length; i++) {
      const [a, b] = [edge.points[i - 1]!, edge.points[i]!];
      expect(entersNode(model, 'b2', a, b)).toBe(false);
      expect(entersNode(model, 'b0', a, b)).toBe(false);
    }
  });

  it('keeps every edge out of the inside of its own two nodes', () => {
    for (const [id, e] of model.edges) {
      const ends = fanOut().edges.find((x) => x.id === id)!;
      for (let i = 1; i < e.points.length; i++) {
        const [a, b] = [e.points[i - 1]!, e.points[i]!];
        expect(entersNode(model, ends.source, a, b), `${id} through ${ends.source}`).toBe(false);
        expect(entersNode(model, ends.target, a, b), `${id} through ${ends.target}`).toBe(false);
      }
    }
  });
});
