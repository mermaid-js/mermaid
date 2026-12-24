import { describe, expect, it } from 'vitest';
import type {
  Dir,
  LayoutEdge,
  LayoutGraph,
  LayoutGroup,
  LayoutModel,
  LayoutNode,
  Point,
  Side,
} from '../types.ts';
import { cellProfile, pxProfile } from '../units.ts';
import { validateGrid } from '../validate-grid.ts';
import { validateLayout } from '../validate.ts';
import { layered } from './index.ts';

// Notes beside their node (`LayoutNode.beside`, D966): in the node's rank on a side across the
// flow, by their edge alone on a side along it.

const DIRS: readonly Dir[] = ['TB', 'BT', 'LR', 'RL'];
const across = (dir: Dir): Side[] =>
  dir === 'TB' || dir === 'BT' ? ['left', 'right'] : ['top', 'bottom'];

const node = (id: string, more: Partial<LayoutNode> = {}): LayoutNode => ({
  id,
  width: 60,
  height: 40,
  ...more,
});
const note = (id: string, on: string, side: Side, more: Partial<LayoutNode> = {}): LayoutNode =>
  node(id, { width: 120, height: 90, beside: { id: on, side }, ...more });
const edge = (source: string, target: string, more: Partial<LayoutEdge> = {}): LayoutEdge => ({
  id: `${source}-${target}`,
  source,
  target,
  minLen: 1,
  ...more,
});
const tie = (source: string, target: string): LayoutEdge =>
  edge(source, target, { heads: { source: false, target: false } });

const graph = (
  direction: Dir,
  nodes: LayoutNode[],
  edges: LayoutEdge[],
  more: Partial<LayoutGraph> = {}
): LayoutGraph => ({
  direction,
  nodes,
  edges,
  groups: [],
  spacing: { node: 50, rank: 50, edge: 20 },
  diagramPadding: 8,
  headRoom: 7,
  routing: 'stepped',
  ...more,
});

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const rect = (b: { x: number; y: number; width: number; height: number }): Rect => ({
  x0: b.x - b.width / 2,
  y0: b.y - b.height / 2,
  x1: b.x + b.width / 2,
  y1: b.y + b.height / 2,
});

/** Whether the right-angled route `points` runs through `r`. */
const runsThrough = (points: readonly Point[], r: Rect): boolean =>
  points.some((p, i) => {
    const q = points[i - 1] ?? p;
    const inX = Math.max(p.x, q.x) > r.x0 + 0.5 && Math.min(p.x, q.x) < r.x1 - 0.5;
    const inY = Math.max(p.y, q.y) > r.y0 + 0.5 && Math.min(p.y, q.y) < r.y1 - 0.5;
    return inX && inY;
  });

const crosses = (a: readonly Point[], b: readonly Point[]): boolean =>
  b.slice(1).some((p, i) => {
    const q = b[i]!;
    const thin = {
      x0: Math.min(p.x, q.x),
      y0: Math.min(p.y, q.y),
      x1: Math.max(p.x, q.x),
      y1: Math.max(p.y, q.y),
    };
    return runsThrough(a, { x0: thin.x0 - 1, y0: thin.y0 - 1, x1: thin.x1 + 1, y1: thin.y1 + 1 });
  });

/** Routes that run through a note that is not theirs. */
const throughNotes = (g: LayoutGraph, m: LayoutModel): string[] =>
  g.nodes
    .filter((n) => n.beside)
    .flatMap((n) =>
      g.edges
        .filter((e) => e.source !== n.id && e.target !== n.id)
        .filter((e) => runsThrough(m.edges.get(e.id)!.points, rect(m.nodes.get(n.id)!)))
        .map((e) => `${e.id} through ${n.id}`)
    );

const beyond: Record<Side, (n: Rect, t: Rect) => boolean> = {
  left: (n, t) => n.x1 < t.x0,
  right: (n, t) => n.x0 > t.x1,
  top: (n, t) => n.y1 < t.y0,
  bottom: (n, t) => n.y0 > t.y1,
};

