/**
 * The `grid` engine's router (D877, mermaid-js/mermaid-v13#1651) at the engine's seam,
 * `LayoutGraph` → `LayoutModel`. The cases are those of develop a9d92c6abe's
 * `layout-algorithms/grid/router.spec.ts` by timmy-wright, re-expressed on the layout contract:
 * where develop read `edge.points` of its `LayoutData`, these read `LayoutModel.edges`. Cases
 * that pin develop's own router internals (its topology, its overlay, its legacy router and
 * their counters) have no counterpart at this seam; the PR lists them.
 */
import { describe, expect, it } from 'vitest';
import { MermaidError } from '@mermaid-js/core';
import type { LayoutModel } from '@mermaid-js/core/layout';
import {
  bends,
  edge,
  graph,
  group,
  issues,
  lay,
  leaf,
  points,
  rect,
  rightAngled,
  through,
  together,
} from './router.fixtures.ts';

const routes = (model: LayoutModel): Record<string, unknown> =>
  Object.fromEntries([...model.edges].map(([id, e]) => [id, e.points]));

describe('grid router: between boxes', () => {
  const three = (ids: [string, string][]) =>
    graph(
      [
        leaf('A', { row: 1, column: 1 }),
        leaf('C', { row: 2, column: 1 }),
        leaf('D', { row: 1, column: 3 }),
      ],
      ids.map(([s, t]) => edge(`${s}-${t}`, s, t))
    );
  const spacing = { columns: 3, rowGap: 45, columnGap: 55 };

  it('keeps an aligned edge straight and brings a diagonal edge into another side', () => {
    const g = three([
      ['A', 'D'],
      ['C', 'D'],
    ]);
    const { model } = lay(g, spacing);
    const aligned = points(model, 'A-D');
    const diagonal = points(model, 'C-D');
    const d = rect(model, 'D');
    expect(aligned).toHaveLength(2);
    expect(aligned[0]![1]).toBe(aligned[1]![1]);
    expect(diagonal.at(-1)![1]).toBe(d.y1);
    expect(diagonal.at(-2)![1]).toBeGreaterThan(d.y1);
    expect(model.edges.get('C-D')!.ports.target).toBe('bottom');
    expect(issues(g, model)).toEqual([]);
  });

  it('routes the same whichever order the edges are given in', () => {
    const one = lay(
      three([
        ['A', 'D'],
        ['C', 'D'],
      ]),
      spacing
    ).model;
    const other = lay(
      three([
        ['C', 'D'],
        ['A', 'D'],
      ]),
      spacing
    ).model;
    expect(routes(other)).toEqual(routes(one));
  });

  it.each([2, 3])(
    'lets an edge out of the side another edge comes into, 24 px apart (E in row %i)',
    (row) => {
      const g = graph(
        [
          leaf('A', { row: 1, column: 1 }),
          leaf('B', { row: 1, column: 2 }),
          leaf('C', { row: 2, column: 1 }),
          leaf('D', { row: 1, column: 3 }),
          leaf('E', { row, column: 3 }),
        ],
        [
          edge('A-B', 'A', 'B'),
          edge('A-C', 'A', 'C'),
          edge('B-D', 'B', 'D'),
          edge('C-D', 'C', 'D'),
          edge('D-E', 'D', 'E'),
        ]
      );
      const { model } = lay(g, spacing);
      const d = rect(model, 'D');
      const incoming = points(model, 'C-D');
      const outgoing = points(model, 'D-E');
      expect(Math.min(...incoming.map(([, y]) => y))).toBeGreaterThanOrEqual(d.y0);
      expect(incoming.at(-1)![1]).toBe(d.y1);
      expect(outgoing[0]![1]).toBe(d.y1);
      expect(outgoing.every(([x]) => x === outgoing[0]![0])).toBe(true);
      expect(Math.abs(incoming.at(-1)![0] - outgoing[0]![0])).toBeGreaterThanOrEqual(24);
      expect(issues(g, model)).toEqual([]);
    }
  );

  it('keeps a straight edge in a gap shorter than two approaches', () => {
    const g = graph(
      [
        leaf('A', { row: 1, column: 1, horizontalAlign: 'left' }),
        leaf('B', { row: 1, column: 1, horizontalAlign: 'center' }),
        leaf('D', { row: 1, column: 2 }),
      ],
      [edge('A-B', 'A', 'B'), edge('A-D', 'A', 'D')]
    );
    const { model } = lay(g, { cellGap: 18, rowGap: 55, columnGap: 80 });
    const straight = points(model, 'A-B');
    expect(straight).toHaveLength(2);
    expect(straight[0]![0]).toBe(straight[1]![0]);
  });

  it('routes around a box on the straight line between two boxes', () => {
    const g = graph(
      [
        leaf('A', { row: 1, column: 1 }),
        leaf('C', { row: 2, column: 1 }),
        leaf('B', { row: 1, column: 2 }),
        leaf('D', { row: 1, column: 3 }),
      ],
      [edge('A-D', 'A', 'D'), edge('C-D', 'C', 'D')]
    );
    const { model } = lay(g, spacing);
    expect(bends(points(model, 'A-D'))).toBeGreaterThan(0);
    expect(issues(g, model)).toEqual([]);
  });

  it.each([
    [80, 40],
    [100, 40],
    [120, 60],
  ])('keeps two crossing diagonal edges off one line (%i by %i nodes)', (width, height) => {
    const size = { width, height };
    const g = graph(
      [
        leaf('tl', { row: 1, column: 1 }, undefined, size),
        leaf('tr', { row: 1, column: 2 }, undefined, size),
        leaf('bl', { row: 2, column: 1 }, undefined, size),
        leaf('br', { row: 2, column: 2 }, undefined, size),
      ],
      [edge('e1', 'tl', 'br'), edge('e2', 'tr', 'bl')]
    );
    const { model } = lay(g);
    expect(rightAngled(points(model, 'e1')) && rightAngled(points(model, 'e2'))).toBe(true);
    expect(together(points(model, 'e1'), points(model, 'e2'))).toBe(0);
    expect(issues(g, model)).toEqual([]);
  });

  it('crosses two diagonal edges at right angles and never runs them side by side', () => {
    const size = { width: 90, height: 54 };
    const g = graph(
      [
        leaf('tl', { row: 1, column: 1 }, undefined, size),
        leaf('tr', { row: 1, column: 3 }, undefined, size),
        leaf('bl', { row: 3, column: 1 }, undefined, size),
        leaf('br', { row: 3, column: 3 }, undefined, size),
      ],
      [edge('e1', 'tl', 'br'), edge('e2', 'tr', 'bl')]
    );
    const { model } = lay(g);
    expect(together(points(model, 'e1'), points(model, 'e2'), 24, true)).toBeLessThanOrEqual(0);
    expect(issues(g, model)).toEqual([]);
  });

  it('takes the short straight way through free cells', () => {
    const g = graph(
      [
        leaf('A', { row: 1, column: 1 }),
        leaf('B', { row: 1, column: 4 }),
        leaf('C', { row: 2, column: 2 }),
      ],
      [edge('A-B', 'A', 'B')]
    );
    const { model } = lay(g);
    expect(points(model, 'A-B')).toHaveLength(2);
  });

  it('does not keep apart edges on opposite sides of one node', () => {
    const g = graph(
      [
        leaf('L', { row: 1, column: 1 }),
        leaf('M', { row: 1, column: 2 }),
        leaf('R', { row: 1, column: 3 }),
      ],
      [edge('L-M', 'L', 'M'), edge('M-R', 'M', 'R')]
    );
    const { model } = lay(g);
    expect(points(model, 'L-M')).toHaveLength(2);
    expect(points(model, 'M-R')).toHaveLength(2);
    expect(points(model, 'L-M')[0]![1]).toBe(points(model, 'M-R')[0]![1]);
  });

  it('treats a node of any shape as its measured box', () => {
    const g = graph(
      [
        leaf('A', { row: 1, column: 1 }),
        {
          ...leaf('B', { row: 1, column: 2 }, undefined, { width: 90, height: 90 }),
          shape: 'diamond',
        },
        leaf('C', { row: 1, column: 3 }),
      ],
      [edge('A-C', 'A', 'C')]
    );
    const { model } = lay(g);
    expect(bends(points(model, 'A-C'))).toBeGreaterThan(0);
    expect(issues(g, model)).toEqual([]);
  });
});

