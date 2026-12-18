// `compass` (D326, D327, D501) at its own seam, `compass(graph)`: sides as named or derived from
// `direction`, `align`, `{group}` border ends, ends on groups, and the input checks.
import { describe, expect, it } from 'vitest';
import type { LayoutEdge, LayoutGraph, LayoutNode, Side } from '../types.ts';
import { validateLayout } from '../validate.ts';
import { compass } from './index.ts';
import { METRICS } from './compass.ts';

const node = (id: string, extra: Partial<LayoutNode> = {}): LayoutNode => ({
  id,
  width: 80,
  height: 100,
  anchorY: 40,
  ...extra,
});

function edge(source: string, target: string, s?: Side, t?: Side): LayoutEdge {
  return {
    id: `${source}-${target}`,
    source,
    target,
    minLen: 1,
    ...(s || t ? { sides: { ...(s ? { source: s } : {}), ...(t ? { target: t } : {}) } } : {}),
  };
}

function graph(partial: Partial<LayoutGraph>): LayoutGraph {
  return {
    direction: 'TB',
    nodes: [],
    edges: [],
    groups: [],
    spacing: { node: 10, rank: 10, edge: 10 },
    ...partial,
  };
}

const pad = { top: 40, right: 40, bottom: 40, left: 40 };

