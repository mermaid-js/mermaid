/**
 * The `grid` engine (D879) at its own seam, `grid(graph, ctx)`: placement, tracks, stacks,
 * alignment and groups. The cases are develop a9d92c6abe's `layout-algorithms/grid/placement`,
 * `groups` and `layoutCore` specs, re-expressed on `LayoutGraph` → `LayoutModel`: where develop
 * read a node's row and column back, these read which row and column band its box lands in.
 */
import { describe, expect, it } from 'vitest';
import { MermaidError } from '@mermaid-js/core';
import type { ResolvedConfig } from '@mermaid-js/core/config';
import type {
  LayoutContext,
  LayoutEdge,
  LayoutGraph,
  LayoutGroup,
  LayoutModel,
  LayoutNode,
  LayoutPlacement,
} from '@mermaid-js/core/layout';
import { validateLayout } from '@mermaid-js/core/layout';
import { grid } from './engine.ts';

const leaf = (
  id: string,
  width = 40,
  height = 20,
  placement?: LayoutPlacement,
  parent?: string
): LayoutNode => ({
  id,
  width,
  height,
  ...(placement ? { placement } : {}),
  ...(parent ? { parent } : {}),
});

const NO_PADDING = { top: 0, right: 0, bottom: 0, left: 0 };

const group = (
  id: string,
  title?: { width: number; height: number },
  parent?: string,
  placement?: LayoutPlacement
): LayoutGroup => ({
  id,
  padding: NO_PADDING,
  ...(title ? { title } : {}),
  ...(parent ? { parent } : {}),
  ...(placement ? { placement } : {}),
});

const edge = (source: string, target: string, extra: Partial<LayoutEdge> = {}): LayoutEdge => ({
  id: `${source}-${target}`,
  source,
  target,
  minLen: 1,
  ...extra,
});

function graph(
  nodes: LayoutNode[],
  groups: LayoutGroup[] = [],
  edges: LayoutEdge[] = []
): LayoutGraph {
  return { direction: 'TB', nodes, edges, groups, spacing: { node: 10, rank: 10, edge: 10 } };
}

/** The context `mermaid` passes: the `grid` section, and where warnings go. */
function context(section: Record<string, unknown> = {}, warnings: string[] = []): LayoutContext {
  return {
    config: { grid: section } as unknown as ResolvedConfig,
    warn: (w) => warnings.push(w.code),
  };
}

const run = (g: LayoutGraph, section: Record<string, unknown> = {}): LayoutModel =>
  grid(g, context(section));

/**
 * Indexes of the bands the boxes of `ids` fall in, rows then columns: boxes less than a track gap
 * apart on an axis (items stacked in one cell are `cellGap`, 20, apart) share a band. Tracks are collapsed (rows 1 and 100 are neighbours), so this is how
 * a test reads a row and a column back from the model.
 */
function cells(model: LayoutModel, ids: readonly string[]): Record<string, [number, number]> {
  const box = (id: string) => model.nodes.get(id) ?? model.groups.get(id)!;
  const bands = (lo: (id: string) => number, hi: (id: string) => number) => {
    const sorted = [...ids].sort((a, b) => lo(a) - lo(b));
    const band = new Map<string, number>();
    let index = -1;
    let reach = -Infinity;
    for (const id of sorted) {
      if (lo(id) > reach + 30) index++;
      reach = Math.max(reach, hi(id));
      band.set(id, index);
    }
    return band;
  };
  const rows = bands(
    (id) => box(id).y - box(id).height / 2,
    (id) => box(id).y + box(id).height / 2
  );
  const columns = bands(
    (id) => box(id).x - box(id).width / 2,
    (id) => box(id).x + box(id).width / 2
  );
  return Object.fromEntries(ids.map((id) => [id, [rows.get(id)!, columns.get(id)!]]));
}

/** develop's expected `(row, column)` per id, collapsed to band indexes as `cells` reads them. */
function collapsed(expected: Record<string, [number, number]>): Record<string, [number, number]> {
  const rank = (values: number[]) => [...new Set(values)].sort((a, b) => a - b);
  const rows = rank(Object.values(expected).map(([r]) => r));
  const columns = rank(Object.values(expected).map(([, c]) => c));
  return Object.fromEntries(
    Object.entries(expected).map(([id, [r, c]]) => [id, [rows.indexOf(r), columns.indexOf(c)]])
  );
}

