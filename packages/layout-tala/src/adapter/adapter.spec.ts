// Mermaid's own code, under the MIT License: see the NOTICE file.

// #1466: the adapter boundary. One pass in, one clone and one run for each seed, one pass
// out; ids, sizes, groups and labels survive; nothing is serialized on the way.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { validateLayout } from '@mermaid-js/core/layout';
import type { LayoutGraph } from '@mermaid-js/core/layout';
import { layout } from '../engine/layout.ts';
import type { PipelineStage } from '../engine/pipeline.ts';
import { DEFAULT_PIPELINE_STAGES } from '../engine/stages.ts';
import { Orientation } from '../geo/orientation.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { layoutWithTala } from './engine.ts';
import { toTala } from './in.ts';
import { toModel } from './out.ts';

const SPACING = { node: 50, rank: 50, edge: 10 };
const PAD = { top: 30, right: 10, bottom: 10, left: 10 };

/** Two groups, one inside the other, labels at the middle and at both ends, a self-loop. */
const graph = (): LayoutGraph => ({
  direction: 'LR',
  spacing: SPACING,
  diagramPadding: 8,
  nodes: [
    { id: 'start', width: 80.4, height: 40, shape: 'stadium' },
    { id: 'choice', width: 90, height: 90.2, shape: 'diamond', parent: 'inner' },
    { id: 'done', width: 60, height: 40, parent: 'outer' },
    { id: 'odd', width: 50, height: 30, shape: 'no-such-shape' },
  ],
  groups: [
    { id: 'outer', padding: PAD, title: { width: 70.5, height: 18 } },
    { id: 'inner', parent: 'outer', padding: PAD, direction: 'BT' },
  ],
  edges: [
    { id: 'e1', source: 'start', target: 'choice', minLen: 1, label: { width: 30, height: 14.2 } },
    {
      id: 'e2',
      source: 'choice',
      target: 'done',
      minLen: 1,
      startLabel: { width: 10, height: 12 },
      endLabel: { width: 14, height: 12 },
    },
    { id: 'e3', source: 'done', target: 'done', minLen: 1 },
    { id: 'e4', source: 'odd', target: 'start', minLen: 1, heads: { source: true, target: false } },
    {
      id: 'e5',
      source: 'odd',
      target: 'outer',
      minLen: 1,
      heads: { source: false, target: false },
    },
  ],
});

afterEach(() => vi.restoreAllMocks());

