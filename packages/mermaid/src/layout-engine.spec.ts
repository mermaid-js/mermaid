/**
 * Engine selection by plugin (D282, D284, D285): a diagram plugin's `layoutEngine` names the
 * engine it lays out with when no config layer sets `layout`, and aliases for v12's names.
 * `tree` is a first-party engine `mermaid` loads lazily, and only plugins that declare it reach it.
 * `compass` is lazy too, and any graph type reaches it by name (D502).
 * `swimlane` is loaded lazily too, but any graph diagram may select it (D535).
 * `grid` is a lazy peer as well, with nothing to install (D879).
 */
import { layered, type LayoutGraph, type LayoutModel } from '@mermaid-js/core/layout';
import { compass } from '@mermaid-js/core/layout/compass';
import { grid } from '@mermaid-js/core/layout/grid';
import { swimlane } from '@mermaid-js/core/layout/swimlane';
import { tree } from '@mermaid-js/core/layout/tree';
import type { DiagramPlugin, RenderContext } from '@mermaid-js/core';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { describe, expect, it } from 'vitest';
import { createMermaid, NotLoadedError, type MermaidError } from './index.ts';

const EDGES = ['r>a', 'r>b', 'r>c', 'a>d'];

/** The graph the test plugin lays out: `source>target` lines under its header. */
function graphOf(edges: readonly string[]): LayoutGraph {
  const ids = [...new Set(edges.flatMap((e) => e.split('>')))];
  return {
    direction: 'TB',
    nodes: ids.map((id) => ({ id, width: 40, height: 20 })),
    edges: edges.map((e, i) => {
      const [source, target] = e.split('>') as [string, string];
      return { id: `e${i}`, source, target, minLen: 1 };
    }),
    groups: [],
    spacing: { node: 10, rank: 30, edge: 10 },
  };
}

/** What the test plugin draws: the laid-out node boxes, as text. */
const drawn = (m: LayoutModel): string => JSON.stringify([...m.nodes]);

/** A graph diagram `probe` that draws its layout as text, with the given `layoutEngine`. */
function probe(layoutEngine?: DiagramPlugin['layoutEngine']): DiagramPlugin<string[], LayoutModel> {
  return {
    id: 'probe',
    layoutKind: 'graph',
    ...(layoutEngine ? { layoutEngine } : {}),
    detector: (text) => /^\s*probe/.test(text),
    parse: (text) => ({
      model: text
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => /^\w+>\w+$/.test(l)),
      ast: { id: 'probe', type: 'Probe', range: { start: 0, end: text.length } },
      diagnostics: [],
      symbols: [],
      statements: [],
    }),
    layout: (model, ctx) => ctx.layout(graphOf(model)),
    render: (_model, layout, _ctx, w: SvgWriter) => {
      w.open('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: [0, 0, 10, 10] });
      w.open('desc');
      w.text(drawn(layout));
      w.close();
      w.close();
    },
  };
}

const MINDMAP_LIKE = {
  default: 'tree',
  aliases: { 'cose-bilkent': 'tree' },
} as const;
const TEXT = `probe\n${EDGES.join('\n')}\n`;
const withLayout = (name: string) => `---\nconfig:\n  layout: ${name}\n---\n${TEXT}`;
const BY_TREE = drawn(tree(graphOf(EDGES)));
const BY_LAYERED = drawn(layered(graphOf(EDGES)));
const desc = (svg: string) => /<desc>(.*)<\/desc>/.exec(svg.replaceAll('&quot;', '"'))![1];

async function withProbe(layoutEngine?: DiagramPlugin['layoutEngine']) {
  const m = createMermaid();
  await m.registerExternalDiagrams([probe(layoutEngine)]);
  return m;
}

function thrown(f: () => unknown): MermaidError {
  try {
    f();
  } catch (e) {
    return e as MermaidError;
  }
  throw new Error('expected a throw');
}

/** What a {@link NotLoadedError} names as missing; `undefined` for any other error. */
function missingOf(e: MermaidError): NotLoadedError['missing'] | undefined {
  return e instanceof NotLoadedError ? e.missing : undefined;
}

