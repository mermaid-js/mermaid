import type { LayoutEdge, LayoutModel } from '@mermaid-js/core/layout';
import { describe, expect, it } from 'vitest';
import { alignRanks } from './align.ts';

/**
 * `alignRanks` on hand-made models (#1539 review): a rank is a depth along the edges, not a
 * shared centre, so boxes of one rank align even when the engine did not centre them on one line.
 */
const node = (x: number, y: number, width: number, height = 40) => ({ x, y, width, height });
const edge = (id: string, source: string, target: string): LayoutEdge =>
  ({ id, source, target }) as LayoutEdge;

function model(nodes: Record<string, ReturnType<typeof node>>, routes: Record<string, number[][]>) {
  return {
    direction: 'LR',
    width: 400,
    height: 200,
    nodes: new Map(Object.entries(nodes)),
    edges: new Map(
      Object.entries(routes).map(([id, pts]) => [id, { points: pts.map(([x, y]) => ({ x, y })) }])
    ),
  } as unknown as LayoutModel;
}

describe('alignRanks', () => {
  it('aligns the boxes of one depth whose centres differ, and their route ends', () => {
    // Leaves `a` (80 wide, centre 250) and `b` (120 wide, centre 280): left sides at 210 and 220.
    const m = model(
      { r: node(50, 100, 100), a: node(250, 50, 80), b: node(280, 150, 120) },
      {
        e1: [
          [100, 100],
          [160, 100],
          [160, 50],
          [210, 50],
        ],
        e2: [
          [100, 100],
          [160, 100],
          [160, 150],
          [220, 150],
        ],
      }
    );
    const out = alignRanks(m, [edge('e1', 'r', 'a'), edge('e2', 'r', 'b')]);
    const left = (id: string) => out.nodes.get(id)!.x - out.nodes.get(id)!.width / 2;
    expect([left('a'), left('b')]).toEqual([210, 210]);
    expect(out.edges.get('e2')!.points.at(-1)).toEqual({ x: 210, y: 150 });
    expect(out.edges.get('e1')!.points).toEqual(m.edges.get('e1')!.points);
  });

  it('moves nothing when the ranks overlap along the rank axis, as another engine may place them', () => {
    const m = model({ r: node(100, 100, 100), a: node(120, 200, 80), b: node(300, 50, 80) }, {});
    const out = alignRanks(m, [edge('e1', 'r', 'a'), edge('e2', 'r', 'b')]);
    expect(out).toBe(m);
  });

  it('ignores back edges and self-loops when computing rank depths, and shifts self-loops with their box', () => {
    const m = model(
      { r: node(50, 100, 100), a: node(260, 100, 80), b: node(290, 200, 120) },
      {
        e1: [
          [100, 100],
          [220, 100],
        ],
        e2: [
          [100, 100],
          [230, 200],
        ],
        back: [
          [230, 220],
          [100, 120],
        ],
        self: [
          [350, 200],
          [364, 200],
          [364, 250],
          [220, 250],
        ],
      }
    );
    const out = alignRanks(m, [
      edge('e1', 'r', 'a'),
      edge('e2', 'r', 'b'),
      edge('back', 'b', 'r'),
      edge('self', 'b', 'b'),
    ]);
    // Rank 0 (`r`) stays at x=50; rank 1 (`a` left=220, `b` left=230) aligns to 220.
    expect(out.nodes.get('r')!.x).toBe(50);
    expect(out.nodes.get('b')!.x).toBe(280);
    // Self-loop shifts with `b` (-10 in x).
    expect(out.edges.get('self')!.points).toEqual([
      { x: 340, y: 200 },
      { x: 354, y: 200 },
      { x: 354, y: 250 },
      { x: 210, y: 250 },
    ]);
  });
});
