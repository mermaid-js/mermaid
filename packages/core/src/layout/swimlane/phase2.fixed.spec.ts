// Fixed layering (#1426 prototype): the caller's layers decide the columns, where the computed
// layering lets a node share its predecessor's column when the edge crosses lanes.
import { describe, expect, it } from 'vitest';
import type { LayoutGraph, LayoutModel } from '../types.ts';
import { validateLayout } from '../validate.ts';
import { swimlane, swimlaneInLayers } from './index.ts';
import { layoutGraph } from './__tests__/graphs.ts';

/** Three lanes, every edge between lanes, as an event model's relations mostly are. */
const frames = (): LayoutGraph =>
  layoutGraph({
    direction: 'LR',
    lanes: { UI: ['f1', 'f5'], State: ['f2', 'f4'], Events: ['f3'] },
    edges: [
      ['f1', 'f2'],
      ['f2', 'f3'],
      ['f3', 'f4'],
      ['f4', 'f5'],
    ],
    size: { width: 80, height: 40 },
    spacing: { node: 50, rank: 50 },
    padding: 8,
    titles: true,
  });

const LAYERS = { f1: 0, f2: 1, f3: 2, f4: 3, f5: 4 };

const xs = (m: LayoutModel): number[] =>
  ['f1', 'f2', 'f3', 'f4', 'f5'].map((id) => m.nodes.get(id)!.x);

describe('swimlaneInLayers', () => {
  it('puts each node in its own column, in the given order', () => {
    const x = xs(swimlaneInLayers(frames(), LAYERS));
    for (let i = 1; i < x.length; i++) expect(x[i]!).toBeGreaterThan(x[i - 1]!);
  });

  it('lays the graph out validly', () => {
    const graph = frames();
    expect(validateLayout(graph, swimlaneInLayers(graph, LAYERS))).toEqual([]);
  });

  it('places a node without a layer one past its predecessors', () => {
    const { f5: _, ...partial } = LAYERS;
    const x = xs(swimlaneInLayers(frames(), partial));
    expect(x[4]!).toBeGreaterThan(x[3]!);
  });

  it('differs from the computed layering, which shares columns across lanes', () => {
    const computed = xs(swimlane(frames()));
    expect(new Set(computed).size).toBeLessThan(5);
  });
});

describe('swimlane work accounting (D542)', () => {
  const graph = layoutGraph({ lanes: { L: ['a', 'b', 'c'] }, edges: [['a', 'c']] });
  const ranks = { a: 0, b: 1, c: 2 };
  it('charges self-loops even though they take no part in ranking', () => {
    const loop = layoutGraph({ lanes: { L: ['a'] }, edges: [['a', 'a']] });
    expect(() => swimlane(loop, { maxLayoutWork: 0 })).toThrow(
      expect.objectContaining({ limit: 'maxLayoutWork', found: 2 })
    );
  });

  it('counts the label node but excludes its two virtual edges', () => {
    const labelled = layoutGraph({
      lanes: { L: ['a', 'b'] },
      edges: [['a', 'b', { width: 20, height: 10 }]],
    });
    expect(() => swimlane(labelled, { maxLayoutWork: 3 })).toThrow(
      expect.objectContaining({ limit: 'maxLayoutWork', found: 4 })
    );
    expect(() => swimlane(labelled, { maxLayoutWork: 4 })).not.toThrow();
  });

  it('charges one dummy for each of six sweeps before expansion', () => {
    expect(() => swimlaneInLayers(graph, ranks, { maxLayoutWork: 9 })).toThrow(
      expect.objectContaining({ limit: 'maxLayoutWork', max: 9, found: 10 })
    );
  });

  it('accepts the exact budget and does not carry charges between calls', () => {
    const ctx = { maxLayoutWork: 10 };
    const expected = swimlaneInLayers(graph, ranks, { maxLayoutWork: Infinity });
    expect(swimlaneInLayers(graph, ranks, ctx)).toEqual(expected);
    expect(swimlaneInLayers(graph, ranks, ctx)).toEqual(expected);
  });
});
