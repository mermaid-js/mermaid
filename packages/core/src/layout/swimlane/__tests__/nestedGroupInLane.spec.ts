// Ported from v12 `swimlanes/__tests__/nestedGroupInLane.spec.ts` (c9b12739f), through the engine
// on a `LayoutGraph`.
import { describe, expect, it } from 'vitest';
import type { Dir, LayoutModelNode } from '../../types.ts';
import { validateLayout } from '../../validate.ts';
import { swimlaneLayout } from '../swimlane.ts';
import { layoutGraph } from './graphs.ts';

// Sales (L1) holds an Intake subgraph (G1: A, B) and C; Warehouse (L2) holds D, E.
const graphOf = (direction: Dir) =>
  layoutGraph({
    direction,
    lanes: { L1: ['C'], L2: ['D', 'E'] },
    nested: { G1: ['L1', ['A', 'B']] },
    edges: [
      ['A', 'B'],
      ['D', 'E'],
      ['B', 'C'],
      ['C', 'D'],
    ],
    size: { width: 100, height: 40 },
    spacing: { node: 50, rank: 50 },
    padding: 8,
    titles: true,
  });

const box = (b: LayoutModelNode) => ({
  left: b.x - b.width / 2,
  right: b.x + b.width / 2,
  top: b.y - b.height / 2,
  bottom: b.y + b.height / 2,
});

describe.each(['TB', 'BT', 'LR', 'RL'] as const)('%s: a subgraph nested in a lane', (direction) => {
  const graph = graphOf(direction);
  const model = swimlaneLayout(graph);

  it('is framed around the nodes it holds', () => {
    const group = box(model.groups.get('G1')!);
    for (const id of ['A', 'B']) {
      const member = box(model.nodes.get(id)!);
      expect(group.left).toBeLessThanOrEqual(member.left);
      expect(group.right).toBeGreaterThanOrEqual(member.right);
      expect(group.top).toBeLessThanOrEqual(member.top);
      expect(group.bottom).toBeGreaterThanOrEqual(member.bottom);
    }
  });

  it('sits inside the lane that holds it', () => {
    const group = box(model.groups.get('G1')!);
    const lane = box(model.groups.get('L1')!);
    expect(lane.left).toBeLessThanOrEqual(group.left);
    expect(lane.right).toBeGreaterThanOrEqual(group.right);
    expect(lane.top).toBeLessThanOrEqual(group.top);
    expect(lane.bottom).toBeGreaterThanOrEqual(group.bottom);
  });

  it('keeps its title room on top, above its members', () => {
    const group = box(model.groups.get('G1')!);
    const top = Math.min(...['A', 'B'].map((id) => box(model.nodes.get(id)!).top));
    const titleHeight = graph.groups.find((g) => g.id === 'G1')!.title!.height;
    expect(top - group.top).toBeCloseTo(8 + titleHeight + 8, 6);
    // Centred in its band: 8 of padding above the title and 8 between it and the members.
    expect(model.groups.get('G1')!.title.y).toBeCloseTo(group.top + 8 + titleHeight / 2, 6);
  });

  it('is a valid layout', () => {
    expect(validateLayout(graph, model)).toEqual([]);
  });
});

// A nested group's title, tight on the rank before it: G2 holds the last rank (the top one in
// BT), and O holds only I, a subgraph whose title opens at the same rank gap.
const tightGraphOf = (direction: Dir) => {
  const graph = layoutGraph({
    direction,
    lanes: { L1: ['A', 'D'], L2: ['F'] },
    nested: { O: ['L1', []], I: ['L1', ['B', 'C']], G2: ['L2', ['E']] },
    edges: [
      ['A', 'B'],
      ['B', 'C'],
      ['C', 'D'],
      ['D', 'F'],
      ['F', 'E'],
    ],
    size: { width: 100, height: 40 },
    spacing: { node: 50, rank: 20 },
    padding: 8,
    titles: true,
  });
  graph.groups.find((g) => g.id === 'I')!.parent = 'O';
  return graph;
};

describe.each(['TB', 'BT'] as const)('%s: nested titles on tight ranks', (direction) => {
  const graph = tightGraphOf(direction);
  const model = swimlaneLayout(graph);
  const titleBox = (id: string) => {
    const { x, y } = model.groups.get(id)!.title;
    const { width, height } = graph.groups.find((g) => g.id === id)!.title!;
    return {
      left: x - width / 2,
      right: x + width / 2,
      top: y - height / 2,
      bottom: y + height / 2,
    };
  };
  const overlaps = (a: ReturnType<typeof box>, b: ReturnType<typeof box>) =>
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

  it('keeps a group at the end rank clear of its lane title', () => {
    expect(overlaps(box(model.groups.get('G2')!), titleBox('L2'))).toBe(false);
  });

  it('keeps every nested title clear of the nodes and of the other titles', () => {
    for (const id of ['O', 'I', 'G2']) {
      for (const node of model.nodes.values())
        expect(overlaps(box(node), titleBox(id))).toBe(false);
      for (const other of ['O', 'I', 'G2', 'L1', 'L2'].filter((o) => o !== id))
        expect(overlaps(titleBox(id), titleBox(other))).toBe(false);
    }
  });

  it('is a valid layout', () => {
    expect(validateLayout(graph, model)).toEqual([]);
  });
});