describe('compass', () => {
  it('puts each node on the side its edge names, in line', () => {
    const g = graph({
      nodes: [node('a'), node('b'), node('c'), node('d')],
      edges: [
        edge('a', 'b', 'right', 'left'),
        edge('a', 'c', 'bottom', 'top'),
        edge('a', 'd', 'left', 'right'),
      ],
    });
    const m = compass(g);
    expect(validateLayout(g, m)).toEqual([]);
    const at = (id: string) => m.nodes.get(id)!;
    expect(at('b').x).toBeGreaterThan(at('a').x);
    expect(at('b').y).toBe(at('a').y);
    expect(at('c').y).toBeGreaterThan(at('a').y);
    expect(at('c').x).toBe(at('a').x);
    expect(at('d').x).toBeLessThan(at('a').x);
    const ab = m.edges.get('a-b')!;
    expect(ab.ports).toEqual({ source: 'right', target: 'left' });
    expect(ab.points).toHaveLength(2);
    // `left`/`right` ends meet the anchor line, `top`/`bottom` ends the middle of the side.
    expect(ab.points[0]).toEqual({ x: at('a').x + 40, y: at('a').y - 50 + 40, axis: 'h' });
    expect(m.edges.get('a-c')!.points[0]).toEqual({ x: at('a').x, y: at('a').y + 50, axis: 'v' });
    // One cell gap between neighbours.
    expect(at('b').x - at('a').x).toBe(80 + METRICS.gap);
  });

  it.each([
    ['LR', 'right', 'left'],
    ['RL', 'left', 'right'],
    ['TB', 'bottom', 'top'],
    ['BT', 'top', 'bottom'],
  ] as const)('derives sides from direction %s where an edge names none (D327)', (dir, s, t) => {
    const g = graph({
      direction: dir,
      nodes: [node('a'), node('b')],
      edges: [edge('a', 'b'), edge('b', 'a', undefined, 'left')],
    });
    const m = compass(g);
    expect(validateLayout(g, m)).toEqual([]);
    expect(m.edges.get('a-b')!.ports).toEqual({ source: s, target: t });
    expect(m.edges.get('b-a')!.ports).toEqual({ source: s, target: 'left' });
    expect(m.direction).toBe(dir);
  });

  it('places `align` members in a row or a column before edges', () => {
    const g = graph({
      nodes: [node('a'), node('b'), node('c')],
      edges: [edge('a', 'b', 'bottom', 'top')],
      align: [
        { axis: 'row', members: ['a', 'b'] },
        { axis: 'column', members: ['a', 'c'] },
      ],
    });
    const m = compass(g);
    expect(validateLayout(g, m)).toEqual([]);
    const at = (id: string) => m.nodes.get(id)!;
    expect(at('b').y).toBe(at('a').y);
    expect(at('b').x).toBeGreaterThan(at('a').x);
    expect(at('c').x).toBe(at('a').x);
    expect(at('c').y).toBeGreaterThan(at('a').y);
  });

  it('lines a row up on anchorY, and on the middle without it', () => {
    const g = graph({
      nodes: [node('a', { height: 140 }), node('b'), node('c', { anchorY: undefined, height: 30 })],
      edges: [edge('a', 'b', 'right', 'left'), edge('b', 'c', 'right', 'left')],
    });
    const m = compass(g);
    expect(validateLayout(g, m)).toEqual([]);
    for (const id of ['a-b', 'b-c']) {
      const p = m.edges.get(id)!.points;
      expect(p).toHaveLength(2);
      expect(p[0]!.y).toBe(p[1]!.y);
    }
  });

  it('keeps groups rigid and around their members, with the title in the top band', () => {
    const g = graph({
      nodes: [node('a', { parent: 'g' }), node('b', { parent: 'g' }), node('c')],
      groups: [{ id: 'g', padding: pad, title: { width: 300, height: 20 } }],
      edges: [edge('a', 'b', 'right', 'left'), edge('b', 'c', 'right', 'left')],
    });
    const m = compass(g);
    expect(validateLayout(g, m)).toEqual([]);
    const grp = m.groups.get('g')!;
    // Widened for its title.
    expect(grp.width).toBeGreaterThanOrEqual(300 + METRICS.titleRoom);
    expect(grp.title.y).toBe(grp.y - grp.height / 2 + METRICS.titleTop + 10);
  });

  it('meets the group border for a `border` end, and a group for an end on one', () => {
    const g = graph({
      nodes: [node('a', { parent: 'g' }), node('b', { parent: 'h' }), node('c')],
      groups: [
        { id: 'g', padding: pad },
        { id: 'h', padding: pad },
      ],
      edges: [
        { ...edge('a', 'b', 'right', 'left'), border: { source: true, target: true } },
        edge('c', 'g', 'top', 'bottom'),
      ],
    });
    const m = compass(g);
    expect(validateLayout(g, m)).toEqual([]);
    const gg = m.groups.get('g')!;
    const hh = m.groups.get('h')!;
    const ab = m.edges.get('a-b')!.points;
    expect(ab[0]!.x).toBe(gg.x + gg.width / 2);
    expect(ab.at(-1)!.x).toBe(hh.x - hh.width / 2);
    const cg = m.edges.get('c-g')!.points;
    expect(cg.at(-1)!.y).toBe(gg.y + gg.height / 2);
    expect(m.nodes.get('c')!.y).toBeGreaterThan(gg.y);
  });

  it.each([
    ['right', 'left', 'x'],
    ['left', 'right', 'x'],
    ['bottom', 'top', 'y'],
    ['top', 'bottom', 'y'],
  ] as const)(
    'widens the gap outside a group for the label of an edge to it, from the %s side',
    (from, to, axis) => {
      const label = { width: 200, height: 120 };
      const g = graph({
        nodes: [node('a', { parent: 'g' }), node('c')],
        groups: [{ id: 'g', padding: pad }],
        edges: [{ ...edge('c', 'g', from, to), label }],
      });
      const m = compass(g);
      expect(validateLayout(g, m)).toEqual([]);
      const grp = m.groups.get('g')!;
      const c = m.nodes.get('c')!;
      const gap =
        axis === 'x'
          ? Math.abs(c.x - grp.x) - (c.width + grp.width) / 2
          : Math.abs(c.y - grp.y) - (c.height + grp.height) / 2;
      expect(gap).toBeGreaterThanOrEqual(axis === 'x' ? label.width : label.height);
    }
  );

  it('draws self, like-side and repeated edges, and groups listed after their children', () => {
    const g = graph({
      nodes: [node('a', { parent: 'inner' }), node('b'), node('c', { parent: 'outer' })],
      groups: [
        { id: 'inner', parent: 'outer', padding: pad },
        { id: 'outer', padding: pad },
        { id: 'empty', parent: 'outer', padding: pad },
      ],
      edges: [
        edge('a', 'a', 'top', 'top'),
        edge('a', 'b', 'left', 'left'),
        { ...edge('a', 'b', 'right', 'left'), id: 'again' },
        { ...edge('a', 'b', 'right', 'left'), id: 'again2', label: { width: 50, height: 16 } },
        edge('c', 'a', 'right', 'left'),
      ],
    });
    const m = compass(g);
    expect(validateLayout(g, m)).toEqual([]);
    const self = m.edges.get('a-a')!.points;
    expect(self[0]).not.toEqual(self.at(-1));
  });

  it('lays out an empty graph and a lone empty group', () => {
    expect(validateLayout(graph({}), compass(graph({})))).toEqual([]);
    const g = graph({ groups: [{ id: 'g', padding: pad }], diagramPadding: 8 });
    const m = compass(g);
    expect(validateLayout(g, m)).toEqual([]);
    expect(m.groups.get('g')!.width).toBe(METRICS.iconSize + 80);
  });

  it('refuses bad input as the other engines do', () => {
    expect(() => compass(graph({ nodes: [node('a'), node('a')] }))).toThrow(/duplicate/);
    expect(() => compass(graph({ nodes: [node('a')], edges: [edge('a', 'x')] }))).toThrow(
      /unknown target/
    );
    expect(() => compass(graph({ nodes: [node('a', { width: NaN })] }))).toThrow(RangeError);
  });
});