describe('a plugin’s layout engine (D284)', () => {
  it('lays out with the plugin’s default when no config layer sets `layout`', async () => {
    expect(BY_TREE).not.toBe(BY_LAYERED);
    const m = await withProbe(MINDMAP_LIKE);
    const r = await m.render('p', TEXT);
    expect(r.warnings).toEqual([]);
    expect(desc(r.svg)).toBe(BY_TREE);
  });

  it('applies the plugin’s aliases before lookup, silently', async () => {
    const m = await withProbe(MINDMAP_LIKE);
    const r = await m.render('p', withLayout('cose-bilkent'));
    expect(r.warnings).toEqual([]);
    expect(desc(r.svg)).toBe(BY_TREE);
  });

  it('honours a `layout` the user sets, in any config layer', async () => {
    const m = await withProbe(MINDMAP_LIKE);
    for (const name of ['layered', 'dagre']) {
      const r = await m.render('p', withLayout(name));
      expect(r.warnings).toEqual([]);
      expect(desc(r.svg)).toBe(BY_LAYERED);
    }
    const directive = await m.render('p', `%%{init: {"layout": "layered"}}%%\n${TEXT}`);
    expect(desc(directive.svg)).toBe(BY_LAYERED);
    m.initialize({ layout: 'layered' });
    expect(desc((await m.render('p', TEXT)).svg)).toBe(BY_LAYERED);
  });

  it('draws an unknown name with the default and warns LAYOUT_UNKNOWN', async () => {
    const m = await withProbe(MINDMAP_LIKE);
    const r = await m.render('p', withLayout('nope'));
    expect(r.warnings.map((w) => w.code)).toEqual(['LAYOUT_UNKNOWN']);
    expect(r.warnings[0]!.message).toContain('"nope"');
    expect(r.warnings[0]!.message).toContain('tree');
    expect(desc(r.svg)).toBe(BY_TREE);
  });

  it('draws an ELK name with the default and warns ELK_NOT_INSTALLED without the plugin (D282)', async () => {
    const m = await withProbe(MINDMAP_LIKE);
    const r = await m.render('p', withLayout('elk.stress'));
    expect(r.warnings.map((w) => w.code)).toEqual(['ELK_NOT_INSTALLED']);
    expect(r.warnings[0]!.message).toContain('tree');
    expect(desc(r.svg)).toBe(BY_TREE);
  });

  it('draws tidy-tree with the default and warns TIDY_TREE_NOT_INSTALLED without the plugin (D888)', async () => {
    const m = await withProbe(MINDMAP_LIKE);
    const r = await m.render('p', withLayout('tidy-tree'));
    expect(r.warnings.map((w) => w.code)).toEqual(['TIDY_TREE_NOT_INSTALLED']);
    expect(r.warnings[0]!.message).toContain('@mermaid-js/layout-tidy-tree');
    expect(r.warnings[0]!.message).toContain('tree');
    expect(desc(r.svg)).toBe(BY_TREE);
  });

  it('throws NotLoadedError naming `tree` from renderSync before prepare()', async () => {
    const m = await withProbe(MINDMAP_LIKE);
    const e = thrown(() => m.renderSync(TEXT));
    expect(e).toBeInstanceOf(NotLoadedError);
    expect(missingOf(e)).toEqual([{ kind: 'layout', name: 'tree' }]);
    // The stand-in for an unknown name is the default, so it is the one missing.
    const unknown = thrown(() => m.renderSync(withLayout('nope')));
    expect(missingOf(unknown)).toEqual([{ kind: 'layout', name: 'tree' }]);
    await m.prepare(TEXT);
    expect(desc(m.renderSync(TEXT).svg)).toBe(BY_TREE);
  });

  it('keeps `tree` from plugins that do not declare it (D285)', async () => {
    const m = await withProbe();
    await m.prepare(TEXT);
    expect(desc(m.renderSync(TEXT).svg)).toBe(BY_LAYERED);
    const r = await m.render('p', withLayout('tree'));
    expect(r.warnings.map((w) => w.code)).toEqual(['LAYOUT_UNKNOWN']);
    expect(r.warnings[0]!.message).toContain('built-in layered engine');
    expect(desc(r.svg)).toBe(BY_LAYERED);
    // Also once another plugin has loaded it.
    const both = createMermaid();
    await both.registerExternalDiagrams([
      probe(),
      { ...probe(MINDMAP_LIKE), id: 'other', detector: (t) => /^\s*other/.test(t) },
    ]);
    await both.render('o', TEXT.replace('probe', 'other'));
    expect(desc((await both.render('p', withLayout('tree'))).svg)).toBe(BY_LAYERED);
  });

  it('lets any graph type select `compass` by name, while `tree` stays gated (D502)', async () => {
    const BY_COMPASS = drawn(compass(graphOf(EDGES)));
    expect(BY_COMPASS).not.toBe(BY_LAYERED);
    const m = await withProbe();
    const r = await m.render('p', withLayout('compass'));
    expect(r.warnings).toEqual([]);
    expect(desc(r.svg)).toBe(BY_COMPASS);
    // prepare() loads it for renderSync, as for a default.
    const sync = await withProbe();
    expect(() => sync.renderSync(withLayout('compass'))).toThrow(NotLoadedError);
    await sync.prepare(withLayout('compass'));
    expect(desc(sync.renderSync(withLayout('compass')).svg)).toBe(BY_COMPASS);
    const gated = await m.render('p', withLayout('tree'));
    expect(gated.warnings.map((w) => w.code)).toEqual(['LAYOUT_UNKNOWN']);
    expect(desc(gated.svg)).toBe(BY_LAYERED);
  });

  it('lets a registered `tree` loader replace the first-party one, for every plugin', async () => {
    const m = await withProbe();
    m.registerLayoutLoaders([{ name: 'tree', loader: () => Promise.resolve(tree) }]);
    const r = await m.render('p', withLayout('tree'));
    expect(r.warnings).toEqual([]);
    expect(desc(r.svg)).toBe(BY_TREE);
  });
});

