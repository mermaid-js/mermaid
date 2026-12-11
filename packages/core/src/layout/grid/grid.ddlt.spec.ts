// DDLT checks for the `grid` engine (D879): the layout invariants (`validateLayout`) on generated
// graphs, routes through no box (`boxCrossings`, D877), and grid's own properties: siblings placed in one row share its track, and in one
// column share that track; tracks follow coordinate order; direction changes nothing; the same
// graph lays out the same twice. The parser-produced graphs of the grid fixtures are in
// `packages/conformance/src/grid/`.
import { describe, expect, it } from 'vitest';
import type { LayoutEdge, LayoutGraph, LayoutGroup, LayoutModel, LayoutNode } from '../types.ts';
import type { ResolvedConfig } from '../../config/resolve.ts';
import { boxCrossings, validateLayout } from '../validate.ts';
import { grid } from './index.ts';

/** A small deterministic generator (mulberry32), for the fixtures only. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * `n` nodes in up to `groups` nested groups; each item placed in a cell (some shared, some with
 * negative or sparse coordinates), on one axis only, or not at all; `m` edges, some labelled,
 * some with end labels, some to groups, some self-loops.
 */
function randomGraph(n: number, m: number, groups: number, seed: number): LayoutGraph {
  const r = rng(seed);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
  const coordinate = () => (r() < 0.1 ? Math.floor(r() * 200) - 100 : 1 + Math.floor(r() * 4));
  const placement = () => {
    const k = r();
    if (k < 0.45) return { placement: { row: coordinate(), column: coordinate() } };
    if (k < 0.55) return { placement: { row: coordinate() } };
    if (k < 0.65) return { placement: { column: coordinate() } };
    return {};
  };
  const gs: LayoutGroup[] = Array.from({ length: groups }, (_, i) => ({
    id: `g${i}`,
    ...(i > 0 && r() < 0.6 ? { parent: `g${Math.floor(r() * i)}` } : {}),
    padding: { top: r() * 30, right: r() * 30, bottom: r() * 30, left: r() * 30 },
    ...(r() < 0.7 ? { title: { width: 20 + r() * 200, height: 10 + r() * 20 } } : {}),
    ...placement(),
  }));
  if (r() < 0.5) gs.reverse();
  const nodes: LayoutNode[] = Array.from({ length: n }, (_, i) => ({
    id: `n${i}`,
    width: r() < 0.05 ? 0 : 20 + r() * 160,
    height: r() < 0.05 ? 0 : 20 + r() * 100,
    ...(groups > 0 && r() < 0.6 ? { parent: `g${Math.floor(r() * groups)}` } : {}),
    ...placement(),
  }));
  const ends = [...nodes.map((x) => x.id), ...(r() < 0.5 ? gs.map((g) => g.id) : [])];
  const edges: LayoutEdge[] = Array.from({ length: m }, (_, k) => {
    const source = pick(ends);
    return {
      id: `e${k}`,
      source,
      target: r() < 0.05 ? source : pick(ends),
      minLen: 1,
      ...(r() < 0.3 ? { label: { width: 10 + r() * 80, height: 10 + r() * 30 } } : {}),
      ...(r() < 0.15 ? { startLabel: { width: 8 + r() * 20, height: 14 } } : {}),
      ...(r() < 0.15 ? { endLabel: { width: 8 + r() * 20, height: 14 } } : {}),
    };
  });
  return {
    direction: pick(['TB', 'BT', 'LR', 'RL'] as const),
    nodes,
    edges,
    groups: gs,
    spacing: { node: 10, rank: 40, edge: 10 },
    diagramPadding: 8,
  };
}

const FIXTURES: [string, LayoutGraph][] = [
  ...Array.from({ length: 30 }, (_, s): [string, LayoutGraph] => [
    `random 30 nodes, 40 edges, 6 groups (seed ${s})`,
    randomGraph(30, 40, 6, s),
  ]),
  ...Array.from({ length: 10 }, (_, s): [string, LayoutGraph] => [
    `random 120 nodes, 150 edges, 0 groups (seed ${s})`,
    randomGraph(120, 150, 0, 100 + s),
  ]),
  ['random 400 nodes, 500 edges, 30 groups', randomGraph(400, 500, 30, 7)],
  ['random 2,000 nodes, 2,000 edges, no groups', randomGraph(2_000, 2_000, 0, 9)],
];

