// A track keeps the clearance the route search found (#1426): phase 3 of the orthogonal router
// spreads the segments of a shared pipe over parallel tracks, and once moved a leg 20 px into a
// box the search had routed around. The graph is the event modeling checkout model with
// `layout: swimlane`, reduced to the edge that showed it: ItemRemoved (`box6`) to CartTotals
// (`box7`) passed through RemoveItem (`box5`), the box above ItemRemoved in the same column.
// Sizes and ids are the adapter's; the ids decide the engine's tie-breaks.
import { describe, expect, it } from 'vitest';
import type { LayoutGraph, LayoutModel, Point } from '../../types.ts';
import { swimlaneInLayers } from '../index.ts';

const pad = { top: 15, right: 15, bottom: 15, left: 15 };
const lane = (id: string, width: number) => ({
  id,
  padding: pad,
  title: { width, height: 18.576 },
});
const box = (id: string, parent: string, width: number) => ({ id, parent, width, height: 100 });

const graph = (): LayoutGraph => ({
  direction: 'LR',
  groups: [
    lane('lane0', 78.4),
    lane('lane3', 79.904),
    lane('lane4', 91.824),
    lane('lane5', 94.384),
    lane('lane6', 94.992),
  ],
  nodes: [
    box('box2', 'lane6', 120.944),
    box('box4', 'lane0', 106.64),
    box('box5', 'lane3', 133.136),
    box('box6', 'lane6', 142.432),
    box('box7', 'lane3', 116.816),
    box('box9', 'lane4', 123.44),
    box('box11', 'lane5', 161.024),
  ],
  edges: [
    { id: 'relation6', source: 'box2', target: 'box7', minLen: 1 },
    { id: 'relation7', source: 'box6', target: 'box7', minLen: 1 },
  ],
  spacing: { node: 30, rank: 50, edge: 10 },
});

const LAYERS = { box2: 0, box4: 1, box5: 2, box6: 2, box7: 3, box9: 3, box11: 3 };

/** Whether the segment from `a` to `b` enters the inside of node `id` (1 px in). */
function enters(m: LayoutModel, id: string, a: Point, b: Point): boolean {
  const n = m.nodes.get(id)!;
  return (
    Math.max(a.x, b.x) > n.x - n.width / 2 + 1 &&
    Math.min(a.x, b.x) < n.x + n.width / 2 - 1 &&
    Math.max(a.y, b.y) > n.y - n.height / 2 + 1 &&
    Math.min(a.y, b.y) < n.y + n.height / 2 - 1
  );
}

describe('track clearance', () => {
  const model = swimlaneInLayers(graph(), LAYERS);

  it('stacks the source and the box above it in one column', () => {
    expect(model.nodes.get('box5')!.x).toBeCloseTo(model.nodes.get('box6')!.x, 0);
  });

  it('keeps every route out of every box but its own two', () => {
    for (const edge of graph().edges) {
      const points = model.edges.get(edge.id)!.points;
      for (const node of graph().nodes) {
        if (node.id === edge.source || node.id === edge.target) continue;
        for (let i = 1; i < points.length; i++)
          expect(
            enters(model, node.id, points[i - 1]!, points[i]!),
            `${edge.id} in ${node.id}`
          ).toBe(false);
      }
    }
  });

  it('keeps every route out of the inside of its own two boxes', () => {
    for (const edge of graph().edges) {
      const points = model.edges.get(edge.id)!.points;
      for (const id of [edge.source, edge.target])
        for (let i = 1; i < points.length; i++)
          expect(enters(model, id, points[i - 1]!, points[i]!), `${edge.id} in ${id}`).toBe(false);
    }
  });
});