function rejection(f: () => unknown): MermaidError {
  try {
    f();
  } catch (e) {
    expect(e).toBeInstanceOf(MermaidError);
    return e as MermaidError;
  }
  throw new Error('did not throw');
}

const codeOf = (e: MermaidError) => e.diagnostics[0]?.code;

/** The model as plain data, to compare two layouts. */
const plain = (m: LayoutModel) =>
  JSON.stringify({ ...m, nodes: [...m.nodes], edges: [...m.edges], groups: [...m.groups] });

describe('grid: placement (develop placement.spec)', () => {
  it('resolves full, partial, automatic, sparse and precedence cases deterministically', () => {
    const g = graph([
      leaf('explicit-a', 40, 20, { row: 1, column: 1 }),
      leaf('explicit-b', 40, 20, { row: 100, column: 3 }),
      leaf('stack-top', 40, 20, { row: 2, column: 2, verticalAlign: 'bottom' }),
      leaf('stack-bottom', 40, 20, { row: 2, column: 2, verticalAlign: 'bottom' }),
      leaf('row-only', 40, 20, { row: 1 }),
      leaf('column-only', 40, 20, { column: 1 }),
      leaf('auto-a'),
      leaf('auto-b'),
      leaf('map-only'),
      leaf('metadata-wins', 40, 20, { column: 4, horizontalAlign: 'left' }),
    ]);
    const model = run(g, {
      columns: 3,
      placements: {
        'map-only': { row: 3, column: 3 },
        'metadata-wins': { row: 4, column: 2, horizontalAlign: 'right' },
      },
    });
    const ids = g.nodes.map((n) => n.id);
    expect(cells(model, ids)).toEqual(
      collapsed({
        'explicit-a': [1, 1],
        'explicit-b': [100, 3],
        'stack-top': [2, 2],
        'stack-bottom': [2, 2],
        'row-only': [1, 2],
        'column-only': [2, 1],
        'auto-a': [1, 3],
        'auto-b': [2, 3],
        'map-only': [3, 3],
        'metadata-wins': [4, 4],
      })
    );
  });

  it('stacks siblings that name one cell, in graph order, in a band of their own', () => {
    const g = graph([
      leaf('explicit-a', 40, 20, { row: 1, column: 1 }),
      leaf('stack-top', 40, 20, {
        row: 2,
        column: 2,
        horizontalAlign: 'left',
        verticalAlign: 'bottom',
      }),
      leaf('stack-bottom', 40, 20, {
        row: 2,
        column: 2,
        horizontalAlign: 'right',
        verticalAlign: 'bottom',
      }),
    ]);
    const model = run(g);
    const top = model.nodes.get('stack-top')!;
    const bottom = model.nodes.get('stack-bottom')!;
    expect(top.x).toBe(bottom.x);
    expect(bottom.y - top.y).toBe(20 + 20);
    expect(cells(model, ['explicit-a', 'stack-top'])).toEqual({
      'explicit-a': [0, 0],
      'stack-top': [1, 1],
    });
  });

  it('advances one-axis cursors past cells taken by other kinds of placement', () => {
    const g = graph([
      leaf('explicit', 40, 20, { row: 1, column: 1 }),
      leaf('row-a', 40, 20, { row: 1 }),
      leaf('column-a', 40, 20, { column: 2 }),
      leaf('auto-a'),
      leaf('row-b', 40, 20, { row: 1 }),
      leaf('column-b', 40, 20, { column: 2 }),
      leaf('auto-b'),
    ]);
    const model = run(g, { columns: 3 });
    expect(
      cells(
        model,
        g.nodes.map((n) => n.id)
      )
    ).toEqual(
      collapsed({
        explicit: [1, 1],
        'row-a': [1, 2],
        'column-a': [2, 2],
        'auto-a': [1, 3],
        'row-b': [1, 4],
        'column-b': [3, 2],
        'auto-b': [2, 1],
      })
    );
  });

  it('takes signed coordinates and zero, and starts automatic placement at 1 past a stack', () => {
    const g = graph([
      leaf('stack-a', 40, 20, { row: -2, column: 0 }),
      leaf('stack-b', 40, 20, { row: -2, column: 0 }),
      leaf('row-only', 40, 20, { row: -2 }),
      leaf('column-only', 40, 20, { column: 0 }),
      leaf('auto'),
      leaf('metadata-wins', 40, 20, { column: 0 }),
    ]);
    const model = run(g, { placements: { 'metadata-wins': { row: 0, column: -3 } } });
    expect(
      cells(
        model,
        g.nodes.map((n) => n.id)
      )
    ).toEqual(
      collapsed({
        'stack-a': [-2, 0],
        'stack-b': [-2, 0],
        'row-only': [-2, 1],
        'column-only': [1, 0],
        auto: [1, 1],
        'metadata-wins': [0, 0],
      })
    );
  });

  it.each([
    { field: 'row', value: 1.5 },
    { field: 'row', value: Number.NaN },
    { field: 'row', value: '2' },
    { field: 'column', value: 1.5 },
    { field: 'column', value: Number.NaN },
    { field: 'column', value: '2' },
  ])('rejects $field $value with GRID_INVALID_COORDINATE', ({ field, value }) => {
    const g = graph([leaf('bad', 40, 20, { [field]: value })]);
    expect(codeOf(rejection(() => run(g)))).toBe('GRID_INVALID_COORDINATE');
  });

  it('rejects an explicit null coordinate rather than placing it automatically', () => {
    const g = graph([leaf('bad', 40, 20, { row: null, column: 1 })]);
    const e = rejection(() => run(g, { placements: { bad: { row: 2, column: 2 } } }));
    expect(codeOf(e)).toBe('GRID_INVALID_COORDINATE');
  });

  it('names the authored id of a generated node in the error', () => {
    const g = graph([leaf('entity-CUSTOMER-0', 40, 20, { key: 'CUSTOMER' })]);
    const e = rejection(() => run(g, { placements: { CUSTOMER: { row: 0.5, column: 1 } } }));
    expect(codeOf(e)).toBe('GRID_INVALID_COORDINATE');
    expect(e.message).toContain('"CUSTOMER"');
  });

  it('rejects siblings in one cell that ask for different vertical alignments', () => {
    const g = graph([
      leaf('one', 40, 20, { row: 1, column: 1, verticalAlign: 'top' }),
      leaf('two', 40, 20, { row: 1, column: 1, verticalAlign: 'bottom' }),
    ]);
    const e = rejection(() => run(g));
    expect(e.code).toBe('SEMANTIC');
    expect(codeOf(e)).toBe('GRID_CELL_ALIGNMENT_CONFLICT');
    expect(e.message).toContain('(1, 1)');
  });

  it('ignores a placement map that is a list', () => {
    const g = graph([leaf('a'), leaf('b')]);
    expect(plain(run(g, { placements: [{ row: 5, column: 5 }] }))).toBe(plain(run(g)));
  });

  it('warns of an unknown placement id, and still lays the diagram out', () => {
    const warnings: string[] = [];
    const model = grid(
      graph([leaf('known')]),
      context({ placements: { unknown: { row: 1, column: 1 } } }, warnings)
    );
    expect(warnings).toEqual(['GRID_PLACEMENT_UNKNOWN_ID']);
    expect(model.nodes.has('known')).toBe(true);
  });

  it('places generated nodes only through their authored ids', () => {
    const warnings: string[] = [];
    const g = graph([
      leaf('entity-CUSTOMER-0', 40, 20, { key: 'CUSTOMER' }),
      leaf('entity-ORDER-1', 40, 20, { key: 'ORDER' }),
    ]);
    const model = grid(
      g,
      context(
        {
          placements: {
            CUSTOMER: { row: 1, column: 1 },
            ORDER: { row: 1, column: 2 },
            'entity-ORDER-1': { row: 2, column: 2 },
          },
        },
        warnings
      )
    );
    expect(warnings).toEqual(['GRID_PLACEMENT_UNKNOWN_ID']);
    expect(cells(model, ['entity-CUSTOMER-0', 'entity-ORDER-1'])).toEqual({
      'entity-CUSTOMER-0': [0, 0],
      'entity-ORDER-1': [0, 1],
    });
  });

  it('gives a placement array to the occurrences of an id in graph order', () => {
    const g = graph([
      leaf('rendered-1', 40, 20, { key: 'service' }),
      leaf('rendered-2', 40, 20, { key: 'service' }),
      leaf('rendered-3', 40, 20, { key: 'service' }),
    ]);
    const model = run(g, {
      columns: 1,
      placements: {
        service: [
          { row: 1, column: 2 },
          { row: 1, column: 3 },
        ],
      },
    });
    // The third has no entry: placed automatically, in the first free cell of one column.
    expect(cells(model, ['rendered-1', 'rendered-2', 'rendered-3'])).toEqual(
      collapsed({ 'rendered-1': [1, 2], 'rendered-2': [1, 3], 'rendered-3': [1, 1] })
    );
  });

  it('reads a single placement object as an array of one', () => {
    const g = graph([
      leaf('rendered-1', 40, 20, { key: 'service' }),
      leaf('rendered-2', 40, 20, { key: 'service' }),
    ]);
    const model = run(g, { placements: { service: { row: 1, column: 2 } } });
    expect(cells(model, ['rendered-1', 'rendered-2'])).toEqual(
      collapsed({ 'rendered-1': [1, 2], 'rendered-2': [1, 1] })
    );
  });

  it('warns of placement entries past the last occurrence', () => {
    const warnings: string[] = [];
    grid(
      graph([leaf('rendered-1', 40, 20, { key: 'service' })]),
      context({ placements: { service: [{ row: 1 }, { row: 2 }] } }, warnings)
    );
    expect(warnings).toEqual(['GRID_PLACEMENT_EXTRA']);
  });

  it('fills unplaced items row by row, ceil(sqrt(n)) wide when grid.columns is 0', () => {
    const ids = ['a', 'b', 'c', 'd', 'e'];
    const model = run(graph(ids.map((id) => leaf(id))));
    expect(cells(model, ids)).toEqual({
      a: [0, 0],
      b: [0, 1],
      c: [0, 2],
      d: [1, 0],
      e: [1, 1],
    });
    const two = run(graph(ids.map((id) => leaf(id))), { columns: 2 });
    expect(cells(two, ids)).toEqual({ a: [0, 0], b: [0, 1], c: [1, 0], d: [1, 1], e: [2, 0] });
  });
});