function plain(model: LayoutModel): string {
  return JSON.stringify({
    ...model,
    nodes: [...model.nodes],
    edges: [...model.edges],
    groups: [...model.groups],
  });
}

/**
 * Siblings placed alone in a cell of their own, by container: with the default centre alignment
 * their centres sit on their tracks' centre lines.
 */
function loners(graph: LayoutGraph): Map<string, { id: string; row: number; column: number }[]> {
  const groups = new Set(graph.groups.map((g) => g.id));
  const byCell = new Map<string, { id: string; row: number; column: number }[]>();
  for (const x of [...graph.nodes, ...graph.groups]) {
    const p = x.placement;
    if (typeof p?.row !== 'number' || typeof p.column !== 'number') continue;
    const parent = x.parent !== undefined && groups.has(x.parent) ? x.parent : '';
    const cell = `${parent}\0${p.row}:${p.column}`;
    byCell.set(cell, [...(byCell.get(cell) ?? []), { id: x.id, row: p.row, column: p.column }]);
  }
  const out = new Map<string, { id: string; row: number; column: number }[]>();
  for (const [cell, items] of byCell) {
    if (items.length !== 1) continue;
    const parent = cell.split('\0')[0]!;
    out.set(parent, [...(out.get(parent) ?? []), items[0]!]);
  }
  return out;
}

describe('grid: DDLT checks on generated graphs', () => {
  it.each(FIXTURES)(
    '%s is a valid layout',
    (_, graph) => {
      expect(validateLayout(graph, grid(graph))).toEqual([]);
    },
    60_000
  );

  // D877: a route runs through no box. Only a graph whose lattice would be too large is not
  // searched: its edges are drawn straight, and the engine says so.
  it.each(FIXTURES)(
    '%s routes through no box, or warns that it could not search',
    (name, graph) => {
      const codes: string[] = [];
      const config = {} as ResolvedConfig;
      const model = grid(graph, {
        config,
        warn: (w) => {
          codes.push(w.code);
        },
      });
      const spent = codes.includes('GRID_ROUTE_BUDGET_EXHAUSTED');
      expect(spent).toBe(name.startsWith('random 2,000 nodes'));
      if (!spent) expect(boxCrossings(graph, model)).toEqual([]);
    },
    60_000
  );

  it.each(FIXTURES)(
    '%s lays out the same twice',
    (_, graph) => {
      const copy = JSON.parse(JSON.stringify(graph)) as LayoutGraph;
      expect(plain(grid(copy))).toBe(plain(grid(graph)));
    },
    60_000
  );

  it.each(FIXTURES.slice(0, 10))('%s is not turned by direction', (_, graph) => {
    const base = plain({ ...grid({ ...graph, direction: 'TB' }), direction: 'TB' });
    for (const direction of ['BT', 'LR', 'RL'] as const)
      expect(plain({ ...grid({ ...graph, direction }), direction: 'TB' })).toBe(base);
  });

  it.each(FIXTURES.slice(0, 40))(
    '%s keeps siblings placed in one row (column) on its track, tracks in coordinate order',
    (_, graph) => {
      const model = grid(graph);
      const centre = (id: string) => model.nodes.get(id) ?? model.groups.get(id)!;
      const problems: string[] = [];
      for (const items of loners(graph).values()) {
        for (const a of items) {
          for (const b of items) {
            const [pa, pb] = [centre(a.id), centre(b.id)];
            if (a.row === b.row && Math.abs(pa.y - pb.y) > 1e-6)
              problems.push(`${a.id} and ${b.id} are in row ${a.row} but not on one line`);
            if (a.row < b.row && !(pa.y < pb.y))
              problems.push(`${a.id} (row ${a.row}) is not above ${b.id} (row ${b.row})`);
            if (a.column === b.column && Math.abs(pa.x - pb.x) > 1e-6)
              problems.push(`${a.id} and ${b.id} are in column ${a.column} but not on one line`);
            if (a.column < b.column && !(pa.x < pb.x))
              problems.push(`${a.id} (column ${a.column}) is not left of ${b.id}`);
          }
        }
      }
      expect(problems).toEqual([]);
    }
  );
});