describe('grid router: parallel and reverse edges', () => {
  const pair = () =>
    graph(
      [leaf('a', { row: 1, column: 1 }), leaf('b', { row: 1, column: 2 })],
      [
        edge('e1', 'a', 'b'),
        edge('e2', 'a', 'b'),
        edge('e3', 'a', 'b'),
        edge('e4', 'b', 'a'),
        edge('loop-1', 'a', 'a'),
        edge('loop-2', 'a', 'a'),
      ]
    );

  it('gives a bundle lanes 8 px apart about the middle, with ports of their own', () => {
    const g = pair();
    const { model } = lay(g, { rowGap: 40, columnGap: 60 });
    const bundle = ['e1', 'e2', 'e3', 'e4'].map((id) => points(model, id));
    const middle = model.nodes.get('a')!.y;
    const lanes = bundle.map((route) => route[0]![1] - middle).sort((x, y) => x - y);
    expect(lanes).toEqual([-12, -4, 4, 12]);
    for (const route of bundle) expect(route).toHaveLength(2);
    expect(new Set(bundle.map((route) => String(route[0]))).size).toBe(4);
    expect(new Set(bundle.map((route) => String(route.at(-1)))).size).toBe(4);
    expect(points(model, 'loop-1')).not.toEqual(points(model, 'loop-2'));
    expect(issues(g, model)).toEqual([]);
    expect(routes(lay(pair(), { rowGap: 40, columnGap: 60 }).model)).toEqual(routes(model));
  });

  it('routes a bundle of four past a box in its way, no two routes on one line', () => {
    const g = graph(
      [
        leaf('a', { row: 1, column: 1 }),
        leaf('blocker', { row: 1, column: 2 }, undefined, { width: 80, height: 8 }),
        leaf('b', { row: 1, column: 3 }),
      ],
      [edge('e1', 'a', 'b'), edge('e2', 'a', 'b'), edge('e3', 'a', 'b'), edge('e4', 'b', 'a')]
    );
    const { model } = lay(g, { rowGap: 40, columnGap: 60 });
    const bundle = ['e1', 'e2', 'e3', 'e4'].map((id) => points(model, id));
    expect(issues(g, model)).toEqual([]);
    expect(new Set(bundle.map((route) => JSON.stringify(route))).size).toBe(4);
    for (const [i, first] of bundle.entries()) {
      for (const second of bundle.slice(i + 1)) {
        expect(together(first, second, 0.5, true)).toBeLessThan(8);
      }
    }
  });

  it('routes more parallel edges than a side has lanes for, each at its own port (D877)', () => {
    const g = graph(
      [
        leaf('a', { row: 1, column: 1 }, undefined, { width: 40, height: 24 }),
        leaf('b', { row: 1, column: 2 }, undefined, { width: 40, height: 24 }),
      ],
      Array.from({ length: 10 }, (_, i) => edge(`e${i}`, 'a', 'b'))
    );
    const { model, warnings } = lay(g, { rowGap: 0, columnGap: 12 });
    expect(warnings).toEqual([]);
    expect(issues(g, model)).toEqual([]);
    expect(new Set([...model.edges.values()].map((e) => JSON.stringify(e.points))).size).toBe(10);
  });

  it('routes an edge at a node with more edges than its sides have room to keep apart', () => {
    const around = [
      [1, 1],
      [1, 2],
      [1, 3],
      [2, 1],
      [2, 3],
      [3, 1],
      [3, 2],
      [3, 3],
    ] as const;
    const g = graph(
      [
        leaf('hub', { row: 2, column: 2 }, undefined, { width: 30, height: 20 }),
        ...around.map(([row, column], i) => leaf(`n${i}`, { row, column })),
      ],
      around.flatMap((_, i) => [edge(`out${i}`, 'hub', `n${i}`), edge(`in${i}`, `n${i}`, 'hub')])
    );
    const { model } = lay(g);
    expect(issues(g, model)).toEqual([]);
  });
});