describe('grid: groups (develop groups.spec)', () => {
  it('lays groups out innermost first, each holding its members', () => {
    const g = graph(
      [leaf('a', 60, 40, undefined, 'outer'), leaf('b', 60, 40, undefined, 'inner'), leaf('root')],
      [
        group('outer', { width: 60, height: 20 }),
        group('inner', { width: 60, height: 20 }, 'outer'),
      ]
    );
    const model = run(g);
    expect(validateLayout(g, model)).toEqual([]);
    const outer = model.groups.get('outer')!;
    const inner = model.groups.get('inner')!;
    expect(inner.width).toBeLessThan(outer.width);
    expect(cells(model, ['outer', 'root'])).toEqual({ outer: [0, 0], root: [0, 1] });
  });

  it('takes groups before nodes, or document order where the diagram gives one', () => {
    const items = (order?: (id: string) => number) =>
      graph(
        ['a', 'b', 'c'].map((id) => ({ ...leaf(id), ...(order ? { order: order(id) } : {}) })),
        [{ ...group('g'), ...(order ? { order: order('g') } : {}) }]
      );
    const ids = ['a', 'b', 'c', 'g'];
    expect(cells(run(items()), ids)).toEqual({ g: [0, 0], a: [0, 1], b: [1, 0], c: [1, 1] });
    const doc = { a: 0, b: 1, g: 2, c: 3 } as Record<string, number>;
    expect(cells(run(items((id) => doc[id]!)), ids)).toEqual({
      a: [0, 0],
      b: [0, 1],
      g: [1, 0],
      c: [1, 1],
    });
  });

  it('lays out a node whose parent is no group at the top level', () => {
    const g = graph([leaf('orphan', 40, 20, { row: 1, column: 2 }, 'missing'), leaf('peer')]);
    const model = run(g);
    expect(cells(model, ['orphan', 'peer'])).toEqual({ orphan: [0, 1], peer: [0, 0] });
  });

  it('rejects a group that holds itself, as it does a 2-cycle', () => {
    const g = graph([leaf('n', 40, 20, undefined, 'a')], [group('a', undefined, 'a')]);
    expect(() => run(g)).toThrow(RangeError);
  });

  it('rejects groups that hold each other', () => {
    const g = graph([], [group('a', undefined, 'b'), group('b', undefined, 'a')]);
    expect(() => run(g)).toThrow(RangeError);
  });

  it('rejects a repeated id, as the other engines do', () => {
    expect(() => run(graph([leaf('duplicate'), leaf('duplicate')]))).toThrow(
      "layout: duplicate node id 'duplicate'"
    );
  });

  it('lays out 15,000 levels of nesting without overflowing the call stack', () => {
    const depth = 15_000;
    const groups = [group('g0', { width: 60, height: 20 })];
    for (let i = 1; i < depth; i++)
      groups.push(group(`g${i}`, { width: 60, height: 20 }, `g${i - 1}`, { row: 1, column: 1 }));
    const g = graph([leaf('terminal', 60, 30, { row: 1, column: 1 }, `g${depth - 1}`)], groups);
    const model = run(g);
    for (const id of ['g0', `g${depth - 1}`]) {
      const b = model.groups.get(id)!;
      expect([b.x, b.y, b.width, b.height].every(Number.isFinite)).toBe(true);
    }
    const t = model.nodes.get('terminal')!;
    const deepest = model.groups.get(`g${depth - 1}`)!;
    expect(Math.abs(t.x - deepest.x)).toBeLessThan(deepest.width / 2);
    expect(Math.abs(t.y - deepest.y)).toBeLessThan(deepest.height / 2);
  });
});