describe('the swimlane engine, a peer of layered (D535)', () => {
  const BY_SWIMLANE = drawn(swimlane(graphOf(EDGES)));

  it('is selected by `layout: swimlane` on a plugin that does not declare it, once loaded', async () => {
    expect(BY_SWIMLANE).not.toBe(BY_LAYERED);
    const m = await withProbe();
    const e = thrown(() => m.renderSync(withLayout('swimlane')));
    expect(missingOf(e)).toEqual([{ kind: 'layout', name: 'swimlane' }]);
    const r = await m.render('p', withLayout('swimlane'));
    // D862: the probe declares no lane part, so the engine places it and lanes are not drawn.
    expect(r.warnings.map((w) => w.code)).toEqual(['SWIMLANE_LANES_NOT_DRAWN']);
    expect(desc(r.svg)).toBe(BY_SWIMLANE);
    expect(desc(m.renderSync(withLayout('swimlane')).svg)).toBe(BY_SWIMLANE);
  });

  it('warns that lanes are not drawn for a plugin whose own lane part mermaid ignores (D862, #651)', async () => {
    const m = createMermaid();
    const lanes = new Map([['swimlane', 'probeLanes']]) as ReadonlyMap<string, string>;
    await m.registerExternalDiagrams([{ ...probe(), layoutParts: lanes }]);
    const r = await m.render('p', withLayout('swimlane'));
    expect(r.warnings.map((w) => w.code)).toEqual(['SWIMLANE_LANES_NOT_DRAWN']);
  });

  it('lays out a plain flowchart with `layout: swimlane`, while `tree` stays gated', async () => {
    const flow = (layout: string) =>
      `---\nconfig:\n  layout: ${layout}\n---\nflowchart TD\n  subgraph Sales\n    A --> B\n  end\n  B --> C\n`;
    const m = createMermaid();
    const r = await m.render('f', flow('swimlane'));
    expect(r.warnings).toEqual([]);
    const byLayered = await m.render('f', flow('layered'));
    expect(r.svg).not.toBe(byLayered.svg);
    const gated = await m.render('f', flow('tree'));
    expect(gated.warnings.map((w) => w.code)).toEqual(['LAYOUT_UNKNOWN']);
    expect(gated.svg).toBe(byLayered.svg);
  });
});