describe('grid router: groups', () => {
  it('keeps two edges into one group off one line', () => {
    const g = graph(
      [
        leaf('C', { row: 1, column: 1 }),
        leaf('D', { row: 1, column: 1 }, 'Nested'),
        leaf('E', { row: 2, column: 1 }, 'Nested'),
      ],
      [edge('C-D', 'C', 'D'), edge('C-E', 'C', 'E')],
      [group('Nested', { row: 2, column: 1 })]
    );
    const { model } = lay(g, { rowGap: 45, columnGap: 70 });
    expect(issues(g, model)).toEqual([]);
    expect(together(points(model, 'C-D'), points(model, 'C-E'))).toBe(0);
    expect(points(model, 'C-D')[0]).not.toEqual(points(model, 'C-E')[0]);
  });

  it('keeps routes into a group 6 px or more from its title, on a line beside it', () => {
    // Fixture 12: both boxes of the group are right below its title.
    const g = graph(
      [
        leaf('C', { row: 1, column: 1 }),
        leaf('D', { row: 1, column: 1 }, 'Nested'),
        leaf('E', { row: 2, column: 1 }, 'Nested'),
      ],
      [edge('C-D', 'C', 'D'), edge('C-E', 'C', 'E')],
      [group('Nested', { row: 2, column: 1 })]
    );
    const { model } = lay(g);
    expect(issues(g, model)).toEqual([]);
    const at = model.groups.get('Nested')!.title;
    const size = g.groups[0]!.title!;
    // A hair less than the room, so that a route on its edge passes.
    const room = 6 - 1e-6;
    const wall = {
      x0: at.x - size.width / 2 - room,
      y0: at.y - size.height / 2 - room,
      x1: at.x + size.width / 2 + room,
      y1: at.y + size.height / 2 + room,
    };
    for (const e of g.edges) expect(through(points(model, e.id), wall)).toBe(false);
    // The edge to the box under the title still comes in from above, beside the title.
    expect(model.edges.get('C-D')!.ports).toEqual({ source: 'bottom', target: 'top' });
    expect(bends(points(model, 'C-D'))).toBe(0);
  });

  it.each([{}, { rowGap: 45, columnGap: 70 }])(
    'keeps edges fanning out of one group off each other with spacing %j',
    (section) => {
      const g = graph(
        [
          leaf('A', { row: 1, column: 1 }, 'G'),
          leaf('B', { row: 2, column: 1 }, 'G'),
          leaf('C', { row: 1, column: 2 }),
          leaf('D', { row: 2, column: 2 }),
          leaf('E', { row: 3, column: 2 }),
        ],
        [edge('A-E', 'A', 'E'), edge('B-D', 'B', 'D'), edge('A-C', 'A', 'C')],
        [group('G', { row: 1, column: 1 })]
      );
      const { model } = lay(g, section);
      expect(issues(g, model)).toEqual([]);
      const all = ['A-E', 'B-D', 'A-C'].map((id) => points(model, id));
      for (const [i, first] of all.entries()) {
        for (const second of all.slice(i + 1)) expect(together(first, second)).toBe(0);
      }
    }
  );

  it('keeps edges from two members to one outside node off one line', () => {
    const g = graph(
      [
        leaf('A', { row: 1, column: 1 }, 'G'),
        leaf('B', { row: 1, column: 2 }, 'G'),
        leaf('C', { row: 2, column: 2 }),
      ],
      [edge('A-C', 'A', 'C'), edge('B-C', 'B', 'C')],
      [group('G', { row: 1, column: 1 })]
    );
    const { model } = lay(g);
    expect(issues(g, model)).toEqual([]);
    expect(together(points(model, 'A-C'), points(model, 'B-C'))).toBe(0);
  });

  it('keeps crossing edges between two groups off one line', () => {
    const g = graph(
      [
        leaf('A', { row: 1, column: 1 }, 'G'),
        leaf('B', { row: 1, column: 2 }, 'G'),
        leaf('C', { row: 1, column: 1 }, 'H'),
        leaf('D', { row: 1, column: 2 }, 'H'),
      ],
      [edge('A-D', 'A', 'D'), edge('B-C', 'B', 'C')],
      [group('G', { row: 1, column: 1 }), group('H', { row: 2, column: 2 })]
    );
    const { model } = lay(g);
    expect(issues(g, model)).toEqual([]);
    expect(together(points(model, 'A-D'), points(model, 'B-C'))).toBe(0);
  });

  it('runs an edge into a nested group level with its two ends', () => {
    const g = graph(
      [
        leaf('C', { row: 1, column: 1 }),
        leaf('D', { row: 1, column: 1 }, 'Nested'),
        leaf('E', { row: 2, column: 1 }, 'Nested'),
      ],
      [edge('C-D', 'C', 'D'), edge('C-E', 'C', 'E')],
      [group('Work', { row: 1, column: 2 }), group('Nested', { row: 2, column: 1 }, 'Work')]
    );
    const { model } = lay(g, { rowGap: 45, columnGap: 70 });
    expect(issues(g, model)).toEqual([]);
    expect(together(points(model, 'C-D'), points(model, 'C-E'))).toBe(0);
    const ys = points(model, 'C-D').map(([, y]) => y);
    const ends = [rect(model, 'C'), rect(model, 'D')];
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(Math.min(...ends.map((r) => r.y0)));
    expect(Math.max(...ys)).toBeLessThanOrEqual(Math.max(...ends.map((r) => r.y1)));
  });

  it('takes one jog from a nested group to a box in another group', () => {
    const g = graph(
      [
        leaf('D', { row: 1, column: 1 }, 'Nested'),
        leaf('E', { row: 2, column: 1 }, 'Nested'),
        leaf('F', { row: 1, column: 1 }, 'Output'),
      ],
      [edge('D-F', 'D', 'F'), edge('E-F', 'E', 'F')],
      [
        group('Work', { row: 1, column: 2 }),
        group('Nested', { row: 2, column: 1 }, 'Work'),
        group('Output', { row: 1, column: 3 }),
      ]
    );
    const { model } = lay(g, { rowGap: 45, columnGap: 70 });
    expect(issues(g, model)).toEqual([]);
    for (const id of ['D-F', 'E-F']) expect(bends(points(model, id))).toBeLessThanOrEqual(2);
  });

  it.each([
    ['a group to its member', 'g', 'member'],
    ['a member to its group', 'member', 'g'],
    ['an outside node to a member', 'outside', 'member'],
    ['an outside node to a group', 'outside', 'g'],
    ['a group to an outside node', 'g', 'outside'],
  ])('routes %s', (_name, source, target) => {
    const g = graph(
      [leaf('member', { row: 1, column: 1 }, 'g'), leaf('outside', { row: 1, column: 2 })],
      [edge('e', source, target)],
      [group('g', { row: 1, column: 1 })]
    );
    const { model } = lay(g, { rowGap: 40, columnGap: 40 });
    expect(rightAngled(points(model, 'e'))).toBe(true);
    expect(issues(g, model)).toEqual([]);
  });

  it('keeps the two ways of a reverse pair apart across group borders', () => {
    const g = graph(
      [leaf('a', { row: 1, column: 1 }, 'left'), leaf('b', { row: 1, column: 1 }, 'right')],
      [edge('there', 'a', 'b'), edge('back', 'b', 'a')],
      [group('left', { row: 1, column: 1 }), group('right', { row: 1, column: 2 })]
    );
    const { model } = lay(g);
    expect(issues(g, model)).toEqual([]);
    expect(together(points(model, 'there'), points(model, 'back'), 7.5, true)).toBe(0);
  });

  it('keeps ports off a group title and off the corners', () => {
    const g = graph(
      [
        leaf('above', { row: 1, column: 1 }),
        leaf('member', { row: 1, column: 1 }, 'g'),
        leaf('beside', { row: 2, column: 2 }),
      ],
      [edge('down', 'above', 'g'), edge('across', 'beside', 'g')],
      [group('g', { row: 2, column: 1 })]
    );
    const { model } = lay(g);
    expect(issues(g, model)).toEqual([]);
    const box = rect(model, 'g');
    for (const id of ['down', 'across']) {
      const [x, y] = points(model, id).at(-1)!;
      const onUpright = x === box.x0 || x === box.x1;
      const fromCorner = onUpright
        ? Math.min(y - box.y0, box.y1 - y)
        : Math.min(x - box.x0, box.x1 - x);
      expect(fromCorner).toBeGreaterThanOrEqual(6);
    }
  });

  it('routes between items stacked in one cell around the item between them', () => {
    const g = graph(
      [
        leaf('top', { row: 1, column: 1 }),
        leaf('mid', { row: 1, column: 1 }),
        leaf('low', { row: 1, column: 1 }),
      ],
      [edge('top-low', 'top', 'low')]
    );
    const { model } = lay(g);
    expect(issues(g, model)).toEqual([]);
    expect(bends(points(model, 'top-low'))).toBeGreaterThan(0);
  });

  it('routes every edge of a diagram with nested groups, whatever cells they are in', () => {
    for (let shift = 0; shift < 4; shift++) {
      const g = graph(
        [
          leaf('a', { row: 1, column: 1 }, 'inner'),
          leaf('b', { row: 2, column: 1 + (shift % 2) }, 'inner'),
          leaf('c', { row: 1, column: 1 }, 'outer'),
          leaf('d', { row: 1 + shift, column: 3 }),
          leaf('e', { row: 3, column: 1 + shift }),
        ],
        [
          edge('a-d', 'a', 'd'),
          edge('b-e', 'b', 'e'),
          edge('c-a', 'c', 'a'),
          edge('d-inner', 'd', 'inner'),
          edge('e-outer', 'e', 'outer'),
          edge('d-e', 'd', 'e'),
        ],
        [group('outer', { row: 1, column: 1 }), group('inner', { row: 2, column: 1 }, 'outer')]
      );
      expect(issues(g, lay(g).model), `shift ${shift}`).toEqual([]);
    }
  });
});