/** Whether an axis-aligned segment runs through a rect's interior. */
function crosses(p: { x: number; y: number }, q: { x: number; y: number }, r: Rect): boolean {
  const x0 = Math.min(p.x, q.x);
  const x1 = Math.max(p.x, q.x);
  const y0 = Math.min(p.y, q.y);
  const y1 = Math.max(p.y, q.y);
  return x0 < r.x1 && x1 > r.x0 && y0 < r.y1 && y1 > r.y0;
}

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const around = (c: { x: number; y: number }, w: number, h: number): Rect => ({
  x0: c.x - w / 2,
  y0: c.y - h / 2,
  x1: c.x + w / 2,
  y1: c.y + h / 2,
});

describe('compass: review fixes', () => {
  it('keeps end labels clear of other edges’ lines and markers (finding 1)', () => {
    const marked = (s: string): LayoutEdge => ({
      ...edge(s, 'd'),
      endLabel: { width: 20, height: 14 },
      endMarker: { length: 10, width: 10 },
    });
    const g = graph({
      direction: 'LR',
      nodes: ['a', 'b', 'c', 'd'].map((id) => node(id, { anchorY: undefined, height: 30 })),
      edges: [marked('a'), marked('b'), marked('c')],
    });
    const m = compass(g);
    expect(validateLayout(g, m)).toEqual([]);
    const problems: string[] = [];
    for (const e of g.edges) {
      const label = around(m.edges.get(e.id)!.endLabel!, 20, 14);
      for (const o of g.edges) {
        if (o.id === e.id) continue;
        const pts = m.edges.get(o.id)!.points;
        for (let i = 1; i < pts.length; i++)
          if (crosses(pts[i - 1]!, pts[i]!, label)) problems.push(`${e.id} on ${o.id}'s line`);
        // The marker: its length back along the last run, its width across.
        const end = pts.at(-1)!;
        const prev = pts.at(-2)!;
        const len = Math.hypot(prev.x - end.x, prev.y - end.y);
        const tip = {
          x: end.x + ((prev.x - end.x) / len) * 5,
          y: end.y + ((prev.y - end.y) / len) * 5,
        };
        if (crosses(tip, tip, label) || overlapsRect(label, around(tip, 10, 10)))
          problems.push(`${e.id} on ${o.id}'s marker`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('places a 0×0 edge label (finding 2)', () => {
    const g = graph({
      nodes: [node('a'), node('b')],
      edges: [{ ...edge('a', 'b'), label: { width: 0, height: 0 } }],
    });
    const m = compass(g);
    expect(m.edges.get('a-b')!.label).toBeDefined();
    expect(validateLayout(g, m)).toEqual([]);
  });

  it('refuses non-finite sizes and spacings the way `layered` does (findings 3, 4)', () => {
    const base = { nodes: [node('a'), node('b')], edges: [edge('a', 'b')] };
    const bad: Partial<LayoutGraph>[] = [
      { groups: [{ id: 'g', padding: pad, title: { width: NaN, height: 10 } }] },
      { groups: [{ id: 'g', padding: pad, title: { width: 10, height: Infinity } }] },
      { ...base, edges: [{ ...edge('a', 'b'), minLen: NaN }] },
      { ...base, edges: [{ ...edge('a', 'b'), startMarker: { length: NaN, width: 1 } }] },
      { ...base, edges: [{ ...edge('a', 'b'), endMarker: { length: 1, width: -1 } }] },
      { spacing: { node: NaN, rank: 1, edge: 1 } },
      { spacing: { node: 1, rank: -1, edge: 1 } },
      { spacing: { node: 1, rank: 1, edge: Infinity } },
      { headRoom: NaN },
    ];
    for (const b of bad) expect(() => compass(graph(b)), JSON.stringify(b)).toThrow(RangeError);
  });

  it('drops the parent of every group on a parent cycle (finding 6)', () => {
    const g = graph({
      nodes: [node('a', { parent: 'A' }), node('b', { parent: 'B' })],
      groups: [
        { id: 'A', parent: 'B', padding: pad },
        { id: 'B', parent: 'A', padding: pad },
      ],
    });
    const m = compass(g);
    const A = m.groups.get('A')!;
    const B = m.groups.get('B')!;
    expect(overlapsRect(around(A, A.width, A.height), around(B, B.width, B.height))).toBe(false);
  });

  it('refuses a side it does not know (finding 7)', () => {
    const g = graph({
      nodes: [node('a'), node('b')],
      edges: [{ ...edge('a', 'b'), sides: { source: 'up' as Side } }],
    });
    expect(() => compass(g)).toThrow(RangeError);
  });
});

/** Each run of `id`'s route that crosses a node other than its ends, as `run k x node`. */
function runsOnNodes(g: LayoutGraph, m: ReturnType<typeof compass>, id: string): string[] {
  const e = g.edges.find((x) => x.id === id)!;
  const pts = m.edges.get(id)!.points;
  const out: string[] = [];
  for (let k = 1; k < pts.length; k++) {
    for (const [n, box] of m.nodes) {
      if (n === e.source || n === e.target) continue;
      if (crosses(pts[k - 1]!, pts[k]!, around(box, box.width, box.height)))
        out.push(`run ${k - 1} x ${n}`);
    }
  }
  return out;
}

describe('compass: second sides and detours (#1218, D720)', () => {
  it('honours two links into a rigid group when both sides can hold', () => {
    // The nested Azure fixture in small: `p` and `q` share a group, `a` reaches `p` from its
    // right and `q` from its bottom, and `v`, in a group of its own, reaches `q` from the left.
    const g = graph({
      nodes: [
        node('v', { parent: 'gv' }),
        node('n', { parent: 'ga' }),
        node('a', { parent: 'ga' }),
        node('p', { parent: 'gp' }),
        node('q', { parent: 'gp' }),
      ],
      groups: [
        { id: 'gv', padding: pad },
        { id: 'ga', parent: 'gb', padding: pad },
        { id: 'gp', parent: 'gb', padding: pad },
        { id: 'gb', padding: pad },
      ],
      edges: [
        edge('n', 'a', 'right', 'left'),
        edge('a', 'p', 'right', 'left'),
        edge('a', 'q', 'bottom', 'top'),
        edge('v', 'q', 'right', 'left'),
      ],
    });
    const m = compass(g);
    expect(validateLayout(g, m)).toEqual([]);
    const at = (id: string) => m.nodes.get(id)!;
    expect(at('p').x).toBeGreaterThan(at('a').x);
    expect(at('q').y).toBeGreaterThan(at('a').y);
    expect(at('q').x).toBeGreaterThan(at('v').x);
    expect(runsOnNodes(g, m, 'v-q')).toEqual([]);
    expect(runsOnNodes(g, m, 'a-q')).toEqual([]);
  });

  it('moves a node the way a second, already placed link asks', () => {
    // `b` takes the cell right of `a`, so `c` moves off it; `c:B -- T:b` says above, not below.
    const g = graph({
      nodes: [node('a'), node('b'), node('c')],
      edges: [
        edge('a', 'b', 'right', 'left'),
        edge('a', 'c', 'right', 'left'),
        edge('c', 'b', 'bottom', 'top'),
      ],
    });
    const m = compass(g);
    expect(validateLayout(g, m)).toEqual([]);
    const at = (id: string) => m.nodes.get(id)!;
    expect(at('c').x).toBeGreaterThan(at('a').x);
    expect(at('b').y).toBeGreaterThan(at('c').y);
  });

  it('keeps the first link’s place when two links cannot both hold', () => {
    // `p` is right of `y` by one link and left of `x`, which is left of `y`, by the other.
    const g = graph({
      nodes: [node('x'), node('y'), node('p')],
      edges: [
        edge('x', 'y', 'right', 'left'),
        edge('x', 'p', 'left', 'right'),
        edge('y', 'p', 'right', 'left'),
      ],
    });
    const m = compass(g);
    expect(validateLayout(g, m)).toEqual([]);
    const at = (id: string) => m.nodes.get(id)!;
    expect(at('p').x).toBeLessThan(at('x').x);
    expect(at('p').y).toBe(at('x').y);
  });

  it('keeps a node under the link that placed it when two links tie for its column (#9426)', () => {
    // `d2` is under `db` and under `s`, which sit side by side. Of the two, it stays under `db`,
    // whose link places it first, as v12 did, so `d1` gets the cell under `s` its own link asks.
    const g = graph({
      nodes: [node('db'), node('d1'), node('d2'), node('s')],
      edges: [
        edge('db', 's', 'left', 'right'),
        edge('d1', 's', 'top', 'bottom'),
        edge('d2', 'db', 'top', 'bottom'),
        edge('d2', 's', 'top', 'bottom'),
      ],
    });
    const m = compass(g);
    expect(validateLayout(g, m)).toEqual([]);
    const at = (id: string) => m.nodes.get(id)!;
    expect(at('s').x).toBeLessThan(at('db').x);
    expect(at('d1').x).toBe(at('s').x);
    expect(at('d2').x).toBe(at('db').x);
    expect(at('d1').y).toBe(at('d2').y);
    expect(at('d1').y).toBeGreaterThan(at('s').y);
    expect(m.edges.get('d1-s')!.points).toHaveLength(2);
    expect(m.edges.get('d2-db')!.points).toHaveLength(2);
  });

  it('keeps every run of a detoured route off the nodes it does not end on', () => {
    // `n3` and `n2` stack left of `n1`, so the like-side edge to `n3` came back across `n2`.
    const g = graph({
      nodes: [node('n0'), node('n1'), node('n2'), node('n3')],
      edges: [
        edge('n3', 'n1', 'top', 'right'),
        edge('n1', 'n0', 'top', 'bottom'),
        edge('n1', 'n3', 'left', 'left'),
        edge('n1', 'n2', 'left', 'left'),
      ],
    });
    const m = compass(g);
    expect(validateLayout(g, m)).toEqual([]);
    for (const e of g.edges) expect(runsOnNodes(g, m, e.id), e.id).toEqual([]);
  });
});

function overlapsRect(a: Rect, b: Rect): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

describe('compass: overlapping routes are drawn apart (#1176, D721)', () => {
  it('draws a group edge beside the junction edges between the same services', () => {
    // The #1176 repro: `j1` sits in the cell between `s1` and `s4`, so all three edges were
    // straight on one line and the group edge ran through the junction.
    const g = graph({
      nodes: [
        node('s1', { parent: 'a' }),
        node('s4', { parent: 'b' }),
        node('j1', { width: 80, height: 80, shape: 'junction' }),
      ],
      groups: [
        { id: 'a', padding: pad },
        { id: 'b', padding: pad },
      ],
      edges: [
        edge('j1', 's1', 'left', 'right'),
        edge('j1', 's4', 'right', 'left'),
        { ...edge('s1', 's4', 'right', 'left'), border: { source: true, target: true } },
      ],
    });
    const m = compass(g);
    expect(validateLayout(g, m)).toEqual([]);
    expect(sharedRuns(g, m)).toEqual([]);
    for (const e of g.edges) expect(runsOnNodes(g, m, e.id), e.id).toEqual([]);
    // The junction edges keep v12's straight look; the group edge moves along the two borders.
    expect(m.edges.get('j1-s1')!.points).toHaveLength(2);
    expect(m.edges.get('j1-s4')!.points).toHaveLength(2);
    const ge = m.edges.get('s1-s4')!.points;
    expect(ge).toHaveLength(2);
    const [ga, gb] = [m.groups.get('a')!, m.groups.get('b')!];
    expect(ge[0]!.x).toBe(ga.x + ga.width / 2);
    expect(ge[1]!.x).toBe(gb.x - gb.width / 2);
    expect(ge[0]!.y).not.toBe(m.edges.get('j1-s1')!.points[0]!.y);
  });

  it('never moves a node end off its icon onto the label below it', () => {
    // Service-like nodes: an 80 px icon on top (anchorY 40), a 20 px label under it. Offsetting
    // `a:R -- L:b` below the 60 px junction between them would put its ends at y 82, on the
    // labels. A node's side ends stay where the node meets them.
    const g = graph({
      nodes: [
        node('a'),
        node('j', { width: 60, height: 60, anchorY: 30, shape: 'junction' }),
        node('b'),
      ],
      edges: [
        edge('a', 'j', 'right', 'left'),
        edge('j', 'b', 'right', 'left'),
        edge('a', 'b', 'right', 'left'),
      ],
      align: [{ axis: 'row', members: ['a', 'j', 'b'] }],
    });
    const m = compass(g);
    expect(validateLayout(g, m)).toEqual([]);
    const pts = m.edges.get('a-b')!.points;
    for (const [id, p] of [
      ['a', pts[0]!],
      ['b', pts.at(-1)!],
    ] as const) {
      const n = m.nodes.get(id)!;
      const top = n.y - n.height / 2;
      expect(p.y, id).toBeGreaterThanOrEqual(top);
      expect(p.y, id).toBeLessThanOrEqual(top + 80);
    }
  });

  it('keeps a later edge from a port apart from a route that was folded off that port', () => {
    // `s1-s4` is folded below `j1` along the two group borders, so it no longer leaves the port
    // on `a`'s border that `s1-s5` leaves. The two share no drawn end, so they are no bundle:
    // `s1-s5` is drawn beside `s1-s4`, not along it.
    const g = graph({
      nodes: [
        node('s1', { parent: 'a' }),
        node('s4', { parent: 'b' }),
        node('s5', { parent: 'b' }),
        node('j1', { width: 80, height: 80, shape: 'junction' }),
      ],
      groups: [
        { id: 'a', padding: pad },
        { id: 'b', padding: pad },
      ],
      edges: [
        edge('j1', 's1', 'left', 'right'),
        edge('j1', 's4', 'right', 'left'),
        edge('s4', 's5', 'bottom', 'top'),
        { ...edge('s1', 's4', 'right', 'left'), border: { source: true, target: true } },
        { ...edge('s1', 's5', 'right', 'left'), border: { source: true, target: true } },
      ],
    });
    const m = compass(g);
    expect(validateLayout(g, m)).toEqual([]);
    expect(sharedRuns(g, m)).toEqual([]);
    for (const e of g.edges) expect(runsOnNodes(g, m, e.id), e.id).toEqual([]);
  });

  it('takes a one-bend route that would cross a node around it', () => {
    // `b` sits right of `a` and above `d`, so `a:R -- T:d` ran through `b` and along `b`'s edges.
    const g = graph({
      nodes: [node('a'), node('b'), node('c'), node('d')],
      edges: [
        edge('b', 'a', 'left', 'right'),
        edge('b', 'c', 'right', 'left'),
        edge('b', 'd', 'bottom', 'top'),
        edge('a', 'c', 'right', 'left'),
        edge('a', 'd', 'right', 'top'),
      ],
    });
    const m = compass(g);
    expect(validateLayout(g, m)).toEqual([]);
    for (const e of g.edges) expect(runsOnNodes(g, m, e.id), e.id).toEqual([]);
    expect(sharedRuns(g, m)).toEqual([]);
  });

  it('draws a repeated edge between the same two sides apart from the first', () => {
    const g = graph({
      nodes: [node('a'), node('b')],
      edges: [edge('a', 'b', 'right', 'left'), { ...edge('b', 'a', 'left', 'right'), id: 'back' }],
    });
    const m = compass(g);
    expect(validateLayout(g, m)).toEqual([]);
    expect(m.edges.get('a-b')!.points).toHaveLength(2);
    // Only the stubs at the two shared ports may run together.
    expect(sharedRuns(g, m, METRICS.stub)).toEqual([]);
  });

  it('keeps a straight route straight when no offset clears it', () => {
    // `b` sits between `a` and `c`, as tall as both, so `a:R -- L:c` has nowhere to go aside.
    const g = graph({
      nodes: [node('a'), node('b'), node('c')],
      edges: [
        edge('a', 'b', 'right', 'left'),
        edge('b', 'c', 'right', 'left'),
        edge('a', 'c', 'right', 'left'),
      ],
      align: [{ axis: 'row', members: ['a', 'b', 'c'] }],
    });
    const m = compass(g);
    expect(validateLayout(g, m)).toEqual([]);
    expect(m.edges.get('a-c')!.points).toHaveLength(2);
  });

  it.each([
    ['left', 'right', 'last'],
    ['right', 'left', 'last'],
    ['left', 'right', 'first'],
    ['right', 'left', 'first'],
  ] as const)(
    'moves a bent route off the straight edges it would join at both its ports: db %s to s %s, bent edge %s (#9426, D955)',
    (dbSide, sSide, bentAt) => {
      // `s` and `db` on top, `d1` under `s` and `d2` under `db`. `d2`'s line to `s` needs two
      // bends, and from both of its ports it would run along a straight edge: `d2`–`db` and
      // `d1`–`s`. Mirrored, the slide's tie-break must still turn inward (elbow points repeat);
      // listed before the straight edges, the bent one must still see them.
      const bentEdge = edge('d2', 's', 'top', 'bottom');
      const others = [
        edge('db', 's', dbSide, sSide),
        edge('d1', 's', 'top', 'bottom'),
        edge('d2', 'db', 'top', 'bottom'),
      ];
      const g = graph({
        nodes: [node('db'), node('d1'), node('d2'), node('s')],
        edges: bentAt === 'first' ? [bentEdge, ...others] : [...others, bentEdge],
      });
      const m = compass(g);
      expect(validateLayout(g, m)).toEqual([]);
      const at = (id: string) => m.edges.get(id)!.points;
      const bent = at('d2-s');
      expect(bent).toHaveLength(4);
      for (const id of ['d1-s', 'd2-db']) {
        expect(at(id), id).toHaveLength(2);
        for (let i = 1; i < bent.length; i++)
          expect(along([bent[i - 1]!, bent[i]!], [at(id)[0]!, at(id)[1]!]), id).toBe(0);
      }
      // Each end stays on its side, inside its straight neighbour's line: the route does not
      // cross the edges it moved off.
      const s = m.nodes.get('s')!;
      const db = m.nodes.get('db')!;
      const inward = Math.sign(s.x - db.x);
      expect(Math.sign(bent[0]!.x - db.x)).toBe(inward);
      expect(Math.sign(bent.at(-1)!.x - s.x)).toBe(-inward);
    }
  );

  it('keeps a fan into one port bundled when its bent edges join a straight one at one end only', () => {
    // Three sources in a row over `p`: the outer two bend into `p`'s top, where the middle one
    // runs straight in. A bundle at one port stays a bundle (D721).
    const g = graph({
      nodes: [node('a'), node('b'), node('c'), node('p')],
      edges: [
        edge('a', 'b', 'right', 'left'),
        edge('b', 'c', 'right', 'left'),
        edge('b', 'p', 'bottom', 'top'),
        edge('a', 'p', 'bottom', 'top'),
        edge('c', 'p', 'bottom', 'top'),
      ],
    });
    const m = compass(g);
    expect(validateLayout(g, m)).toEqual([]);
    const tip = (id: string) => m.edges.get(id)!.points.at(-1)!;
    expect(tip('a-p')).toEqual(tip('b-p'));
    expect(tip('c-p')).toEqual(tip('b-p'));
  });

  it('keeps edges into one port together, and routes with no overlap as they were', () => {
    const g = graph({
      nodes: [node('a'), node('b'), node('c'), node('d')],
      edges: [
        edge('a', 'b', 'right', 'left'),
        edge('c', 'b', 'right', 'left'),
        edge('d', 'b', 'right', 'left'),
      ],
      align: [{ axis: 'column', members: ['a', 'c', 'd'] }],
    });
    const m = compass(g);
    expect(validateLayout(g, m)).toEqual([]);
    for (const e of g.edges) expect(m.edges.get(e.id)!.points.length, e.id).toBeLessThanOrEqual(4);
  });
});

/**
 * Pairs of edges whose routes run together along one line for more than `corner` px. Edges that
 * share exactly one end point (a bundle into or out of one port) may.
 */
function sharedRuns(g: LayoutGraph, m: ReturnType<typeof compass>, corner = 1): string[] {
  const out: string[] = [];
  const pts = g.edges.map((e) => m.edges.get(e.id)!.points);
  const same = (p: Pt, q: Pt): boolean => Math.abs(p.x - q.x) < 0.5 && Math.abs(p.y - q.y) < 0.5;
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const [p, q] = [pts[i]!, pts[j]!];
      const ends = [p[0]!, p.at(-1)!].filter((u) => [q[0]!, q.at(-1)!].some((v) => same(u, v)));
      if (ends.length === 1) continue;
      for (let a = 1; a < p.length; a++) {
        for (let b = 1; b < q.length; b++) {
          const len = along([p[a - 1]!, p[a]!], [q[b - 1]!, q[b]!]);
          if (len > corner) out.push(`${g.edges[i]!.id} & ${g.edges[j]!.id}: ${len}`);
        }
      }
    }
  }
  return out;
}

interface Pt {
  x: number;
  y: number;
}

/** How far two axis-aligned segments run along one line together, 0 when they do not. */
function along([p0, p1]: [Pt, Pt], [q0, q1]: [Pt, Pt]): number {
  const overlap = (a0: number, a1: number, b0: number, b1: number): number =>
    Math.min(Math.max(a0, a1), Math.max(b0, b1)) - Math.max(Math.min(a0, a1), Math.min(b0, b1));
  const flat = [p0.y - p1.y, q0.y - q1.y, p0.y - q0.y].every((d) => Math.abs(d) < 0.5);
  if (flat) return Math.max(0, overlap(p0.x, p1.x, q0.x, q1.x));
  const upright = [p0.x - p1.x, q0.x - q1.x, p0.x - q0.x].every((d) => Math.abs(d) < 0.5);
  return upright ? Math.max(0, overlap(p0.y, p1.y, q0.y, q1.y)) : 0;
}
