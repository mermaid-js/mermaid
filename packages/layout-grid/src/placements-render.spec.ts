/**
 * Grid placements (D879, spec #1704) through the public render: the eight diagram types that
 * v12's `grid` layout supports carry an author's placements on the `LayoutGraph`, and the grid
 * engine's `resolvePlacements` reads them with `grid.placements`.
 */
import { layered, type LayoutGraph } from '@mermaid-js/core/layout';
import { createMermaid, MermaidError } from 'mermaid';
import { describe, expect, it } from 'vitest';
import { configFragment } from './generated/config-fragment.ts';
import gridLayouts from './index.ts';
import { resolvePlacements } from './placements.ts';

function gridMermaid() {
  const seen: LayoutGraph[] = [];
  const m = createMermaid();
  m.registerLayoutLoaders([
    {
      name: 'grid',
      config: configFragment,
      loader: () =>
        Promise.resolve((graph, ctx) => {
          const resolved = resolvePlacements(
            graph,
            (ctx?.config as { grid?: unknown } | undefined)?.grid,
            ctx?.warn
          );
          seen.push(resolved);
          return layered(resolved);
        }),
    },
  ]);
  return { m, seen };
}

/** `text` with front matter that selects `grid`, and `placements` as YAML flow maps. */
const grid = (text: string, placements?: Record<string, string>) =>
  [
    '---',
    'config:',
    '  layout: grid',
    ...(placements
      ? [
          '  grid:',
          '    placements:',
          ...Object.entries(placements).map(([k, v]) => `      ${k}: ${v}`),
        ]
      : []),
    '---',
    text,
  ].join('\n');

/** The placements of the last graph laid out, by layout id. */
function placed(seen: readonly LayoutGraph[]) {
  const g = seen.at(-1)!;
  return Object.fromEntries(
    [...g.nodes, ...g.groups].flatMap((i) => (i.placement ? [[i.id, i.placement]] : []))
  );
}

const codes = (r: { warnings: readonly { code: string }[] }) => r.warnings.map((w) => w.code);