const wrongSides = (g: LayoutGraph, m: LayoutModel): string[] =>
  g.nodes
    .filter(({ id, beside }) => {
      const target = beside && (m.nodes.get(beside.id) ?? m.groups.get(beside.id));
      return target && !beyond[beside.side](rect(m.nodes.get(id)!), rect(target));
    })
    .map((n) => `${n.id} is not ${n.beside!.side} of ${n.beside!.id}`);

describe('notes beside a node', () => {
  it.each(DIRS.flatMap((dir) => across(dir).map((side) => [dir, side] as const)))(
    'in %s puts a note %s of its node, level with it',
    (dir, side) => {
      const g = graph(
        dir,
        [node('A'), node('B'), node('C'), note('n', 'B', side)],
        [edge('A', 'B'), edge('B', 'C'), tie('B', 'n')]
      );
      const m = layered(g);
      expect(validateLayout(g, m)).toEqual([]);
      const [a, b, c, n] = ['A', 'B', 'C', 'n'].map((id) => m.nodes.get(id)!);
      expect(beyond[side](rect(n!), rect(b!))).toBe(true);
      const flow = dir === 'TB' || dir === 'BT' ? 'y' : 'x';
      const cross = flow === 'y' ? 'x' : 'y';
      expect(n![flow]).toBeCloseTo(b![flow]);
      expect([a![cross], c![cross]]).toEqual([b![cross], b![cross]]);
      const { points } = m.edges.get('B-n')!;
      expect(new Set(points.map((p) => p[flow])).size).toBe(1);
      expect(m.edges.get('A-B')!.points.at(-1)![flow]).toBeCloseTo(
        b![flow] + (Math.sign(a![flow] - b![flow]) * (flow === 'y' ? b!.height : b!.width)) / 2
      );
    }
  );

  it('ranks a note along the flow on its side, whichever way its edge runs', () => {
    const g = graph(
      'TB',
      [node('A'), node('B'), note('over', 'A', 'top'), note('under', 'B', 'bottom')],
      [edge('A', 'B'), tie('A', 'over'), tie('under', 'B')]
    );
    const m = layered(g);
    expect(validateLayout(g, m)).toEqual([]);
    const y = (id: string) => m.nodes.get(id)!.y;
    expect(['over', 'A', 'B', 'under'].sort((p, q) => y(p) - y(q))).toEqual([
      'over',
      'A',
      'B',
      'under',
    ]);
  });

  it('follows the direction its node is laid out in, not the one of the drawing', () => {
    const groups: LayoutGroup[] = [
      { id: 'g', direction: 'LR', padding: { top: 20, right: 20, bottom: 20, left: 20 } },
    ];
    const g = graph(
      'TB',
      [
        node('A', { parent: 'g' }),
        node('B', { parent: 'g' }),
        note('n', 'A', 'top', { parent: 'g' }),
      ],
      [edge('A', 'B'), tie('n', 'A')],
      { groups }
    );
    const m = layered(g);
    expect(validateLayout(g, m)).toEqual([]);
    expect(m.nodes.get('n')!.x).toBeCloseTo(m.nodes.get('A')!.x);
    expect(beyond.top(rect(m.nodes.get('n')!), rect(m.nodes.get('A')!))).toBe(true);
  });

  it('follows the drawing where an edge into its group drops the direction of the group', () => {
    const groups: LayoutGroup[] = [
      { id: 'g', direction: 'TB', padding: { top: 20, right: 20, bottom: 20, left: 20 } },
    ];
    const g = graph(
      'LR',
      [
        node('A', { parent: 'g', width: 150 }),
        node('B', { parent: 'g', width: 150, span: 126 }),
        node('C'),
        note('n', 'B', 'bottom', { parent: 'g' }),
        note('o', 'B', 'right', { parent: 'g' }),
      ],
      [edge('A', 'B'), edge('C', 'B'), tie('B', 'n'), tie('o', 'B')],
      { groups }
    );
    const m = layered(g);
    expect(validateLayout(g, m)).toEqual([]);
    expect(wrongSides(g, m)).toEqual([]);
  });

  it.each(DIRS)('in %s puts notes past a self-loop, and runs their edges clear of it', (dir) => {
    const side = across(dir)[1]!;
    const g = graph(
      dir,
      [
        node('A', { width: 100, height: 54 }),
        note('n', 'A', side, { width: 160, height: 54 }),
        note('o', 'A', side, { width: 160, height: 90 }),
      ],
      [edge('A', 'A', { label: { width: 60, height: 24 } }), tie('A', 'n'), tie('A', 'o')]
    );
    const m = layered(g);
    expect(validateLayout(g, m)).toEqual([]);
    const label = rect({ width: 60, height: 24, ...m.edges.get('A-A')!.label! });
    for (const id of ['n', 'o']) {
      expect(beyond[side](rect(m.nodes.get(id)!), label)).toBe(true);
      expect(runsThrough(m.edges.get(`A-${id}`)!.points, label)).toBe(false);
      expect(crosses(m.edges.get(`A-${id}`)!.points, m.edges.get('A-A')!.points)).toBe(false);
    }
  });

  it.each([
    ['its node', 'A', 'n'],
    ['the note', 'n', 'A'],
  ])('gives each point of a bent edge that starts at %s the axis of the run into it', (_, a, b) => {
    const notes = ['n', 'o', 'p'].map((id) => note(id, 'A', 'right'));
    const m = layered(
      graph('TB', [node('A'), ...notes], [tie(a, b), tie('A', 'o'), tie('A', 'p')])
    );
    const { points } = m.edges.get(`${a}-${b}`)!;
    expect(points).toHaveLength(4);
    points.slice(1).forEach((p, i) => {
      expect(p.axis === 'v' ? p.x : p.y).toBeCloseTo(p.axis === 'v' ? points[i]!.x : points[i]!.y);
    });
  });

  it.each(['top', 'right', 'bottom'] as const)(
    'places the label of an edge to a note %s',
    (side) => {
      const label = { width: 30, height: 18 };
      const nodes = [node('A'), note('n', 'A', side)];
      const g = graph('TB', nodes, [edge('A', 'n', { label })]);
      expect(validateLayout(g, layered(g))).toEqual([]);
    }
  );

  it('rejects a note in another group than its node', () => {
    const groups: LayoutGroup[] = [
      { id: 'g', padding: { top: 30, right: 20, bottom: 20, left: 20 } },
    ];
    const nodes = [node('A', { parent: 'g' }), note('n', 'A', 'right')];
    expect(() => layered(graph('TB', nodes, [tie('A', 'n')], { groups }))).toThrow(
      "layout: node 'n' is beside 'A' of another group"
    );
  });

  it('takes a note on a note for an ordinary node', () => {
    const nodes = [node('A'), note('n', 'A', 'right'), note('o', 'n', 'right')];
    const g = graph('TB', nodes, [tie('A', 'n'), tie('n', 'o')]);
    expect(validateLayout(g, layered(g))).toEqual([]);
  });

  it('places a note on a group outside the group', () => {
    const groups: LayoutGroup[] = [
      { id: 'g', padding: { top: 30, right: 20, bottom: 20, left: 20 } },
    ];
    const g = graph(
      'TB',
      [node('A', { parent: 'g' }), node('B'), note('n', 'g', 'right', { height: 300 })],
      [edge('A', 'B'), tie('g', 'n')],
      { groups }
    );
    const m = layered(g);
    expect(validateLayout(g, m)).toEqual([]);
    expect(beyond.right(rect(m.nodes.get('n')!), rect(m.groups.get('g')!))).toBe(true);
    expect(throughNotes(g, m)).toEqual([]);
  });

  it.each(['LR', 'RL'] as const)('keeps an edge from a group on its member in %s', (dir) => {
    const groups: LayoutGroup[] = [
      { id: 'g', padding: { top: 30, right: 20, bottom: 20, left: 20 } },
    ];
    const label = { width: 40, height: 20 };
    const own = [edge('g', 'A', { label }), edge('A', 'g', { label })];
    for (const more of [[tie('A', 'n')], [tie('n', 'A')], [edge('A', 'A')]]) {
      const nodes = [node('A', { parent: 'g' }), node('B', { parent: 'g' })];
      if (more[0]!.source !== more[0]!.target)
        nodes.push(note('n', 'A', 'bottom', { parent: 'g' }));
      const g = graph(dir, nodes, [...own, ...more], { groups });
      expect(validateLayout(g, layered(g))).toEqual([]);
    }
  });

  it('moves nothing but the note itself', () => {
    const plain = graph('TB', [node('A'), node('B')], [edge('A', 'B')]);
    const { nodes } = layered(plain);
    const withNote = layered({
      ...plain,
      nodes: [...plain.nodes, note('n', 'A', 'left')],
      edges: [...plain.edges, tie('A', 'n')],
    });
    const dx = withNote.nodes.get('A')!.x - nodes.get('A')!.x;
    expect(withNote.nodes.get('B')!.x - nodes.get('B')!.x).toBeCloseTo(dx);
    const { x } = withNote.nodes.get('A')!;
    expect(withNote.edges.get('A-B')!.points.map((p) => p.x)).toEqual([x, x, x]);
  });
});

