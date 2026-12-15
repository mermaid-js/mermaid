import { describe, expect, it } from 'vitest';
import type {
  Dir,
  EdgePort,
  EdgeRouting,
  LayoutEdge,
  LayoutGraph,
  LayoutModel,
  LayoutModelNode,
  Point,
  RoutePoint,
  Side,
} from '../types.ts';
import { countCrossings, validateLayout } from '../validate.ts';
import { OUTWARD } from './end-markers.ts';
import { layered } from './index.ts';
import { honourSides } from './sides.ts';

// Edge ports (D794): an edge end that sits at an offset along a side of its box, on a fixed side
// or on the side that faces the other end. `layered` alone, without any diagram code (#1519,
// seam 2).

const DIRS: readonly Dir[] = ['LR', 'RL', 'TB', 'BT'];
const ROUTINGS: readonly EdgeRouting[] = ['curved', 'stepped', 'straight'];
const EPS = 1e-6;
// The side the flow leaves a node by, and comes in by.
const OUT: Readonly<Record<Dir, Side>> = { LR: 'right', RL: 'left', TB: 'bottom', BT: 'top' };
const OUTWARD_IN: Readonly<Record<Dir, Side>> = {
  LR: 'left',
  RL: 'right',
  TB: 'top',
  BT: 'bottom',
};
// The row centres of the parent box: four rows of 30 under a 24 header, as a JSON box has.
const ROWS = [39, 69, 99, 129];

function box(id: string, width = 90, height = 40) {
  return { id, width, height };
}

function edge(id: string, source: string, target: string, ports?: LayoutEdge['ports']): LayoutEdge {
  return { id, source, target, minLen: 1, ...(ports ? { ports } : {}) };
}

function graph(
  edges: LayoutEdge[],
  direction: Dir,
  nodes = [box('p', 160, 144), box('c2'), box('c0'), box('c3'), box('c1')],
  routing: EdgeRouting = 'curved'
): LayoutGraph {
  return {
    direction,
    routing,
    nodes,
    edges,
    groups: [],
    spacing: { node: 30, rank: 60, edge: 20 },
    diagramPadding: 8,
  };
}

// A parent `p` whose four rows each reach a child, `c<i>` from row `i`. The children are declared
// out of row order, so that only the ports can put them in it.
function tree(direction: Dir, side: EdgePort['side'] = 'facing', routing?: EdgeRouting) {
  const edges = ROWS.map((offset, i) => edge(`e${i}`, 'p', `c${i}`, { source: { offset, side } }));
  return graph(edges, direction, undefined, routing);
}

// The point on `side` of box `b` at `offset` along it (D794: from the top on `left` and `right`,
// from the left on `top` and `bottom`).
function portPoint(b: LayoutModelNode, side: Side, offset: number): Point {
  const l = b.x - b.width / 2;
  const t = b.y - b.height / 2;
  if (side === 'left') return { x: l, y: t + offset };
  if (side === 'right') return { x: l + b.width, y: t + offset };
  if (side === 'top') return { x: l + offset, y: t };
  return { x: l + offset, y: t + b.height };
}

// Whether the route leaves `p` out of `side`, square to it: the next point lies out from it, and
// on a right-angled route (or a stub the port added) level with it. A curved route leaves along an
// S-curve that the renderer starts square to `p.axis`.
function square(side: Side, p: RoutePoint, q: Point, level: boolean): boolean {
  const { axis, sign } = OUTWARD[side];
  const cross = axis === 'x' ? 'y' : 'x';
  const out = sign * (q[axis] - p[axis]) > EPS;
  const flat = !level || Math.abs(q[cross] - p[cross]) < EPS;
  return out && flat && p.axis === (axis === 'x' ? 'h' : 'v');
}

// The side the facing rule gives an end on `self` whose other end is on `other` (D794).
function facing(self: LayoutModelNode, other: LayoutModelNode): Side {
  return other.x >= self.x ? 'right' : 'left';
}