describe('grid router: self-loops', () => {
  it('routes a self-loop beside a neighbour when the gaps are zero', () => {
    const g = graph(
      [leaf('a', { row: 1, column: 1 }), leaf('b', { row: 1, column: 2 })],
      [edge('loop', 'b', 'b')]
    );
    const { model } = lay(g, { rowGap: 0, columnGap: 0 });
    expect(issues(g, model)).toEqual([]);
  });

  it.each([
    ['edge id', 'owner', 'edge:loaded'],
    ['owner id', 'owner:part', 'loaded'],
  ])('puts a loop on a side no edge uses when the %s has a colon', (_name, owner, id) => {
    const g = graph(
      [leaf('target', { row: 1, column: 1 }), leaf(owner, { row: 1, column: 2 })],
      [edge(id, owner, 'target'), edge('loop', owner, owner)]
    );
    const { model } = lay(g, { columnGap: 80 });
    expect(issues(g, model)).toEqual([]);
    expect(points(model, 'loop')[0]![0]).toBe(rect(model, owner).x1);
  });

  it('gives each of five loops on one node ports of its own', () => {
    const g = graph(
      [leaf('a', { row: 1, column: 1 }, undefined, { width: 800, height: 400 })],
      Array.from({ length: 5 }, (_, i) => edge(`loop-${i}`, 'a', 'a'))
    );
    const { model } = lay(g);
    expect(issues(g, model)).toEqual([]);
    const all = [...model.edges.values()].map((e) => e.points);
    expect(new Set(all.map((p) => JSON.stringify(p))).size).toBe(5);
    expect(new Set(all.flatMap((p) => [p[0]!, p.at(-1)!].map((q) => `${q.x},${q.y}`))).size).toBe(
      10
    );
  });

  it('puts a loop clear of the port an edge has taken', () => {
    const g = graph(
      [
        leaf('above', { row: 1, column: 2 }),
        leaf('left', { row: 2, column: 1 }),
        leaf('hub', { row: 2, column: 2 }),
        leaf('right', { row: 2, column: 3 }),
        leaf('below', { row: 3, column: 2 }),
      ],
      [
        edge('in-top', 'above', 'hub'),
        edge('in-left', 'left', 'hub'),
        edge('out-right', 'hub', 'right'),
        edge('out-bottom', 'hub', 'below'),
        edge('loop', 'hub', 'hub'),
      ]
    );
    const { model } = lay(g, { rowGap: 32, columnGap: 48 });
    expect(issues(g, model)).toEqual([]);
    const loop = points(model, 'loop');
    const taken = ['in-top', 'in-left'].map((id) => points(model, id).at(-1)!);
    taken.push(points(model, 'out-right')[0]!, points(model, 'out-bottom')[0]!);
    for (const end of [loop[0]!, loop.at(-1)!]) {
      for (const port of taken) {
        expect(Math.abs(end[0] - port[0]) + Math.abs(end[1] - port[1])).toBeGreaterThanOrEqual(6);
      }
    }
  });
});