describe('grid: layout core (develop layoutCore.spec)', () => {
  it('lays out an empty graph', () => {
    const model = run(graph([]));
    expect(model.nodes.size).toBe(0);
    expect(model.edges.size).toBe(0);
    expect([model.width, model.height]).toEqual([0, 0]);
  });

  it('places a single node in the first cell, at the origin', () => {
    const model = run(graph([leaf('only', 40, 20)]));
    expect(model.nodes.get('only')).toEqual({ x: 20, y: 10, width: 40, height: 20 });
    expect([model.width, model.height]).toEqual([40, 20]);
  });

  it('applies v12 defaults: rowGap 50 and columnGap 50', () => {
    const model = run(
      graph([leaf('a', 40, 20, { row: 1, column: 1 }), leaf('b', 40, 20, { row: 2, column: 2 })])
    );
    expect(model.nodes.get('b')).toMatchObject({ x: 40 + 50 + 20, y: 20 + 50 + 10 });
  });

  it('widens only the gap a labelled edge between neighbouring tracks crosses', () => {
    const g = graph(
      [
        leaf('source', 80, 40, { row: 1, column: 1 }),
        leaf('target', 80, 40, { row: 2, column: 1 }),
        leaf('peer', 80, 40, { row: 3, column: 1 }),
      ],
      [],
      [edge('source', 'target', { label: { width: 20, height: 60 } })]
    );
    const model = run(g, { rowGap: 10 });
    const source = model.nodes.get('source')!;
    const target = model.nodes.get('target')!;
    const peer = model.nodes.get('peer')!;
    expect(target.y - 20 - (source.y + 20)).toBe(86);
    expect(peer.y - 20 - (target.y + 20)).toBe(10);
    expect(validateLayout(g, model)).toEqual([]);
  });

  it('sizes stacked cells and aligns items in them', () => {
    const g = graph([
      leaf('stack-left', 40, 20, {
        row: 1,
        column: 1,
        horizontalAlign: 'left',
        verticalAlign: 'bottom',
      }),
      leaf('stack-right', 20, 20, {
        row: 1,
        column: 1,
        horizontalAlign: 'right',
        verticalAlign: 'bottom',
      }),
      leaf('peer', 100, 100, { row: 1, column: 2 }),
    ]);
    const model = run(g, { cellGap: 10 });
    expect(model.nodes.get('stack-left')).toMatchObject({ x: 20, y: 60 });
    expect(model.nodes.get('stack-right')).toMatchObject({ x: 30, y: 90 });
    expect(model.nodes.get('peer')).toMatchObject({ x: 140, y: 50 });
  });

  it('takes the default alignment from grid.horizontalAlign and grid.verticalAlign', () => {
    const g = graph([
      leaf('small', 20, 20, { row: 1, column: 1 }),
      leaf('wide', 100, 100, { row: 2, column: 1 }),
      leaf('tall', 20, 100, { row: 1, column: 2 }),
    ]);
    const model = run(g, { horizontalAlign: 'right', verticalAlign: 'top' });
    expect(model.nodes.get('small')).toMatchObject({ x: 90, y: 10 });
  });

  it('leaves the graph it is given unchanged', () => {
    const g = graph(
      [
        leaf('child', 40, 20, { row: 1, column: 1 }, 'owner'),
        leaf('peer', 40, 20, { row: 1, column: 2 }),
      ],
      [group('owner', { width: 60, height: 20 })],
      [edge('child', 'peer')]
    );
    const before = JSON.stringify(g);
    run(g);
    expect(JSON.stringify(g)).toBe(before);
  });

  it('sizes nested groups bottom-up, and direction does not turn the grid', () => {
    const build = (direction: LayoutGraph['direction']): LayoutGraph => ({
      ...graph(
        [
          leaf('inner', 60, 30, { row: 1, column: 1 }, 'middle'),
          leaf('sibling', 80, 40, { row: 1, column: 2 }, 'outer'),
          leaf('root-leaf', 50, 20, { row: 1, column: 2 }),
        ],
        [
          group('outer', { width: 60, height: 20 }),
          group('middle', { width: 60, height: 20 }, 'outer', { row: 1, column: 1 }),
        ],
        [edge('inner', 'root-leaf')]
      ),
      direction,
    });
    const tb = run(build('TB'));
    expect(validateLayout(build('TB'), tb)).toEqual([]);
    const outer = tb.groups.get('outer')!;
    const middle = tb.groups.get('middle')!;
    expect(middle.x - middle.width / 2).toBeGreaterThanOrEqual(outer.x - outer.width / 2);
    expect(middle.y + middle.height / 2).toBeLessThanOrEqual(outer.y + outer.height / 2);
    for (const direction of ['BT', 'LR', 'RL'] as const) {
      const turned = run(build(direction));
      expect(turned.direction).toBe(direction);
      expect(plain({ ...turned, direction: 'TB' })).toBe(plain(tb));
    }
  });

  it('centres the content when the title sets the group width', () => {
    const g = graph(
      [leaf('child', 40, 20, { row: 1, column: 1 }, 'wide-title')],
      [group('wide-title', { width: 200, height: 20 })]
    );
    const model = run(g);
    expect(model.groups.get('wide-title')).toMatchObject({ x: 120, width: 240 });
    expect(model.nodes.get('child')).toMatchObject({ x: 120 });
  });

  it.each([
    { rowOffset: -100, columnOffset: -50 },
    { rowOffset: -1, columnOffset: -1 },
    { rowOffset: 123, columnOffset: 11 },
  ])(
    'keeps geometry and routes when every track moves by ($rowOffset, $columnOffset)',
    ({ rowOffset, columnOffset }) => {
      const build = (dr: number, dc: number) =>
        graph(
          [
            leaf('a', 40, 20, { row: 1 + dr, column: 1 + dc }, 'g'),
            leaf('stack', 60, 30, { row: 1 + dr, column: 1 + dc }, 'g'),
            leaf('b', 60, 30, { row: 100 + dr, column: 50 + dc }, 'g'),
            leaf('peer', 40, 20, { row: 100 + dr, column: 50 + dc }),
          ],
          [group('g', { width: 60, height: 20 }, undefined, { row: 1 + dr, column: 1 + dc })],
          [edge('a', 'b')]
        );
      expect(plain(run(build(rowOffset, columnOffset)))).toBe(plain(run(build(0, 0))));
    }
  );

  it.each([
    {
      name: 'an invalid coordinate',
      code: 'GRID_INVALID_COORDINATE',
      g: graph(
        [
          leaf('member', 60, 30, { row: 1, column: 1 }, 'g'),
          leaf('bad', 40, 20, { row: 0.5, column: 1 }),
        ],
        [group('g', { width: 60, height: 20 })]
      ),
    },
    {
      name: 'a stack alignment conflict',
      code: 'GRID_CELL_ALIGNMENT_CONFLICT',
      g: graph([
        leaf('stack-top', 40, 20, { row: 1, column: 1, verticalAlign: 'top' }),
        leaf('stack-bottom', 40, 20, { row: 1, column: 1, verticalAlign: 'bottom' }),
        leaf('peer', 80, 80, { row: 1, column: 2 }),
      ]),
    },
  ])('reports $name as a typed error', ({ g, code }) => {
    expect(codeOf(rejection(() => run(g)))).toBe(code);
  });

  it('lays out a node with no size', () => {
    const g = graph([leaf('zero', 0, 20), leaf('peer')], [], [edge('zero', 'peer')]);
    expect(validateLayout(g, run(g))).toEqual([]);
  });

  it('adds diagramPadding around the drawing', () => {
    const model = run({ ...graph([leaf('only', 40, 20)]), diagramPadding: 8 });
    expect(model.nodes.get('only')).toMatchObject({ x: 28, y: 18 });
    expect([model.width, model.height]).toEqual([56, 36]);
  });
});