describe('the grid engine, a peer of layered (D879)', () => {
  const BY_GRID = drawn(grid(graphOf(EDGES)));

  it('is selected by `layout: grid` on any graph type, and draws with renderSync after prepare()', async () => {
    expect(BY_GRID).not.toBe(BY_LAYERED);
    const m = await withProbe();
    const e = thrown(() => m.renderSync(withLayout('grid')));
    expect(missingOf(e)).toEqual([{ kind: 'layout', name: 'grid' }]);
    const r = await m.render('p', withLayout('grid'));
    expect(r.warnings).toEqual([]);
    expect(desc(r.svg)).toBe(BY_GRID);
    const sync = await withProbe();
    await sync.prepare(withLayout('grid'));
    expect(desc(sync.renderSync(withLayout('grid')).svg)).toBe(BY_GRID);
  });

  it('lays out a flowchart by its inline placements, warning nothing', async () => {
    const m = createMermaid();
    const r = await m.render(
      'f',
      `---\nconfig:\n  layout: grid\n---\nflowchart LR\n  A@{ row: 2, column: 1 } --> B@{ row: 1, column: 1 }\n`
    );
    expect(r.warnings).toEqual([]);
    expect(r.svg).not.toMatch(/NaN/);
    const byLayered = await m.render('f', 'flowchart LR\n  A --> B\n');
    expect(r.svg).not.toBe(byLayered.svg);
  });

  it('reports grid warnings, and rejects a bad coordinate or an alignment conflict, with typed errors', async () => {
    const m = createMermaid();
    const head = (section: string) => `---\nconfig:\n  layout: grid\n  grid:\n${section}---\n`;
    const warned = await m.render(
      'f',
      `${head('    placements:\n      Z: { row: 1, column: 1 }\n    nope: 1\n')}flowchart TB\n  A --> B\n`
    );
    expect(warned.warnings.map((w) => w.code)).toEqual([
      'CONFIG_UNKNOWN_KEY',
      'GRID_PLACEMENT_UNKNOWN_ID',
    ]);
    const bad = await m
      .render('f', `${head('    placements:\n      A: { row: 1.5 }\n')}flowchart TB\n  A --> B\n`)
      .catch((x: unknown) => x as MermaidError);
    expect((bad as MermaidError).diagnostics[0]?.code).toBe('GRID_INVALID_COORDINATE');
    const clash = await m
      .render(
        'f',
        `${head('    cellGap: 4\n')}flowchart TB\n  A@{ row: 1, column: 1, verticalAlign: top }\n  B@{ row: 1, column: 1, verticalAlign: bottom }\n`
      )
      .catch((x: unknown) => x as MermaidError);
    expect((clash as MermaidError).diagnostics[0]?.code).toBe('GRID_CELL_ALIGNMENT_CONFLICT');
  });

  // D877: W has a box against each of its sides, so no route leaves it.
  it('rejects an edge that has no route with a typed GRID_ROUTE_NOT_FOUND', async () => {
    const m = createMermaid();
    const at = (id: string, row: number, column: number) =>
      `  ${id}@{ row: ${row}, column: ${column} }\n`;
    const text =
      `---\nconfig:\n  layout: grid\n  grid:\n    rowGap: 0\n    columnGap: 0\n---\nflowchart TB\n` +
      at('W', 2, 2) +
      at('N', 1, 2) +
      at('S', 3, 2) +
      at('L', 2, 1) +
      at('R', 2, 3) +
      at('Far', 1, 5) +
      '  W --> Far\n';
    const e = await m.render('f', text).catch((x: unknown) => x as MermaidError);
    expect((e as MermaidError).code).toBe('SEMANTIC');
    expect((e as MermaidError).diagnostics.map((d) => d.code)).toEqual(['GRID_ROUTE_NOT_FOUND']);
  });
});

// `layoutParts` is first-party only (#651): mermaid loads only its own part chunks, so any other
// entry is ignored, never reported missing, and never hands an engine over as the part.
describe('layout parts are first-party only (#651)', () => {
  async function withParts(parts: [string, string][]) {
    const seen: unknown[] = [];
    const plugin = probe();
    const m = createMermaid();
    await m.registerExternalDiagrams([
      {
        ...plugin,
        layoutParts: new Map(parts),
        render: (model: string[], layout: LayoutModel, ctx: RenderContext, w: SvgWriter) => {
          seen.push(ctx.layoutPart);
          plugin.render(model, layout, ctx, w);
        },
      },
    ]);
    return { m, seen };
  }

  it('ignores a part that is not one of mermaid’s own: nothing to load, no part', async () => {
    const { m, seen } = await withParts([['layered', 'myPart']]);
    expect(m.renderSync(TEXT).warnings).toEqual([]);
    expect(seen).toEqual([undefined]);
  });

  it('never hands an engine over as the part', async () => {
    const { m, seen } = await withParts([['layered', 'compass']]);
    await m.preload({ layouts: ['compass'] });
    m.renderSync(TEXT);
    expect(seen).toEqual([undefined]);
  });
});