/** A small deterministic generator (mulberry32). */
function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random graph with groups, self-loops, labels and notes, in px or (`cells`) on the grid. */
function noted(seed: number, cells: boolean): LayoutGraph {
  const r = random(seed);
  const int = (a: number, b: number): number => a + Math.floor(r() * (b - a + 1));
  const unit = (px: number): number => (cells ? Math.max(3, Math.round(px / 10)) : px);
  const size = () => ({ width: unit(int(40, 160)), height: unit(int(30, 60)) });
  const profile = cells ? cellProfile('compact') : pxProfile;
  const pad = cells ? 1 : 20;
  const groups: LayoutGroup[] = Array.from({ length: int(0, 2) }, (_, i) => ({
    id: `g${i}`,
    padding: { top: pad, right: pad, bottom: pad, left: pad },
    ...(r() < 0.5 ? { direction: DIRS[int(0, 3)]! } : {}),
    ...(i === 1 && r() < 0.5 ? { parent: 'g0' } : {}),
  }));
  const parent = () =>
    groups.length > 0 && r() < 0.5 ? { parent: `g${int(0, groups.length - 1)}` } : {};
  const plain: LayoutNode[] = Array.from({ length: int(2, 9) }, (_, i) => ({
    id: `n${i}`,
    ...size(),
    ...(!cells && r() < 0.3 ? { span: 130 } : {}),
    ...(i < groups.length ? { parent: `g${i}` } : parent()),
  }));
  const edges: LayoutEdge[] = Array.from({ length: int(1, 12) }, (_, i) => ({
    ...edge(`n${int(0, plain.length - 1)}`, `n${int(0, plain.length - 1)}`),
    id: `e${i}`,
    ...(r() < 0.3 ? { label: { width: unit(int(20, 90)), height: cells ? 1 : 24 } } : {}),
  }));
  const sides: Side[] = ['left', 'right', 'top', 'bottom'];
  const targets = [...plain, ...groups];
  const notes = Array.from({ length: int(1, 5) }, (_, i): LayoutNode => {
    const on = targets[int(0, targets.length - 1)]!;
    const side = sides[int(0, 3)]!;
    const first = side === 'left' || side === 'top';
    edges.push({ ...tie(first ? `t${i}` : on.id, first ? on.id : `t${i}`), id: `k${i}` });
    return {
      id: `t${i}`,
      width: unit(int(50, 220)),
      height: unit(int(30, 200)),
      beside: { id: on.id, side },
      ...(on.parent === undefined ? {} : { parent: on.parent }),
    };
  });
  return graph(DIRS[int(0, 3)]!, [...plain, ...notes], edges, {
    groups,
    spacing: profile.builder.spacing,
    metrics: profile.engine,
    ...(cells ? { grid: 1, diagramPadding: 0 } : {}),
  });
}

describe.each([
  ['px', false],
  ['cells', true],
] as const)('random graphs with notes (%s)', (_, cells) => {
  it('overlap nothing, sit on their sides, and no route runs through a note', () => {
    const bad: string[] = [];
    for (let seed = 1; seed <= 400; seed++) {
      const g = noted(seed, cells);
      const m = layered(g);
      const problems = [...validateLayout(g, m), ...throughNotes(g, m), ...wrongSides(g, m)];
      if (cells) problems.push(...validateGrid(g, m));
      if (problems.length > 0) bad.push(`${seed}: ${problems.join('; ')}`);
    }
    expect(bad).toEqual([]);
  });
});
