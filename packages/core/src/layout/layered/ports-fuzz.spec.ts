import { describe, expect, it } from 'vitest';
import type {
  Dir,
  EdgeRouting,
  LayoutEdge,
  LayoutGraph,
  LayoutModel,
  LayoutNode,
  Point,
} from '../types.ts';
import { pxProfile } from '../units.ts';
import { countCrossings, validateLayout } from '../validate.ts';
import { layered } from './index.ts';

// Edge ports (D794) over seeded trees shaped like JSON documents: boxes of rows under a header,
// each nested value a row whose port reaches the box of that value, some rows fanning out to
// several boxes, as an array of objects does. Every layout is valid, has no crossings, and no
// route runs through a box that is not one of its ends (#1520 review).

const SEEDS = 40;
const DIRS: readonly Dir[] = ['LR', 'RL', 'TB', 'BT'];
const ROUTINGS: readonly EdgeRouting[] = ['stepped', 'curved'];
const HEADER = 24;

// A small deterministic generator (mulberry32).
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

// A tree of at most 30 boxes and 4 levels, from `seed`.
function tree(seed: number): { nodes: LayoutNode[]; edges: LayoutEdge[] } {
  const r = random(seed);
  const int = (a: number, b: number): number => a + Math.floor(r() * (b - a + 1));
  const nodes: LayoutNode[] = [];
  const edges: LayoutEdge[] = [];
  const make = (depth: number): string => {
    const id = `n${nodes.length}`;
    const rows = Array.from({ length: int(1, 7) }, () => (r() < 0.15 ? 48 : 30));
    nodes.push({ id, width: int(90, 260), height: HEADER + rows.reduce((a, b) => a + b, 0) });
    let y = HEADER;
    for (const h of rows) {
      const offset = y + h / 2;
      y += h;
      if (depth >= 4 || nodes.length >= 30 || r() > 0.45) continue;
      const fan = r() < 0.3 ? int(2, 4) : 1;
      for (let i = 0; i < fan && nodes.length < 30; i++) {
        const target = make(depth + 1);
        const ports = { source: { offset, side: 'facing' as const } };
        edges.push({ id: `${id}-${target}`, source: id, target, minLen: 1, ports });
      }
    }
    return id;
  };
  make(0);
  return { nodes, edges };
}

// The edges with a straight run through a box that is neither of their ends.
function through(graph: LayoutGraph, model: LayoutModel): string[] {
  const found: string[] = [];
  for (const e of graph.edges) {
    const { points } = model.edges.get(e.id)!;
    for (const [id, b] of model.nodes) {
      if (id === e.source || id === e.target) continue;
      const hit = points.some((u, i) => {
        const v = points[i + 1];
        if (!v || (Math.abs(u.x - v.x) > 1e-6 && Math.abs(u.y - v.y) > 1e-6)) return false;
        const [x0, x1] = [Math.min(u.x, v.x), Math.max(u.x, v.x)];
        const [y0, y1] = [Math.min(u.y, v.y), Math.max(u.y, v.y)];
        return (
          x0 < b.x + b.width / 2 - 1 &&
          x1 > b.x - b.width / 2 + 1 &&
          y0 < b.y + b.height / 2 - 1 &&
          y1 > b.y - b.height / 2 + 1
        );
      });
      if (hit) found.push(`${e.id} through ${id}`);
    }
  }
  return found;
}

// Pairs of edges from different source ports with parallel runs nearer than half a track pitch
// that overlap or abut, so that they read as one line (#1540).
function shared(graph: LayoutGraph, model: LayoutModel): string[] {
  const near = pxProfile.engine.trackPitch / 2;
  const runs = graph.edges.map((e) => {
    const p = model.edges.get(e.id)!.points;
    return p.slice(1).map((q, i) => [p[i]!, q] as const);
  });
  const found: string[] = [];
  graph.edges.forEach((e, i) =>
    graph.edges.forEach((f, j) => {
      if (j <= i) return;
      if (e.source === f.source && e.ports?.source?.offset === f.ports?.source?.offset) return;
      for (const [a, b] of runs[i]!)
        for (const [c, d] of runs[j]!) {
          const flat = (u: Point, v: Point): boolean => Math.abs(u.y - v.y) < 1e-6;
          if (flat(a, b) !== flat(c, d)) continue;
          const [across, along] = flat(a, b) ? (['y', 'x'] as const) : (['x', 'y'] as const);
          if (Math.abs(a[across] - c[across]) >= near) continue;
          const lo = Math.max(Math.min(a[along], b[along]), Math.min(c[along], d[along]));
          const hi = Math.min(Math.max(a[along], b[along]), Math.max(c[along], d[along]));
          if (hi - lo > -near) found.push(`${e.id} and ${f.id} share a run at ${a[across]}`);
        }
    })
  );
  return found;
}

// The ports whose edges leave by more than one side: each source port takes one (D828).
function splitPorts(graph: LayoutGraph, model: LayoutModel): string[] {
  const sides = new Map<string, Set<string>>();
  for (const e of graph.edges) {
    const key = `${e.source}@${e.ports?.source?.offset}`;
    sides.set(key, (sides.get(key) ?? new Set()).add(model.edges.get(e.id)!.ports.source));
  }
  return [...sides].filter(([, s]) => s.size > 1).map(([key, s]) => `${key}: ${[...s].join(' ')}`);
}

// The runs of the routes that are off square by more than 0.01 px (#1541).
function offSquare(model: LayoutModel): string[] {
  const found: string[] = [];
  for (const [id, { points }] of model.edges)
    points.forEach((p, i) => {
      const q = points[i + 1];
      if (q && Math.abs(p.x - q.x) > 0.01 && Math.abs(p.y - q.y) > 0.01)
        found.push(`${id} ${p.x},${p.y} ${q.x},${q.y}`);
    });
  return found;
}

describe('edge ports over JSON-shaped trees (D794)', () => {
  for (const routing of ROUTINGS)
    for (const direction of DIRS)
      it(`lays out ${SEEDS} trees ${direction} ${routing} without crossings, runs through boxes, shared tracks or split ports`, () => {
        for (let seed = 1; seed <= SEEDS; seed++) {
          const { nodes, edges } = tree(seed);
          const graph: LayoutGraph = {
            direction,
            routing,
            nodes,
            edges,
            groups: [],
            spacing: { node: 30, rank: 60, edge: 20 },
            diagramPadding: 8,
          };
          const model = layered(graph);
          const at = `seed ${seed}`;
          expect(validateLayout(graph, model), at).toEqual([]);
          expect(countCrossings(model), at).toBe(0);
          expect(through(graph, model), at).toEqual([]);
          expect(splitPorts(graph, model), at).toEqual([]);
          if (routing === 'stepped') {
            expect(shared(graph, model), at).toEqual([]);
            expect(offSquare(model), at).toEqual([]);
          }
        }
      });
});
