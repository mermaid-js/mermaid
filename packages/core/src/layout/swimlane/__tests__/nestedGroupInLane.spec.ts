// Ported from v12 `swimlanes/__tests__/nestedGroupInLane.spec.ts` (c9b12739f), through the engine
// on a `LayoutGraph`.
import { describe, expect, it } from 'vitest';
import type { Dir, LayoutGraph, LayoutModel, LayoutModelNode } from '../../types.ts';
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
    // A little over the middle of its band: a third of the free 16 above it, the rest below.
    expect(model.groups.get('G1')!.title.y).toBeCloseTo(group.top + 16 / 3 + titleHeight / 2, 6);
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

/** How many route legs run through a nested title, and how many titles leave their group. */
const titleFaults = (graph: LayoutGraph, model: LayoutModel) => {
  const faults: string[] = [];
  for (const g of graph.groups.filter((o) => o.parent !== undefined)) {
    const group = model.groups.get(g.id)!;
    const title = box({ ...group.title, ...g.title! } as LayoutModelNode);
    const frame = box(group);
    if (title.left < frame.left || title.right > frame.right) faults.push(`${g.id} leaves its box`);
    for (const [id, { points }] of model.edges)
      for (const [i, b] of points.slice(1).entries()) {
        const a = points[i]!;
        const apart =
          Math.max(a.x, b.x) <= title.left ||
          Math.min(a.x, b.x) >= title.right ||
          Math.max(a.y, b.y) <= title.top ||
          Math.min(a.y, b.y) >= title.bottom;
        if (!apart) faults.push(`${id} crosses ${g.id}`);
      }
  }
  return faults;
};

// The diagrams of the review of mermaid-js/mermaid#9320: titles two levels deep, one of them
// longer than half its group, and a route back over the whole lane.
const reviewGraph = (direction: Dir, rank = 50, a = 100) => {
  const graph = layoutGraph({
    direction,
    lanes: { Sales: ['a'], Ops: ['d'] },
    nested: { Review: ['Sales', ['b']], Inner: ['Sales', ['c', 'e']], Pack: ['Ops', ['f']] },
    edges: [
      ['a', 'b', { width: 80, height: 21 }],
      ['b', 'c'],
      ['c', 'e'],
      ['e', 'd'],
      ['d', 'f'],
      ['f', 'a'],
    ],
    size: (id) => ({ width: id === 'a' ? a : 100, height: 40 }),
    spacing: { node: 50, rank },
    padding: 8,
    titles: true,
  });
  graph.groups.find((g) => g.id === 'Inner')!.parent = 'Review';
  graph.groups.find((g) => g.id === 'Review')!.title = { width: 230, height: 21 };
  return graph;
};

describe.each(['TB', 'BT', 'LR', 'RL'] as const)('%s: routes and nested titles', (direction) => {
  it.each([
    ['', 50, 100],
    [' on tight ranks', 20, 100],
    [' under a node wider than the group', 50, 300],
  ])('keeps every route off the titles%s', (_name, rank, width) => {
    const graph = reviewGraph(direction, rank, width);
    const model = swimlaneLayout(graph);
    expect(titleFaults(graph, model)).toEqual([]);
    expect(validateLayout(graph, model)).toEqual([]);
  });

  it('starts a title at the members, where nothing is in its way', () => {
    const graph = graphOf(direction);
    const model = swimlaneLayout(graph);
    const { width } = graph.groups.find((g) => g.id === 'G1')!.title!;
    const left = model.groups.get('G1')!.title.x - width / 2;
    expect(left).toBeCloseTo(box(model.groups.get('G1')!).left + 8, 6);
  });
});

it.each(['TB', 'BT'] as const)('%s: an edge label into a group leaves its title room', (dir) => {
  const graph = layoutGraph({
    direction: dir,
    lanes: { L1: ['A'] },
    nested: { G1: ['L1', ['B']] },
    edges: [['A', 'B', { width: 60, height: 21 }]],
    size: { width: 100, height: 40 },
    spacing: { node: 50, rank: 20 },
    padding: 8,
    titles: true,
  });
  expect(validateLayout(graph, swimlaneLayout(graph))).toEqual([]);
});

it.each(['LR', 'RL'] as const)('%s: a title clears a node in its rank and lane', (direction) => {
  const graph = layoutGraph({
    direction,
    lanes: { L1: ['A'] },
    nested: { G1: ['L1', ['B']] },
    size: { width: 40, height: 40 },
    spacing: { node: 20, rank: 50 },
    padding: 8,
    titles: true,
  });
  const tuning = { ignoreCrossLaneEdges: false, optimizeRanksByCrossings: false };
  expect(validateLayout(graph, swimlaneLayout(graph, tuning))).toEqual([]);
});

it.each(['LR', 'RL'] as const)('%s: stacked titles do not reach the next lane', (direction) => {
  const graph = layoutGraph({
    direction,
    lanes: { L0: ['X'], L1: [] },
    nested: { G1: ['L1', []], G2: ['G1', []], G3: ['G2', ['B']] },
    edges: [['X', 'B']],
    size: { width: 40, height: 40 },
    spacing: { node: 10, rank: 50 },
    padding: 20,
    titles: true,
  });
  expect(validateLayout(graph, swimlaneLayout(graph))).toEqual([]);
});