describe('grid: edges', () => {
  it('routes neighbours in a row straight across, at right angles, side to side', () => {
    const g = graph(
      [leaf('a', 40, 20, { row: 1, column: 1 }), leaf('b', 40, 20, { row: 1, column: 2 })],
      [],
      [edge('a', 'b')]
    );
    const model = run(g);
    const e = model.edges.get('a-b')!;
    expect(e.ports).toEqual({ source: 'right', target: 'left' });
    expect(e.points.map((p) => [p.x, p.y])).toEqual([
      [40, 10],
      [90, 10],
    ]);
  });

  it('routes cells in different rows and columns with right angles only', () => {
    const g = graph(
      [leaf('a', 40, 20, { row: 1, column: 1 }), leaf('b', 40, 20, { row: 2, column: 2 })],
      [],
      [edge('a', 'b', { label: { width: 30, height: 14 } })]
    );
    const model = run(g);
    const points = model.edges.get('a-b')!.points;
    for (let i = 1; i < points.length; i++) {
      const [p, q] = [points[i - 1]!, points[i]!];
      expect(p.x === q.x || p.y === q.y).toBe(true);
    }
    expect(validateLayout(g, model)).toEqual([]);
  });

  it('routes self-loops, edges to groups and to a member, with labels clear of every node', () => {
    const g = graph(
      [
        leaf('a', 40, 20, { row: 1, column: 1 }, 'g'),
        leaf('b', 40, 20, { row: 1, column: 2 }, 'g'),
        leaf('c', 40, 20, { row: 2, column: 1 }),
      ],
      [group('g', { width: 30, height: 16 })],
      [
        edge('a', 'a', { label: { width: 60, height: 20 } }),
        edge('c', 'g', { label: { width: 50, height: 20 } }),
        edge('g', 'b', { label: { width: 50, height: 20 } }),
        edge('a', 'c', {
          label: { width: 50, height: 20 },
          startLabel: { width: 10, height: 14 },
          endLabel: { width: 24, height: 14 },
        }),
      ]
    );
    expect(validateLayout(g, run(g))).toEqual([]);
  });
});