describe('grid router: no route', () => {
  it('rejects with GRID_ROUTE_NOT_FOUND when a box has no side a route can leave', () => {
    const cell = (id: string, row: number, column: number) =>
      leaf(id, { row, column }, undefined, { width: 40, height: 40 });
    const g = graph(
      [
        cell('walled', 2, 2),
        cell('n', 1, 2),
        cell('s', 3, 2),
        cell('w', 2, 1),
        cell('e', 2, 3),
        cell('far', 1, 5),
      ],
      [edge('out', 'walled', 'far')]
    );
    let thrown: unknown;
    try {
      lay(g, { rowGap: 0, columnGap: 0 });
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(MermaidError);
    const error = thrown as MermaidError;
    expect(error.code).toBe('SEMANTIC');
    expect(error.diagnostics[0]).toMatchObject({ severity: 'error', code: 'GRID_ROUTE_NOT_FOUND' });
    expect(error.message).toContain('"out"');
  });
});

describe('grid router: node border clearance (#9035)', () => {
  const segLen = (a: readonly [number, number], b: readonly [number, number]): number =>
    Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);

  it('keeps an outer-lane route inside a group clear of node borders past the arrowhead', () => {
    // Issue #9035 / fixture 12: C above Nested { D, E }.
    const g = graph(
      [
        leaf('C', { row: 1, column: 1 }, undefined, { width: 152, height: 40 }),
        leaf('D', { row: 1, column: 1 }, 'Nested', { width: 152, height: 40 }),
        leaf('E', { row: 2, column: 1 }, 'Nested', { width: 152, height: 40 }),
      ],
      [edge('C-D', 'C', 'D'), edge('C-E', 'C', 'E')],
      [group('Nested', { row: 2, column: 1 })]
    );
    const { model } = lay(g, { rowGap: 45, columnGap: 70 });
    expect(issues(g, model)).toEqual([]);
    const route = points(model, 'C-E');
    expect(route.length).toBeGreaterThan(2);
    expect(segLen(route[0]!, route[1]!)).toBeGreaterThanOrEqual(22);
    expect(segLen(route.at(-2)!, route.at(-1)!)).toBeGreaterThanOrEqual(22);
    const d = rect(model, 'D');
    const e = rect(model, 'E');
    // The vertical run beside D and E clears both borders by at least 22 px.
    const sideX = route.at(-2)![0];
    const clearD = Math.max(d.x0 - sideX, sideX - d.x1);
    const clearE = Math.max(e.x0 - sideX, sideX - e.x1);
    expect(clearD).toBeGreaterThanOrEqual(22);
    expect(clearE).toBeGreaterThanOrEqual(22);
  });

  it('keeps a top-level outer-lane detour clear of node borders at both ends', () => {
    const g = graph(
      [
        leaf('A', { row: 1, column: 1 }),
        leaf('B', { row: 1, column: 2 }),
        leaf('C', { row: 1, column: 3 }),
      ],
      [edge('A-C', 'A', 'C')]
    );
    const { model } = lay(g);
    expect(issues(g, model)).toEqual([]);
    const route = points(model, 'A-C');
    expect(route.length).toBeGreaterThan(2);
    expect(segLen(route[0]!, route[1]!)).toBeGreaterThanOrEqual(22);
    expect(segLen(route.at(-2)!, route.at(-1)!)).toBeGreaterThanOrEqual(22);
  });

  it('keeps gap-routed bends clear of node borders instead of hugging a narrow side lane', () => {
    // Fixture 29 pattern: turning inside a 55 px column gap into D's left side.
    const box = { width: 152, height: 40 };
    const g = graph(
      [
        leaf('A', { row: 1, column: 1 }, undefined, box),
        leaf('B', { row: 1, column: 2 }, undefined, box),
        leaf('C', { row: 2, column: 1 }, undefined, box),
        leaf('D', { row: 1, column: 3 }, undefined, box),
        leaf('E', { row: 2, column: 3 }, undefined, box),
      ],
      [
        edge('A-B', 'A', 'B'),
        edge('A-C', 'A', 'C'),
        edge('B-D', 'B', 'D'),
        edge('C-D', 'C', 'D'),
        edge('D-E', 'D', 'E'),
      ]
    );
    const { model } = lay(g, { columns: 3, rowGap: 45, columnGap: 55 });
    expect(issues(g, model)).toEqual([]);
    const route = points(model, 'C-D');
    expect(route.length).toBeGreaterThan(2);
    expect(segLen(route[0]!, route[1]!)).toBeGreaterThanOrEqual(22);
    expect(segLen(route.at(-2)!, route.at(-1)!)).toBeGreaterThanOrEqual(22);
  });

  it('gives a 60 px gap separate side lanes while still keeping 22 px from node borders', () => {
    const g = graph(
      [
        leaf('A', { row: 1, column: 1 }),
        leaf('B', { row: 2, column: 1 }),
        leaf('C', { row: 3, column: 1 }),
        leaf('D', { row: 1, column: 2 }),
        leaf('E', { row: 2, column: 2 }),
        leaf('F', { row: 3, column: 2 }),
      ],
      [edge('A-F', 'A', 'F'), edge('C-D', 'C', 'D')]
    );
    const { model } = lay(g, { rowGap: 45, columnGap: 60 });
    expect(issues(g, model)).toEqual([]);
    const af = points(model, 'A-F');
    const cd = points(model, 'C-D');
    expect(together(af, cd)).toBe(0);
    for (const route of [af, cd]) {
      expect(segLen(route[0]!, route[1]!)).toBeGreaterThanOrEqual(22);
      expect(segLen(route.at(-2)!, route.at(-1)!)).toBeGreaterThanOrEqual(22);
    }
  });

  it('keeps sibling and incoming routes inside a group when containerPadding is 0', () => {
    const g = graph(
      [
        leaf('C', { row: 1, column: 1 }),
        leaf('D', { row: 1, column: 1 }, 'Nested'),
        leaf('M', { row: 2, column: 1 }, 'Nested'),
        leaf('E', { row: 3, column: 1 }, 'Nested'),
      ],
      [edge('C-D', 'C', 'D'), edge('D-E', 'D', 'E')],
      [group('Nested', { row: 2, column: 1 })]
    );
    const { model } = lay(g, { containerPadding: 0 });
    expect(issues(g, model)).toEqual([]);
    const nested = rect(model, 'Nested');
    const route = points(model, 'D-E');
    expect(route.length).toBeGreaterThan(2);
    // Uses the 18 px GUTTER - CORNER fallback lane inside Nested rather than escaping outside.
    for (const [x, y] of route) {
      expect(x).toBeGreaterThanOrEqual(nested.x0);
      expect(x).toBeLessThanOrEqual(nested.x1);
      expect(y).toBeGreaterThanOrEqual(nested.y0);
      expect(y).toBeLessThanOrEqual(nested.y1);
    }
    expect(segLen(route[0]!, route[1]!)).toBeGreaterThanOrEqual(18);
    expect(segLen(route.at(-2)!, route.at(-1)!)).toBeGreaterThanOrEqual(18);
  });
});