// The children in the order they lie across the flow.
function across(model: LayoutModel, dir: Dir): string[] {
  const k = dir === 'TB' || dir === 'BT' ? 'x' : 'y';
  return ['c0', 'c1', 'c2', 'c3'].sort((a, b) => model.nodes.get(a)![k] - model.nodes.get(b)![k]);
}

function check(g: LayoutGraph, m: LayoutModel): void {
  expect(validateLayout(g, m)).toEqual([]);
}

describe('edge ports in layered (D794)', () => {
  it('meets the box on the port’s side, at its offset, and leaves square, in every direction', () => {
    for (const dir of DIRS)
      for (const routing of ROUTINGS)
        for (const side of ['facing', 'right', 'left', 'top', 'bottom'] as const) {
          const g = tree(dir, side, routing);
          const m = layered(g);
          check(g, m);
          const p = m.nodes.get('p')!;
          ROWS.forEach((offset, i) => {
            const at = `${dir} ${routing} ${side} e${i}`;
            const e = m.edges.get(`e${i}`)!;
            const want = side === 'facing' ? e.ports.source : side;
            if (side !== 'facing') expect(e.ports.source, at).toBe(side);
            const [first, next] = e.points;
            const on = portPoint(p, want, offset);
            expect(first!.x, at).toBeCloseTo(on.x, 6);
            expect(first!.y, at).toBeCloseTo(on.y, 6);
            const level = routing === 'stepped' || want !== OUT[dir];
            expect(square(want, first!, next!, level), at).toBe(true);
          });
        }
  });

  it('takes the facing side from where the other end lands, right in LR and left in RL', () => {
    for (const dir of DIRS) {
      const m = layered(tree(dir));
      const p = m.nodes.get('p')!;
      for (let i = 0; i < ROWS.length; i++) {
        const side = m.edges.get(`e${i}`)!.ports.source;
        expect(side, `${dir} e${i}`).toBe(facing(p, m.nodes.get(`c${i}`)!));
        if (dir === 'LR') expect(side).toBe('right');
        if (dir === 'RL') expect(side).toBe('left');
      }
    }
  });

  it('takes the right side when all of a box’s ports reach one child', () => {
    for (const dir of ['TB', 'BT'] as const) {
      const edges = [39, 69, 99].map((offset, i) =>
        edge(`e${i}`, 'p', 'c', { source: { offset, side: 'facing' } })
      );
      const g = graph(edges, dir, [box('p', 160, 144), box('c')]);
      const m = layered(g);
      check(g, m);
      for (const e of m.edges.values()) expect(e.ports.source, dir).toBe('right');
    }
  });

  it('reaches the children in port order, with no crossings, in every direction', () => {
    for (const dir of DIRS)
      for (const routing of ROUTINGS) {
        const m = layered(tree(dir, 'facing', routing));
        expect(countCrossings(m), `${dir} ${routing}`).toBe(0);
        // In TB and BT, rows further from the children reach children further out: in TB the
        // left children read from the top row inwards and the right ones from the bottom row out.
        const order = {
          LR: ['c0', 'c1', 'c2', 'c3'],
          RL: ['c0', 'c1', 'c2', 'c3'],
          TB: ['c0', 'c1', 'c3', 'c2'],
          BT: ['c3', 'c2', 'c0', 'c1'],
        }[dir];
        expect(across(m, dir), `${dir} ${routing}`).toEqual(order);
      }
  });

  it('keeps port order where rows of two boxes fan out a rank apart', () => {
    for (const dir of DIRS) {
      const nodes = [
        box('p', 160, 144),
        box('q', 120, 84),
        ...['a', 'b', 'c', 'd'].map((id) => box(id)),
      ];
      const port = (offset: number) => ({ source: { offset, side: 'facing' as const } });
      const edges = [
        edge('pd', 'p', 'd', port(129)),
        edge('pq', 'p', 'q', port(39)),
        edge('qb', 'q', 'b', port(69)),
        edge('qa', 'q', 'a', port(39)),
        edge('pc', 'p', 'c', port(99)),
      ];
      const g = graph(edges, dir, nodes);
      const m = layered(g);
      check(g, m);
      expect(countCrossings(m), dir).toBe(0);
    }
  });

  it('lets an edge fan out from one port to several children', () => {
    for (const dir of DIRS) {
      const port = { source: { offset: 69, side: 'facing' as const } };
      const edges = ['c0', 'c1', 'c2'].map((c) => edge(c, 'p', c, port));
      const g = graph(edges, dir, [box('p', 160, 144), box('c0'), box('c1'), box('c2')]);
      const m = layered(g);
      check(g, m);
      expect(countCrossings(m), dir).toBe(0);
      const p = m.nodes.get('p')!;
      for (const e of m.edges.values()) {
        const at = portPoint(p, e.ports.source, 69);
        expect(e.points[0]!.x, dir).toBeCloseTo(at.x, 6);
        expect(e.points[0]!.y, dir).toBeCloseTo(at.y, 6);
      }
    }
  });

  it('puts a target port on its side too', () => {
    for (const dir of DIRS) {
      const edges = [0, 1].map((i) =>
        edge(`e${i}`, `s${i}`, 't', { target: { offset: 30 + 40 * i, side: 'facing' } })
      );
      const g = graph(edges, dir, [box('s0'), box('s1'), box('t', 120, 100)]);
      const m = layered(g);
      check(g, m);
      const t = m.nodes.get('t')!;
      for (let i = 0; i < 2; i++) {
        const e = m.edges.get(`e${i}`)!;
        const last = e.points.at(-1)!;
        const before = e.points.at(-2)!;
        const at = portPoint(t, e.ports.target, 30 + 40 * i);
        expect(e.ports.target, dir).toBe(facing(t, m.nodes.get(`s${i}`)!));
        expect(last.x, dir).toBeCloseTo(at.x, 6);
        expect(last.y, dir).toBeCloseTo(at.y, 6);
        const level = e.ports.target !== OUTWARD_IN[dir];
        expect(square(e.ports.target, last, before, level), dir).toBe(true);
      }
    }
  });

  it('wins over `sides` on the same end', () => {
    for (const dir of DIRS) {
      const g = tree(dir);
      g.edges = g.edges.map((e) => ({ ...e, sides: { source: 'top' } }));
      const m = honourSides(g, layered(g));
      const p = m.nodes.get('p')!;
      ROWS.forEach((offset, i) => {
        const e = m.edges.get(`e${i}`)!;
        expect(e.ports.source, dir).toBe(facing(p, m.nodes.get(`c${i}`)!));
        const at = portPoint(p, e.ports.source, offset);
        expect(e.points[0]!.x, dir).toBeCloseTo(at.x, 6);
        expect(e.points[0]!.y, dir).toBeCloseTo(at.y, 6);
      });
    }
  });

  it('lays out a graph without ports as before', () => {
    for (const dir of DIRS) {
      const plain = tree(dir);
      plain.edges = plain.edges.map(({ ports: _ports, ...e }) => e);
      const empty = { ...plain, edges: plain.edges.map((e) => ({ ...e, ports: {} })) };
      expect(layered(empty)).toEqual(layered(plain));
    }
  });

  it('ignores ports on the grid', () => {
    const g = { ...tree('LR'), grid: 1, spacing: { node: 1, rank: 4, edge: 1 } };
    g.nodes = g.nodes.map((n) => ({ ...n, width: 10, height: 6 }));
    g.edges = g.edges.map((e) => ({ ...e, ports: { source: { offset: 3, side: 'facing' } } }));
    const plain = { ...g, edges: g.edges.map(({ ports: _ports, ...e }) => e) };
    expect(layered(g)).toEqual(layered(plain));
  });
});