describe('grid: how edges are drawn (D878)', () => {
  const g = () => graph([leaf('a'), leaf('b')], [], [edge('a', 'b'), edge('b', 'a')]);
  const drawn = (m: LayoutModel) => [...m.edges.values()].map((e) => [e.curve, e.radius]);

  it("asks for v12's rounded corners of radius 5 when the section is silent", () => {
    expect(drawn(run(g()))).toEqual([
      ['rounded', 5],
      ['rounded', 5],
    ]);
  });

  it('asks for grid.curve by its kind and for grid.edgeCornerRadius', () => {
    const kinds = { basis: 'curved', natural: 'curved', linear: 'linear', stepAfter: 'stepAfter' };
    for (const [name, kind] of Object.entries(kinds))
      expect(drawn(run(g(), { curve: name, edgeCornerRadius: 0 }))[0], name).toEqual([kind, 0]);
  });

  it('warns CURVE_UNKNOWN once for an unknown curve and asks for rounded', () => {
    const warnings: string[] = [];
    const model = grid(g(), context({ curve: 'wobbly' }, warnings));
    expect(warnings).toEqual(['CURVE_UNKNOWN']);
    expect(drawn(model)[0]).toEqual(['rounded', 5]);
  });

  it('takes 5 for a radius that is not a finite length of at least 0', () => {
    for (const bad of [-3, 'wide', Number.NaN, Number.POSITIVE_INFINITY, null])
      expect(drawn(run(g(), { edgeCornerRadius: bad }))[0], String(bad)).toEqual(['rounded', 5]);
  });
});