describe('the in pass', () => {
  const { graph: tala } = toTala(graph());
  const node = (id: number) => tala.nodes.find((n) => n.id === id);

  it('gives nodes, groups and edges dense integer ids', () => {
    expect(tala.nodes.map((n) => n.id)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(tala.edges.map((e) => e.id)).toEqual([1, 2, 3, 4, 5]);
    expect(tala.nodes.map((n) => n.d2Id)).toEqual([
      'start',
      'choice',
      'done',
      'odd',
      'outer',
      'inner',
    ]);
  });

  it('keeps measured sizes, as whole numbers', () => {
    expect(tala.nodes.slice(0, 4).map((n) => [n.width, n.height])).toEqual([
      [81, 40],
      [90, 91],
      [60, 40],
      [50, 30],
    ]);
  });

  it('maps shapes to TALA shapes, a rectangle for one it does not know', () => {
    expect(tala.nodes.slice(0, 4).map((n) => n.shape.type)).toEqual([
      'Oval',
      'Diamond',
      'Square',
      'Square',
    ]);
  });

  it('makes groups containers, with their title as the label', () => {
    const [outer, inner] = [node(5), node(6)];
    expect(outer?.isContainer).toBe(true);
    expect(outer?.label).toMatchObject({ width: 71, height: 18 });
    expect(inner?.label).toBeUndefined();
    expect(inner?.container).toBe(outer);
    expect(node(2)?.container).toBe(inner);
    expect(node(3)?.container).toBe(outer);
    expect(tala.containers.get(undefined)?.map((n) => n.id)).toEqual([1, 4, 5]);
    expect(tala.containers.get(outer)?.map((n) => n.id)).toEqual([3, 6]);
  });

  it('maps the directions of the graph and of a group', () => {
    expect(tala.directions.get(undefined)).toBe(Orientation.Right);
    expect(tala.directions.get(node(6))).toBe(Orientation.Top);
    expect(tala.directions.has(node(5))).toBe(false);
  });

  it('gives edges their label sizes, arrowheads and the room their labels need', () => {
    const [e1, e2, e3] = tala.edges;
    expect(e1?.label).toMatchObject({ width: 30, height: 15 });
    expect([e1?.minWidth, e1?.minHeight]).toEqual([40, 25]);
    expect([e1?.sourceArrowhead, e1?.targetArrowhead]).toEqual(['none', 'triangle']);
    expect(e2?.sourceArrowheadLabel).toMatchObject({ width: 10, height: 12 });
    expect(e2?.targetArrowheadLabel).toMatchObject({ width: 14, height: 12 });
    // 2 * PADDING, and each end label's larger side with one PADDING.
    expect([e2?.minWidth, e2?.minHeight]).toEqual([10 + 17 + 19, 10 + 17 + 19]);
    expect(e3?.from).toBe(e3?.to);
    expect(e3?.from.edges.filter((e) => e === e3)).toHaveLength(1);
  });

  it('turns an edge with its arrow at the source only round, as D2 does', () => {
    const [, , , e4, e5] = tala.edges;
    expect([e4?.from.d2Id, e4?.to.d2Id, e4?.reversedForLayout]).toEqual(['start', 'odd', true]);
    expect([e4?.sourceArrowhead, e4?.targetArrowhead]).toEqual(['none', 'triangle']);
    expect([e5?.sourceArrowhead, e5?.targetArrowhead, e5?.to.d2Id]).toEqual([
      'none',
      'none',
      'outer',
    ]);
  });

  it('pins a node by the whole corner the author wrote (D784)', () => {
    // 40.1 and 80.4 are measured sizes: corner -> centre -> corner is not exact in floats, so
    // 120 came back as 120.00000000000001 before `pinCorner`.
    for (const [x, y] of [
      [60, 120],
      [-7, 110],
      [0, 0],
    ] as const) {
      const pinned = graph();
      const size = { width: 80.4, height: 40.1 };
      pinned.nodes[0] = {
        ...pinned.nodes[0],
        id: 'start',
        ...size,
        pin: { x: x + size.width / 2, y: y + size.height / 2 },
      };
      expect(toTala(pinned).graph.nodes[0]?.fixedTopLeft).toEqual({ x, y });
    }
  });

  it.each([
    [
      'an edge to nothing',
      (g: LayoutGraph) => g.edges.push({ id: 'x', source: 'odd', target: 'gone', minLen: 1 }),
    ],
    [
      'a group inside itself',
      (g: LayoutGraph) => void ((g.groups[0] as { parent?: string }).parent = 'inner'),
    ],
    [
      'a node in no group',
      (g: LayoutGraph) => void ((g.nodes[0] as { parent?: string }).parent = 'gone'),
    ],
  ])('refuses %s', (_name, breakIt) => {
    const broken = graph();
    breakIt(broken);
    expect(() => toTala(broken)).toThrow(/gone|inside itself/);
  });
});

describe('the out pass', () => {
  const source = graph();
  const model = layoutWithTala(source, [1, 2, 3]);

  it("gives back every id in the graph's order, and each node the box TALA placed", () => {
    expect([...model.nodes.keys()]).toEqual(['start', 'choice', 'done', 'odd']);
    expect([...model.groups.keys()]).toEqual(source.groups.map((g) => g.id));
    expect([...model.edges.keys()]).toEqual(['e1', 'e2', 'e3', 'e4', 'e5']);
    for (const n of source.nodes) {
      // TALA's sizes are whole numbers, and it may grow a node for its ports: never smaller
      // than what was measured.
      const box = model.nodes.get(n.id);
      if (box === undefined) throw new Error(`${n.id} is placed`);
      expect(Number.isInteger(box.width) && Number.isInteger(box.height)).toBe(true);
      expect(box.width).toBeGreaterThanOrEqual(n.width);
      expect(box.height).toBeGreaterThanOrEqual(n.height);
    }
    expect(model.direction).toBe('LR');
  });

  it('reports the box TALA grew for a node with more ports than its side holds', () => {
    // Three edges to one peer and a self-loop: TALA makes the sides long enough for them, and
    // the routes end on that box.
    const edge = (id: string, from: string, to: string): LayoutGraph['edges'][number] => ({
      id,
      source: from,
      target: to,
      minLen: 1,
    });
    const crowded: LayoutGraph = {
      direction: 'LR',
      spacing: SPACING,
      nodes: [
        { id: 'a', width: 152, height: 41 },
        { id: 'b', width: 152, height: 41 },
      ],
      groups: [],
      edges: [edge('1', 'a', 'b'), edge('2', 'a', 'b'), edge('3', 'b', 'a'), edge('4', 'a', 'a')],
    };
    const grown = layoutWithTala(crowded, [1, 2, 3]);
    expect(grown.nodes.get('a')?.height).toBeGreaterThan(41);
    expect(validateLayout(crowded, grown)).toEqual([]);
  });

  it('gives every label a place', () => {
    expect(model.edges.get('e1')?.label).toBeDefined();
    expect(model.edges.get('e2')?.startLabel).toBeDefined();
    expect(model.edges.get('e2')?.endLabel).toBeDefined();
    expect(model.edges.get('e3')?.label).toBeUndefined();
    expect(model.groups.get('outer')?.title).toBeDefined();
  });

  it('gives a reversed edge back in the direction it was written in', () => {
    const points = model.edges.get('e4')?.points ?? [];
    const odd = model.nodes.get('odd');
    const start = model.nodes.get('start');
    const near = (p: { x: number; y: number } | undefined, n: typeof odd): boolean =>
      p !== undefined &&
      n !== undefined &&
      Math.abs(p.x - n.x) <= n.width / 2 + 1 &&
      Math.abs(p.y - n.y) <= n.height / 2 + 1;
    expect(near(points[0], odd)).toBe(true);
    expect(near(points.at(-1), start)).toBe(true);
  });

  it('is a valid layout inside the drawing, with the diagram padding around it', () => {
    expect(validateLayout(source, model)).toEqual([]);
    const lefts = [...model.nodes.values(), ...model.groups.values()].map((b) => b.x - b.width / 2);
    expect(Math.min(...lefts)).toBeGreaterThanOrEqual(8);
  });

  it('reads an empty graph back as an empty model', () => {
    const empty: LayoutGraph = {
      direction: 'TB',
      spacing: SPACING,
      nodes: [],
      groups: [],
      edges: [],
    };
    expect(layoutWithTala(empty, [1])).toMatchObject({ width: 0, height: 0 });
  });
});

describe('pins', () => {
  const pinned = (): LayoutGraph => ({
    direction: 'TB',
    spacing: SPACING,
    nodes: [
      { id: 'a', width: 80, height: 40, pin: { x: 400, y: 300 } },
      { id: 'b', width: 60, height: 40, pin: { x: 100, y: 120 } },
      { id: 'c', width: 60, height: 40 },
      { id: 'd', width: 60, height: 40 },
    ],
    groups: [],
    edges: [
      { id: 'ab', source: 'a', target: 'b', minLen: 1 },
      { id: 'bc', source: 'b', target: 'c', minLen: 1 },
      { id: 'cd', source: 'c', target: 'd', minLen: 1 },
    ],
  });

  it('keeps pinned nodes where the author put them, against each other', () => {
    const source = pinned();
    const model = layoutWithTala(source, [1, 2, 3]);
    const a = model.nodes.get('a');
    const b = model.nodes.get('b');
    if (a === undefined || b === undefined) throw new Error('both pinned nodes are placed');
    // The drawing is moved to start at the origin, so a pin shows as the distance between two.
    expect([a.x - b.x, a.y - b.y]).toEqual([300, 180]);
    expect(validateLayout(source, model)).toEqual([]);
  });

  it('lays the rest out around them', () => {
    const free = pinned();
    free.nodes = free.nodes.map(({ pin: _pin, ...node }) => node);
    const loose = layoutWithTala(free, [1, 2, 3]);
    const a = loose.nodes.get('a');
    const b = loose.nodes.get('b');
    if (a === undefined || b === undefined) throw new Error('both nodes are placed');
    expect([a.x - b.x, a.y - b.y]).not.toEqual([300, 180]);
  });
});

describe('the run', () => {
  /** TALA's own stages, with one in front that records the graph and the seed of each run. */
  const recording = (runs: { graph: Graph; seed: bigint | number }[]): PipelineStage[] => [
    { name: 'Prescale', run: (pipeline) => void runs.push(pipeline) },
    ...DEFAULT_PIPELINE_STAGES,
  ];

  it('runs each seed on its own clone, in order, and never on the input', () => {
    const runs: { graph: Graph; seed: bigint | number }[] = [];
    const input = toTala(graph());
    const results = [4, 9, 2].map((seed) =>
      layout(newRunContext('test'), input.graph, { seed, stages: recording(runs) })
    );
    expect(runs.map((r) => r.seed)).toEqual([4, 9, 2]);
    expect(new Set(runs.map((r) => r.graph)).size).toBe(3);
    expect(runs.map((r) => r.graph)).toEqual(results);
    expect(runs.some((r) => r.graph === input.graph)).toBe(false);
    // The input is as the in pass left it: no node was placed, no edge routed.
    expect(input.graph.nodes.every((n) => n.topLeft === undefined)).toBe(true);
    expect(input.graph.edges.every((e) => e.points.length === 0)).toBe(true);
    expect(toModel(input, results[0] as Graph).nodes.size).toBe(4);
  });

  it('makes one clone for each seed, and one for each trial of the selected seed', () => {
    const runs: { graph: Graph; seed: bigint | number }[] = [];
    layoutWithTala(graph(), [1, 2, 3, 4, 5], { stages: recording(runs) });
    expect(runs.slice(0, 5).map((r) => r.seed)).toEqual([1, 2, 3, 4, 5]);
    // What follows the seeds are trials of the one that won (select.ts): never another seed.
    const later = new Set(runs.slice(5).map((r) => r.seed));
    expect(later.size).toBeLessThanOrEqual(1);
    expect(new Set(runs.map((r) => r.graph)).size).toBe(runs.length);
  });

  it('serializes nothing: no JSON and no structuredClone', () => {
    const stringify = vi.spyOn(JSON, 'stringify');
    const parse = vi.spyOn(JSON, 'parse');
    const structured = vi.spyOn(globalThis, 'structuredClone');
    layoutWithTala(graph(), [1, 2, 3]);
    expect(stringify).not.toHaveBeenCalled();
    expect(parse).not.toHaveBeenCalled();
    expect(structured).not.toHaveBeenCalled();
  });

  it('does not change the LayoutGraph it is given', () => {
    const source = graph();
    const before = structuredClone(source);
    layoutWithTala(source, [1, 2]);
    expect(source).toEqual(before);
  });
});

// Go's hasPlainTextLoop (seedgraph.go): a lone text label with one loop keeps its measured size.
describe('a lone text node with a self-loop (D785)', () => {
  const loop = (shape: string, heads = { source: false, target: true }): LayoutGraph => ({
    direction: 'TB',
    spacing: SPACING,
    nodes: [{ id: 't', width: 80.5, height: 20, shape }],
    edges: [{ id: 'e', source: 't', target: 't', minLen: 1, heads }],
    groups: [],
  });

  it('has its measured size as its desired size', () => {
    const [n] = toTala(loop('text')).graph.nodes;
    expect([n?.desiredWidth, n?.desiredHeight]).toEqual([81, 20]);
  });

  it('only as a text node, with an arrow at one end', () => {
    for (const g of [loop('rect'), loop('text', { source: true, target: true })]) {
      const [n] = toTala(g).graph.nodes;
      expect(n?.desiredWidth).toBeUndefined();
    }
  });
});