describe('grid placements through render (D879)', () => {
  it('flowchart: inline values on nodes and subgraphs, over the map key by key', async () => {
    const { m, seen } = gridMermaid();
    const text = grid(
      [
        'flowchart TB',
        '  subgraph G[Group]',
        '    A@{ row: 2, horizontalAlign: right }',
        '    B',
        '  end',
        '  G@{ column: 3 }',
        '  A --> B --> C',
      ].join('\n'),
      { A: '{ row: 1, column: 4 }', B: '{ row: 1, column: 1 }', G: '{ row: 0, column: 9 }' }
    );
    const r = await m.render('f', text);
    expect(codes(r)).toEqual([]);
    expect(placed(seen)).toEqual({
      A: { row: 2, column: 4, horizontalAlign: 'right' },
      B: { row: 1, column: 1 },
      G: { row: 0, column: 3 },
    });
  });

  it('agentflow: inline values on nodes and flows', async () => {
    const { m, seen } = gridMermaid();
    const text = grid(
      [
        'agentflow-beta TB',
        '  flow team["Team"]',
        '    lead["Lead"]@{ row: 1, column: 2 }',
        '  end',
        '  team@{ verticalAlign: bottom }',
        '  lead --> out',
      ].join('\n'),
      { out: '{ column: -1 }' }
    );
    expect(codes(await m.render('a', text))).toEqual([]);
    expect(placed(seen)).toEqual({
      lead: { row: 1, column: 2 },
      team: { verticalAlign: 'bottom' },
      out: { column: -1 },
    });
  });

  it.each([
    ['state', 'stateDiagram-v2\n  Draft --> Review', 'Review', 'Review'],
    ['class', 'classDiagram\n  Customer --> Order', 'Order', 'c:Order'],
    ['er', 'erDiagram\n  CUSTOMER ||--o{ ORDER : places', 'ORDER', 'n:ORDER'],
    [
      'requirement',
      'requirementDiagram\n  requirement checkout {\n    id: 1\n  }\n  element storefront {\n  }\n  storefront - satisfies -> checkout',
      'storefront',
      'element:storefront',
    ],
    [
      'usecase',
      'usecase-beta\n  actor Customer\n  Browse("Browse")\n  Customer --> Browse',
      'Browse',
      undefined,
    ],
  ])('%s: the map names a node by the id its author wrote', async (_, source, key, layoutId) => {
    const { m, seen } = gridMermaid();
    const r = await m.render('d', grid(source, { [key]: '{ row: 3, column: 2 }' }));
    expect(codes(r)).toEqual([]);
    const entries = Object.entries(placed(seen));
    expect(entries).toHaveLength(1);
    const [id, placement] = entries[0]!;
    if (layoutId !== undefined) expect(id).toBe(layoutId);
    expect(placement).toEqual({ row: 3, column: 2 });
  });

  it('er: the map names a subgraph by the id its author wrote', async () => {
    const { m, seen } = gridMermaid();
    const text = grid(
      'erDiagram\n  CUSTOMER ||--o{ ORDER : places\n  subgraph grp\n    ORDER\n  end',
      { grp: '{ row: 8 }', ORDER: '{ column: 2 }' }
    );
    expect(codes(await m.render('s', text))).toEqual([]);
    expect(placed(seen)).toEqual({ 'n:ORDER': { column: 2 }, 's:grp': { row: 8 } });
  });

  it('mindmap: an array places each occurrence of a repeated id in source order', async () => {
    const { m, seen } = gridMermaid();
    const text = grid(
      'mindmap\n  root((Services))\n    service[API]\n    service[Worker]\n    service[Auto]',
      { service: '[{ row: 1, column: 1 }, { row: 1, column: 2 }]', root: '{ row: 2 }' }
    );
    expect(codes(await m.render('m', text))).toEqual([]);
    const g = seen.at(-1)!;
    expect(g.nodes.map((n) => n.placement)).toEqual([
      { row: 2 },
      { row: 1, column: 1 },
      { row: 1, column: 2 },
      undefined,
    ]);
  });

  it('warns of an unknown id and of surplus entries, and still draws', async () => {
    const { m } = gridMermaid();
    const r = await m.render(
      'w',
      grid('flowchart TB\n  A --> B', { Ghost: '{ row: 1 }', A: '[{ row: 1 }, { row: 2 }]' })
    );
    expect(codes(r)).toEqual(['GRID_PLACEMENT_UNKNOWN_ID', 'GRID_PLACEMENT_EXTRA']);
    expect(r.svg).toContain('<svg');
  });

  it.each([
    ['inline', grid('flowchart TB\n  A@{ row: "2" } --> B')],
    ['in the map', grid('flowchart TB\n  A --> B', { A: '{ column: 1.5 }' })],
    ['null in the map', grid('flowchart TB\n  A --> B', { A: '{ row: ~, column: 1 }' })],
    [
      'in the map, for an id the diagram lacks',
      grid('classDiagram\n  A --> B', { Z: '{ row: x }' }),
    ],
  ])(
    'rejects a coordinate that is no safe integer (%s) with GRID_INVALID_COORDINATE',
    async (_, text) => {
      const { m } = gridMermaid();
      const e = await m.render('e', text).then(
        () => undefined,
        (err: unknown) => err
      );
      expect(e).toBeInstanceOf(MermaidError);
      expect((e as MermaidError).diagnostics.map((d) => d.code)).toEqual([
        'GRID_INVALID_COORDINATE',
      ]);
    }
  );

  it('rejects a null coordinate in a map given to initialize()', async () => {
    const { m } = gridMermaid();
    m.initialize({
      layout: 'grid',
      grid: { placements: { A: { row: null, column: 1 } } },
    } as never);
    const e = await m.render('i', 'flowchart TB\n  A --> B').then(
      () => undefined,
      (err: unknown) => err
    );
    expect((e as MermaidError).diagnostics.map((d) => d.code)).toEqual(['GRID_INVALID_COORDINATE']);
  });

  it('rejects a null in front matter over an initialize() value, and shows it as null', async () => {
    const { m } = gridMermaid();
    m.initialize({ grid: { placements: { A: { row: 1 } } } } as never);
    const e = await m.render('c', grid('flowchart TB\n  A --> B', { A: '{ row: ~ }' })).then(
      () => undefined,
      (err: unknown) => err
    );
    expect((e as MermaidError).diagnostics.map((d) => d.message)).toEqual([
      'Invalid row for placement "A": expected a safe integer; received null (null).',
    ]);
  });

  it('reads no placement and rejects nothing under another layout', async () => {
    const { m } = gridMermaid();
    const text =
      '---\nconfig:\n  grid:\n    placements:\n      A: { row: "x" }\n---\nflowchart TB\n  A@{ row: 1.5 } --> B';
    expect(codes(await m.render('l', text))).toEqual([]);
  });

  it('draws layout: grid with @mermaid-js/layout-grid registered, with no warnings', async () => {
    const m = createMermaid();
    m.registerLayoutLoaders(gridLayouts);
    const r = await m.render('u', grid('flowchart TB\n  A@{ row: 1 } --> B'));
    expect(codes(r)).toEqual([]);
  });

  it('validates the grid config keys through its fragment: a misspelt one warns CONFIG_UNKNOWN_KEY', async () => {
    const { m } = gridMermaid();
    const text =
      '---\nconfig:\n  layout: grid\n  grid:\n    rowGap: 10\n    rowgap: 10\n---\nflowchart TB\n  A';
    const r = await m.render('k', text);
    expect(r.warnings.map((w) => [w.code, w.message])).toEqual([
      ['CONFIG_UNKNOWN_KEY', 'Unknown config key "grid.rowgap"; ignored.'],
    ]);
  });

  it('warns CONFIG_UNKNOWN_KEY for `grid` when the plugin is not registered, and accepts known keys once registered', async () => {
    const text = '---\nconfig:\n  grid:\n    rowGap: 10\n---\nflowchart TB\n  A';
    const without = await createMermaid().render('k', text);
    expect(codes(without)).toEqual(['CONFIG_UNKNOWN_KEY']);
    const m = createMermaid();
    m.registerLayoutLoaders(gridLayouts);
    const withPlugin = await m.render('k', text);
    expect(codes(withPlugin)).toEqual([]);
  });
});
